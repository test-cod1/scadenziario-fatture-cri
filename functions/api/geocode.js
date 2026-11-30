// ============================================================
//  Cloudflare Pages Function — Geocoding (indirizzo -> coordinate)
//  Endpoint: POST /api/geocode   corpo JSON { text, size }   (size 1-20, di
//  norma 6)
//
//  In POST e non più in GET (?text=...): il testo è l'indirizzo di un
//  cliente o di un paziente, e l'indirizzo della richiesta finisce nei log
//  di Cloudflare (e di chiunque altro stia in mezzo); il corpo no.
//
//  Proxy verso OpenRouteService (Pelias) tenendo la chiave lato server.
//  Configura la variabile d'ambiente ORS_KEY nel progetto Pages:
//    Dashboard Cloudflare > Pages > (progetto) > Settings >
//    Environment variables > add > Name: ORS_KEY  Value: <la tua chiave>
// ============================================================

import { requireUser, ruoloSezione } from '../_lib/auth.js';
import { consumaQuota, errore429 } from '../_lib/quota.js';

const MAX_TESTO = 300;

export async function onRequestPost(context) {
  const { request, env } = context;
  const user = await requireUser(request, env);
  if (!user) return json({ error: 'Accesso non autorizzato: effettua il login.' }, 401);

  // Non basta essere autenticati: la chiave OpenRouteService (e la quota
  // giornaliera che ci sta dietro) e' di questa sezione, quindi la puo'
  // consumare solo chi e' autorizzato ai trasporti.
  // Indirizzi e percorsi servono a compilare un preventivo: chi ha la sola
  // visualizzazione non ne compila, e non spende la quota di tutti.
  const ruolo = await ruoloSezione(request, env, 'trasporti');
  if (!ruolo) {
    return json({ error: 'Non sei autorizzato ad accedere ai trasporti lunghi: chiedi a un amministratore del portale.' }, 403);
  }
  if (ruolo === 'lettore') {
    return json({ error: 'Hai accesso ai trasporti lunghi in sola visualizzazione.' }, 403);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Body non valido.' }, 400); }
  // `body?.`: il JSON "null" è valido (vedi /api/route).
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const size = Number.isInteger(body?.size) && body.size >= 1 && body.size <= 20 ? body.size : 6;
  if (text.length > MAX_TESTO) return json({ error: 'Indirizzo troppo lungo.' }, 400);
  if (text.length < 2) return json({ features: [] });
  if (!env.ORS_KEY) return json({ error: 'Chiave OpenRouteService non configurata (ORS_KEY).' }, 500);

  // Tetto giornaliero per persona: la quota esterna e' di tutto il
  // Comitato, non di chi la sta spendendo (vedi _lib/quota.js).
  const quota = await consumaQuota(request, env, 'geocode');
  if (!quota.ok) return json(errore429('geocode', quota), 429);

  const api = new URL('https://api.openrouteservice.org/geocode/search');
  api.searchParams.set('text', text);
  api.searchParams.set('size', size);
  // Filtro RIGIDO sui Paesi europei: per Pelias boundary.country esclude
  // tutto il resto (il vecchio commento diceva «senza escludere gli altri», e
  // non era vero). Si tiene il filtro e non un semplice focus.point perché è
  // quello che tiene fuori le omonimie extraeuropee («Genova» in America
  // Latina, «Roma» negli Stati Uniti) e lascia in cima i risultati italiani.
  // Elenco: tutta l'UE più i vicini extra-UE raggiungibili in ambulanza
  // (CH, NO, GB, IS, Balcani, Moldavia, Ucraina) e i microstati (SM, VA, MC,
  // AD, LI). Solo codici ISO 3166-1: XK (Kosovo) non lo è, e un codice che
  // Pelias non riconosce rischia di far fallire l'intera ricerca.
  api.searchParams.set('boundary.country', 'IT,FR,DE,AT,CH,SI,ES,PT,BE,NL,LU,HR,HU,CZ,SK,PL,DK,SE,NO,FI,GR,RO,BG,IE,GB,EE,LV,LT,CY,MT,IS,SM,VA,AD,MC,LI,RS,BA,ME,MK,AL,MD,UA');

  let res;
  // La chiave va nell'intestazione Authorization (come già in /api/route) e
  // non nell'indirizzo: un indirizzo finisce nei log di chi lo attraversa,
  // compresa l'osservabilità di Cloudflare.
  try { res = await fetch(api.toString(), { headers: { 'Accept': 'application/json', 'Authorization': env.ORS_KEY } }); }
  catch (e) { return json({ error: 'OpenRouteService non raggiungibile.' }, 502); }
  // Vedi /api/route: il codice di OpenRouteService non diventa il nostro.
  if (!res.ok) {
    console.error(`[geocode] OpenRouteService ${res.status}`);
    return json({ error: 'Ricerca degli indirizzi non disponibile in questo momento: riprova tra poco.' }, 502);
  }
  let data;
  try { data = await res.json(); }
  catch { return json({ error: 'Risposta non valida dal servizio degli indirizzi.' }, 502); }
  return json(data);
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
