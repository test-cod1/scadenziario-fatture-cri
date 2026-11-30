// ============================================================
//  Cloudflare Function — Accesso con nome e cognome
//  Endpoint: POST /api/email-accesso   (lo chiama la pagina di login)
//
//  Corpo:  { nome, password }               → { access_token, refresh_token }
//          { nome, azione: 'recupero' }     → { ok: true }   (sempre)
//
//  Senza login, perché serve prima del login. Vale per tutti gli account: il
//  nome è quello del profilo (come compare in Utenti) oppure, per chi
//  condivide una casella email, il nome di accesso in app_metadata (vedi
//  js/lib/nomeAccesso.mjs e emailDelNome più sotto).
//
//  Fino al 15/11/2026 questo endpoint restituiva l'EMAIL corrispondente al
//  nome, e il login lo faceva poi il browser. Così chiunque, senza nessuna
//  password, poteva provare dei nomi e raccogliere gli indirizzi (e capire
//  dal 409 chi aveva un omonimo). Adesso l'email non esce mai di qui:
//  - per l'accesso, il login lo fa il server con nome + password e al
//    browser torna solo la sessione;
//  - per il recupero della password, il server manda il link e risponde
//    sempre allo stesso modo, che il nome esista o no.
//  Nome sbagliato, password sbagliata o nome condiviso da due account danno
//  la stessa identica risposta.
//
//  Anche i TEMPI non devono distinguere: un nome inesistente si fermava
//  subito, uno esistente aspettava il login di Supabase, e cronometrando le
//  risposte si capiva chi ha un account. Ogni risposta che non sia un
//  accesso riuscito dura almeno DURATA_MINIMA_MS (vedi onRequestPost).
//
//  Limiti (functions/_lib/limiti.js): tentativi per indirizzo e per nome.
//  Il login passa da qui, quindi i limiti di Supabase «per indirizzo» vedono
//  l'indirizzo del Worker e non quello di chi prova: i nostri li sostituiscono.
//  Quello per nome conta solo i tentativi FALLITI (prima contava anche quelli
//  riusciti, e scattava prima di guardare la password). Il recupero ha un
//  limite per indirizzo e uno per nome: da tanti indirizzi non si può far
//  partire una raffica di email verso la stessa persona, consumando la quota
//  email di Supabase.
//
//  Secret: SUPABASE_SERVICE_ROLE_KEY (per leggere gli utenti di Auth).
// ============================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../_lib/auth.js';
import { consumaLimite, leggiLimite, improntaIp } from '../_lib/limiti.js';
import { normalizzaNome } from '../../js/lib/nomeAccesso.mjs';

const MAX_CORPO = 2000;
export const NON_TROVATO = 'Nome o password non corretti.';
export const RECUPERO_OK = 'Se il nome è registrato, riceverai a breve un link per impostare una nuova password.';
const TROPPI = 'Troppi tentativi, riprova tra qualche minuto.';

// Tentativi ammessi: per indirizzo (chiunque provi da lì) e per nome (chi
// prova a indovinare la password di una persona da tanti indirizzi).
//  - accessoPerNome: tentativi FALLITI; si legge prima di provare e si
//    incrementa solo dopo un fallimento.
//  - rafficaPerNome: tutti i tentativi, contati prima di provare, su una
//    finestra breve. Serve perché lettura e incremento del limite per nome
//    non sono un'operazione sola: senza, tanti tentativi lanciati nello
//    stesso istante da indirizzi diversi leggerebbero tutti «sotto il
//    limite». Chi la fa scattare blocca il nome per un minuto, non un'ora.
export const LIMITI_ACCESSO = {
  accessoPerIp: { massimo: 10, secondi: 15 * 60 },
  accessoPerNome: { massimo: 10, secondi: 60 * 60 },
  rafficaPerNome: { massimo: 5, secondi: 60 },
  recuperoPerIp: { massimo: 5, secondi: 60 * 60 },
  recuperoPerNome: { massimo: 3, secondi: 60 * 60 },
};

// Durata minima delle risposte che non sono un accesso riuscito. Copre con
// margine la ricerca del nome più il login di Supabase (qualche centinaio di
// millisecondi): nome inesistente, password sbagliata, recupero per un nome
// che c'è o che non c'è rispondono tutti dopo lo stesso tempo.
export const DURATA_MINIMA_MS = 1500;

// Le risposte con la sessione: sono le sole che non aspettano.
const ACCESSI_RIUSCITI = new WeakSet();

export async function onRequestPost(context) {
  const inizio = Date.now();
  const res = await gestisci(context);
  if (!ACCESSI_RIUSCITI.has(res)) {
    // Le prove la abbassano dal contesto, per non aspettare a ogni chiamata.
    const minima = Number.isFinite(context.durataMinimaMs) ? context.durataMinimaMs : DURATA_MINIMA_MS;
    const resta = minima - (Date.now() - inizio);
    if (resta > 0) await new Promise(r => setTimeout(r, resta));
  }
  return res;
}

async function gestisci(context) {
  const { request, env } = context;
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Accesso per nome non disponibile: usa l\'email.' }, 503);

  const grezzo = await request.text();
  if (grezzo.length > MAX_CORPO) return json({ error: 'Richiesta troppo grande.' }, 413);
  let corpo;
  try { corpo = JSON.parse(grezzo); } catch { return json({ error: 'Richiesta non valida.' }, 400); }
  const cercato = normalizzaNome(corpo?.nome);
  const recupero = corpo?.azione === 'recupero';
  const password = typeof corpo?.password === 'string' ? corpo.password : '';
  // Una scheda rimasta aperta col codice di prima chiede solo il nome.
  if (!recupero && !password) return json({ error: 'Ricarica la pagina e riprova.' }, 400);
  if (!cercato || cercato.length > 120) return recupero ? json({ ok: true, messaggio: RECUPERO_OK }) : json({ error: NON_TROVATO }, 401);

  const ip = await improntaIp(request, env.SUPABASE_SERVICE_ROLE_KEY);
  const perNome = LIMITI_ACCESSO.accessoPerNome;
  const chiaveNome = `accesso-nome:nome:${cercato}`;
  // Un tentativo fallito, per nome inesistente o password sbagliata: conta
  // per il limite del nome, e la risposta è la stessa nei due casi.
  const fallimento = async () => {
    await consumaLimite(env, chiaveNome, perNome.massimo, perNome.secondi);
    return json({ error: NON_TROVATO }, 401);
  };
  if (recupero) {
    const perIp = LIMITI_ACCESSO.recuperoPerIp, recNome = LIMITI_ACCESSO.recuperoPerNome;
    if (!(await consumaLimite(env, `recupero-nome:${ip}`, perIp.massimo, perIp.secondi)).ok) return json({ error: TROPPI }, 429);
    if (!(await consumaLimite(env, `recupero-nome:nome:${cercato}`, recNome.massimo, recNome.secondi)).ok) return json({ error: TROPPI }, 429);
  } else {
    const perIp = LIMITI_ACCESSO.accessoPerIp, raffica = LIMITI_ACCESSO.rafficaPerNome;
    if (!(await consumaLimite(env, `accesso-nome:ip:${ip}`, perIp.massimo, perIp.secondi)).ok) return json({ error: TROPPI }, 429);
    if (!(await consumaLimite(env, `accesso-nome:raffica:${cercato}`, raffica.massimo, raffica.secondi)).ok) return json({ error: TROPPI }, 429);
    if (await leggiLimite(env, chiaveNome, perNome.secondi) >= perNome.massimo) return json({ error: TROPPI }, 429);
  }

  const base = env.SUPABASE_URL || SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY;
  let email;
  try {
    email = await emailDelNome(base, env.SUPABASE_SERVICE_ROLE_KEY, cercato);
  } catch (e) {
    console.error('[email-accesso] elenco utenti:', e.message);
    return json({ error: 'Accesso per nome non disponibile in questo momento: usa l\'email.' }, 502);
  }

  if (recupero) {
    if (email) {
      // Dopo la risposta (waitUntil), come l'email di patenti.js: l'invio
      // non allunga i tempi di chi ha un account rispetto a chi no.
      const redirect = new URL(request.url).origin + '/';
      const invio = fetch(`${base}/auth/v1/recover?redirect_to=${encodeURIComponent(redirect)}`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      }).then(res => { if (!res.ok) console.error('[email-accesso] recupero non inviato:', res.status); })
        .catch(e => console.error('[email-accesso] recupero non inviato:', e.message));
      if (typeof context.waitUntil === 'function') context.waitUntil(invio); else await invio;
    }
    return json({ ok: true, messaggio: RECUPERO_OK });
  }

  if (!email) return fallimento();
  let res;
  try {
    // Lo user agent di chi accede, non quello del Worker: la sessione lo
    // conserva e il Registro accessi lo mostra come dispositivo.
    const headers = { apikey: anonKey, 'Content-Type': 'application/json' };
    const ua = request.headers.get('User-Agent');
    if (ua) headers['User-Agent'] = ua.slice(0, 500);
    res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, password }),
    });
  } catch (e) {
    console.error('[email-accesso] login:', e.message);
    return json({ error: 'Accesso non riuscito: riprova tra poco.' }, 502);
  }
  if (res.status === 429) return json({ error: TROPPI }, 429);
  if (!res.ok) return fallimento();
  const sessione = await res.json().catch(() => null);
  if (!sessione?.access_token || !sessione?.refresh_token) return json({ error: 'Accesso non riuscito: riprova tra poco.' }, 502);
  // Al browser solo i due token: con questi supabase-js ricostruisce la
  // sessione (setSession). L'email la rilegge lui dal proprio account.
  const ok = json({ access_token: sessione.access_token, refresh_token: sessione.refresh_token });
  ACCESSI_RIUSCITI.add(ok);
  return ok;
}

// L'email dell'account che ha quel nome, oppure null (anche quando due
// account hanno lo stesso nome: meglio non indovinare chi è). Un account si
// trova per il nome di accesso (app_metadata.nome_accesso, le caselle
// condivise) oppure per il nome del suo profilo, cioè quello che compare in
// Utenti: così entra con nome e cognome chiunque, non solo chi condivide una
// casella. Entrambi li scrive solo un amministratore: il nome del profilo
// l'utente non può cambiarselo (patch-2026-09-27-sicurezza.sql), e il
// user_metadata — che invece può — qui non si guarda.
async function emailDelNome(base, key, cercato) {
  const resProfili = await fetch(`${base}/rest/v1/profili?select=id,nome`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!resProfili.ok) throw new Error(`profili: ${resProfili.status}`);
  const nomeProfilo = new Map((await resProfili.json()).map(p => [p.id, p.nome]));
  const corrisponde = (u) => [u.app_metadata?.nome_accesso, nomeProfilo.get(u.id)]
    .some(n => n && normalizzaNome(n) === cercato);
  let trovati = [];
  // Gli utenti del portale sono qualche decina: si scorrono tutti.
  for (let pagina = 1; pagina <= 20; pagina++) {
    const res = await fetch(`${base}/auth/v1/admin/users?page=${pagina}&per_page=200`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) throw new Error(`utenti: ${res.status}`);
    const { users = [] } = await res.json();
    trovati = trovati.concat(users.filter(corrisponde));
    if (users.length < 200) break;
  }
  return trovati.length === 1 ? trovati[0].email : null;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
