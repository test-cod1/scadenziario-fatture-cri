// ============================================================
//  DATA LAYER — Supabase: auth, fatture, pagamenti, log, storage PDF
// ============================================================
import { residuoFattura } from '../lib/numeri.js';
import { sembraEmail } from '../lib/nomeAccesso.mjs';

// Chi scrive nome e cognome invece dell'email (solo gli account con un nome
// di accesso, vedi js/lib/nomeAccesso.mjs): l'accesso e il recupero della
// password li fa il server, che non rivela mai a quale email corrisponde il
// nome (vedi functions/api/email-accesso.js). Al browser torna la sessione.
async function chiediPerNome(corpo) {
  const res = await fetch('/api/email-accesso', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || 'Nome o password non corretti.');
  return d;
}

async function sbClient() { const { getSupabase } = await import('../lib/supabase.js'); return getSupabase(); }
// Vero dopo un «Esci» chiesto qui: la fine della sessione è voluta e non va
// trattata come una sessione scaduta (vedi auth.alTerminareSessione).
let uscitaVolontaria = false;
// Errore vero (rete, JWT rifiutato, servizio giù) ≠ profilo assente: chi
// ignorava l'errore trattava un utente attivo come «in attesa» e gli
// mostrava «Account non ancora abilitato». Qui l'errore si rilancia; solo
// «nessuna riga» (PGRST116 di .single()) vale come profilo assente.
async function sbProfile(sb, userId) {
  const { data, error } = await sb.from('profili').select('*').eq('id', userId).single();
  if (error && error.code !== 'PGRST116') throw error;
  return data || null;
}

// Permessi di sezione dell'utente, nella forma { scadenziario: 'admin', … }.
// La policy autor_self lascia leggere a ciascuno le proprie righe, quindi
// questa lettura funziona per chiunque abbia fatto il login.
async function sbAutorizzazioni(sb, userId) {
  const { data, error } = await sb.from('autorizzazioni').select('sezione, ruolo').eq('utente_id', userId);
  if (error) throw error;
  const out = {};
  for (const r of data || []) out[r.sezione] = r.ruolo;
  return out;
}

// ---------------------------------------------------------------
//  AUTH
// ---------------------------------------------------------------
// `ruoloPortale` è il ruolo sull'intero portale ('super_admin' | 'utente' |
// 'in_attesa'); il ruolo dentro una singola sezione sta in `sezioni` e si
// legge con ruoloIn() di js/sezioni.js. Attenzione: le viste dello
// scadenziario ricevono un ctx.user in cui `ruolo` è già il ruolo NELLA
// SEZIONE (vedi app.js), non quello di portale.
//
// Se profilo o autorizzazioni non si sono potuti LEGGERE (errore di rete,
// JWT rifiutato…) l'utente torna comunque, ma con `erroreProfilo` valorizzato
// e senza alcun permesso: app.js mostra «Impossibile verificare l'account»
// invece di «Account non ancora abilitato», che vale solo per un profilo
// letto davvero con ruolo in_attesa (o assente senza errori).
function utenteDaProfilo(authUser, prof, sezioni, erroreProfilo = null) {
  return {
    id: authUser.id, email: authUser.email,
    nome: prof?.nome || authUser.email,
    ruoloPortale: erroreProfilo ? 'in_attesa' : (prof?.ruolo || 'in_attesa'),
    sezioni: erroreProfilo ? {} : (sezioni || {}),
    deveCambiarePassword: !erroreProfilo && !!prof?.deve_cambiare_password,
    erroreProfilo,
  };
}

// Legge profilo e autorizzazioni insieme: un errore in una delle due non
// diventa un utente «in attesa», ma un utente con erroreProfilo.
async function leggiUtente(sb, authUser) {
  try {
    const [prof, sezioni] = await Promise.all([
      sbProfile(sb, authUser.id),
      sbAutorizzazioni(sb, authUser.id),
    ]);
    return utenteDaProfilo(authUser, prof, sezioni);
  } catch (e) {
    console.error('Lettura del profilo non riuscita:', e);
    return utenteDaProfilo(authUser, null, null, e?.message || String(e) || 'errore sconosciuto');
  }
}

export const auth = {
  async current() {
    const sb = await sbClient();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    return leggiUtente(sb, data.user);
  },
  async signIn(identificativo, password) {
    const sb = await sbClient();
    let data, error;
    if (sembraEmail(identificativo)) {
      ({ data, error } = await sb.auth.signInWithPassword({ email: identificativo, password }));
    } else {
      const sessione = await chiediPerNome({ nome: identificativo, password });
      ({ data, error } = await sb.auth.setSession({ access_token: sessione.access_token, refresh_token: sessione.refresh_token }));
    }
    if (error) throw error;
    return leggiUtente(sb, data.user);
  },
  async signOut() {
    uscitaVolontaria = true;
    const sb = await sbClient(); await sb.auth.signOut();
  },
  // Chiama `cb` quando la sessione finisce SENZA che lo si sia chiesto qui
  // con «Esci»: il token non si è potuto rinnovare (revocato, scaduto dopo
  // giorni di computer spento, password cambiata altrove) oppure si è usciti
  // da un'altra scheda. Senza, il portale restava aperto e le letture,
  // fatte ormai da anonimo, tornavano elenchi VUOTI (la RLS non dà errore,
  // filtra): «nessuna fattura» invece di «accedi di nuovo».
  async alTerminareSessione(cb) {
    const sb = await sbClient();
    sb.auth.onAuthStateChange((evento) => {
      if (evento === 'SIGNED_OUT' && !uscitaVolontaria) cb();
    });
  },
  async resetPassword(identificativo) {
    if (!sembraEmail(identificativo)) {
      await chiediPerNome({ nome: identificativo, azione: 'recupero' });
      return;
    }
    const sb = await sbClient();
    const { error } = await sb.auth.resetPasswordForEmail(identificativo, { redirectTo: location.origin + location.pathname });
    if (error) throw error;
  },
  async updatePassword(nuovaPassword) {
    const sb = await sbClient();
    const { error } = await sb.auth.updateUser({ password: nuovaPassword });
    if (error) throw error;
  },
  // Il flag "password provvisoria" lo spegne un trigger del database quando
  // l'hash della password cambia davvero (on_auth_password_changed): lasciarlo
  // scrivere al client permetteva di saltare l'obbligo con una PATCH, senza
  // mai cambiare password — vedi schema.sql.
  //
  // Questo tentativo resta però come rete di sicurezza per un database su cui
  // il patch non è ancora stato eseguito: lì il trigger non c'è, e senza
  // qualcuno che spenga il flag l'app richiederebbe di impostare la password
  // ad ogni accesso, all'infinito. Dove il patch c'è, la policy rifiuta questa
  // scrittura e l'errore si ignora: il lavoro l'ha già fatto il trigger.
  async confermaPasswordImpostata() {
    try {
      const sb = await sbClient();
      const { data: u } = await sb.auth.getUser();
      if (!u?.user) return;
      await sb.from('profili').update({ deve_cambiare_password: false }).eq('id', u.user.id);
    } catch { /* database aggiornato: ci ha già pensato il trigger */ }
  },
};

// ---------------------------------------------------------------
//  AMMINISTRAZIONE (solo super admin): utenti e autorizzazioni di sezione
// ---------------------------------------------------------------
export const amministrazione = {
  async creaUtente({ email, nome, autorizzazioni: perm }) {
    const { getAccessToken } = await import('../lib/supabase.js');
    const { CONFIG } = await import('../config.js');
    const token = await getAccessToken();
    if (!token) throw new Error('Sessione non valida: ricarica la pagina e riaccedi.');
    const res = await fetch(CONFIG.api.creaUtente, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ email, nome, autorizzazioni: perm || {} }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.passwordProvvisoria) throw new Error(data.error || `Creazione utente non riuscita (${res.status}).`);
    return data; // { email, passwordProvvisoria, error? } — error solo se il profilo non è stato completato
  },

  // Elimina l'account per sempre: sparisce da Supabase Auth, e con lui
  // profilo e autorizzazioni. Le righe che aveva inserito restano, senza più
  // l'indicazione dell'autore. Passa dal server perché serve la service key,
  // che il client non ha (e non deve avere).
  async eliminaUtente(id) {
    const { getAccessToken } = await import('../lib/supabase.js');
    const { CONFIG } = await import('../config.js');
    const token = await getAccessToken();
    if (!token) throw new Error('Sessione non valida: ricarica la pagina e riaccedi.');
    const res = await fetch(CONFIG.api.eliminaUtente, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Eliminazione non riuscita (${res.status}).`);
    return data; // { ok: true, email }
  },

  // Le sezioni COME LE CONOSCE IL DATABASE. Serve a confrontarle con
  // l'elenco del codice (js/sezioniIds.js): la tabella `sezioni` è la
  // chiave esterna di `autorizzazioni`, quindi è lei l'autorità finale su
  // cosa sia una sezione, e assegnare un permesso per una sezione che lì
  // non c'è fallisce. Il controllo fra codice del browser e codice del
  // Worker esisteva già; questo chiude il terzo lato, che è quello che si
  // era disallineato per davvero (schema.sql non conosceva gli
  // straordinari, e su un database nuovo la sezione non nasceva).
  async listaSezioni() {
    const sb = await sbClient();
    const { data, error } = await sb.from('sezioni').select('id, etichetta, ordine').order('ordine');
    if (error) throw error;
    return data || [];
  },

  // Le sezioni la cui card in home non si mostra a chi non vi è abilitato.
  // Su un database senza la colonna (patch-2026-11-12-card-nascoste.sql non
  // ancora eseguita) la lettura fallisce: allora non è nascosta nessuna, e la
  // home resta com'era invece di rompersi.
  async sezioniNascoste() {
    try {
      const sb = await sbClient();
      const { data, error } = await sb.from('sezioni').select('id').eq('nascosta', true);
      if (error) return new Set();
      return new Set((data || []).map(r => r.id));
    } catch { return new Set(); }
  },
  async impostaSezioneNascosta(id, nascosta) {
    const sb = await sbClient();
    const { data, error } = await sb.from('sezioni').update({ nascosta: !!nascosta }).eq('id', id).select('id');
    if (error) throw error;
    // Nessuna riga toccata senza errore: le RLS l'hanno filtrata.
    if (!data?.length) throw new Error('Modifica non salvata: serve la patch del 12/11 sul database, oppure non hai i permessi.');
  },

  // Elenco dei profili con i rispettivi permessi di sezione: le RLS lo
  // restituiscono per intero solo al super admin (policy prof_admin_read e
  // autor_sa_read), a chiunque altro solo il proprio.
  async listaUtenti() {
    const sb = await sbClient();
    const [profili, perm] = await Promise.all([
      sb.from('profili')
        .select('id, email, nome, ruolo, deve_cambiare_password, created_at')
        .order('ruolo', { ascending: true }).order('email', { ascending: true }),
      sb.from('autorizzazioni').select('utente_id, sezione, ruolo'),
    ]);
    if (profili.error) throw profili.error;
    if (perm.error) throw perm.error;
    const perUtente = {};
    for (const r of perm.data || []) (perUtente[r.utente_id] ||= {})[r.sezione] = r.ruolo;
    return (profili.data || []).map(p => ({ ...p, sezioni: perUtente[p.id] || {} }));
  },

  // Cambia nome e/o ruolo di portale di un altro utente. Scrive con il token
  // del super admin, non con la service key: è la policy prof_admin_update a
  // consentirlo (e a impedirgli di togliersi da solo il proprio ruolo).
  async aggiornaUtente(id, campi) {
    const sb = await sbClient();
    const { data, error } = await sb.from('profili').update(campi).eq('id', id).select().single();
    if (error) throw error;
    return data;
  },

  // Concede (o cambia di ruolo) l'accesso di un utente a una sezione.
  async impostaAutorizzazione(utenteId, sezione, ruolo) {
    const sb = await sbClient();
    const { data: me } = await sb.auth.getUser();
    const { error } = await sb.from('autorizzazioni')
      .upsert({ utente_id: utenteId, sezione, ruolo, assegnata_da: me?.user?.id || null },
              { onConflict: 'utente_id,sezione' });
    if (error) throw error;
  },

  // Revoca l'accesso: la riga sparisce, non esiste un ruolo "nessuno".
  async revocaAutorizzazione(utenteId, sezione) {
    const sb = await sbClient();
    const { error } = await sb.from('autorizzazioni').delete()
      .eq('utente_id', utenteId).eq('sezione', sezione);
    if (error) throw error;
  },
};

// ---------------------------------------------------------------
//  FATTURE
// ---------------------------------------------------------------
export const fatture = {
  // PostgREST limita ogni risposta a 1000 righe: senza paginazione, superata
  // quella soglia la dashboard avrebbe mostrato in silenzio solo le prime 1000
  // e tutti i totali (dovuto, scaduto, pagato nel mese) sarebbero stati
  // sbagliati senza alcun errore visibile. Qui si scorre a blocchi finché il
  // database non restituisce meno righe di quante richieste.
  async list() {
    const sb = await sbClient();
    const BLOCCO = 1000;
    const tutte = [];
    for (let da = 0; ; da += BLOCCO) {
      const { data, error } = await sb.from("fatture")
        .select("*, pagamenti(*), note_credito_righe(*, note_credito(numero, data, note))")
        .order("scadenza", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })   // ordine stabile: senza, i blocchi possono sovrapporsi
        .range(da, da + BLOCCO - 1);
      if (error) throw error;
      tutte.push(...data);
      if (data.length < BLOCCO) break;
    }
    return tutte.map(withResiduo);
  },
  async get(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from('fatture').select('*, pagamenti(*), note_credito_righe(*, note_credito(numero, data, note))').eq('id', id).single();
    if (error) throw error;
    return withResiduo(data);
  },
  // Sottoinsieme "attivo" per la dashboard: fatture dell'anno corrente
  // (qualunque stato) più le fatture ancora aperte di anni precedenti — cioè
  // tutto ciò che è recente o richiede ancora un'azione. Le fatture chiuse
  // (pagata/stornata) di anni precedenti restano fuori: si caricano solo
  // aprendo l'archivio (vedi listArchivio), invece di scaricare anni di
  // storico ormai concluso ad ogni apertura della dashboard. Una fattura
  // senza data_fattura resta comunque qui (non in archivio): a differenza di
  // una data nota, non si può escludere che sia "di un anno precedente".
  async listAperte() {
    const sb = await sbClient();
    const inizioAnno = `${new Date().getFullYear()}-01-01`;
    const BLOCCO = 1000;
    const tutte = [];
    for (let da = 0; ; da += BLOCCO) {
      const { data, error } = await sb.from("fatture")
        .select("*, pagamenti(*), note_credito_righe(*, note_credito(numero, data, note))")
        .or(`data_fattura.gte.${inizioAnno},data_fattura.is.null,stato.in.(da_pagare,pagata_parziale)`)
        .order("scadenza", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })
        .range(da, da + BLOCCO - 1);
      if (error) throw error;
      tutte.push(...data);
      if (data.length < BLOCCO) break;
    }
    return tutte.map(withResiduo);
  },
  // Il complementare di listAperte(): fatture chiuse di anni precedenti,
  // caricate solo quando l'utente apre l'archivio nella dashboard.
  async listArchivio() {
    const sb = await sbClient();
    const inizioAnno = `${new Date().getFullYear()}-01-01`;
    const BLOCCO = 1000;
    const tutte = [];
    for (let da = 0; ; da += BLOCCO) {
      const { data, error } = await sb.from("fatture")
        .select("*, pagamenti(*), note_credito_righe(*, note_credito(numero, data, note))")
        .lt("data_fattura", inizioAnno)
        .in("stato", ["pagata", "stornata"])
        .order("data_fattura", { ascending: false })
        .order("id", { ascending: true })   // ordine stabile: senza, i blocchi possono sovrapporsi
        .range(da, da + BLOCCO - 1);
      if (error) throw error;
      tutte.push(...data);
      if (data.length < BLOCCO) break;
    }
    return tutte.map(withResiduo);
  },
  // Quante fatture ci sono in archivio: una query leggera (solo conteggio,
  // nessuna riga scaricata) per mostrare un numero accanto al menu a
  // scomparsa anche prima di aprirlo.
  async contaArchivio() {
    const sb = await sbClient();
    const inizioAnno = `${new Date().getFullYear()}-01-01`;
    const { count, error } = await sb.from('fatture').select('id', { count: 'exact', head: true })
      .lt('data_fattura', inizioAnno).in('stato', ['pagata', 'stornata']);
    if (error) throw error;
    return count || 0;
  },
  // La fattura con la data più recente fra quelle registrate (rate F24
  // escluse): dice in cima alla pagina fino a quando è aggiornato lo
  // scadenziario. Nessuna fattura → null.
  async ultima() {
    const sb = await sbClient();
    const { data, error } = await sb.from('fatture').select('data_fattura')
      .not('data_fattura', 'is', null).or('tipo_documento.is.null,tipo_documento.neq.f24')
      .order('data_fattura', { ascending: false }).limit(1);
    if (error) throw error;
    return data[0] || null;
  },
  // `nuovo: true` forza l'INSERT anche se rec.id è valorizzato: serve per
  // creare la fattura con un id generato lato client, così l'eventuale
  // allegato può essere caricato PRIMA dell'insert e la creazione risulta
  // una sola operazione (una sola riga nel registro modifiche).
  async save(rec, { nuovo = false } = {}) {
    const isNew = nuovo || !rec.id;
    const sb = await sbClient();
    const payload = { ...rec };
    delete payload.pagamenti; delete payload.note_credito_righe; delete payload._residuo; delete payload._pagato; delete payload._stornato;
    if (isNew) {
      const { data: u } = await sb.auth.getUser();
      if (u?.user) payload.created_by = u.user.id;
      if (!payload.id) delete payload.id;
      const { data, error } = await sb.from('fatture').insert(payload).select().single();
      if (error) throw error; return data;
    }
    const { data, error } = await sb.from('fatture').update(payload).eq('id', payload.id).select().single();
    if (error) throw error; return data;
  },
  // Cerca una fattura già registrata con lo stesso numero e lo stesso fornitore.
  // Il confronto sul fornitore avviene qui in JavaScript (normalizzando spazi e
  // maiuscole) invece che con ilike, per non trattare come jolly gli eventuali
  // caratteri % o _ presenti nella ragione sociale.
  // Il confronto sul numero fattura avviene anch'esso qui in JavaScript
  // (normalizzato come il fornitore, non con .eq esatto lato Postgres): un
  // confronto SQL sarebbe case-sensitive e "FT-001"/"ft-001" o un numero con
  // spazi iniziali/finali sfuggirebbero al controllo. Serve comunque un
  // filtro grezzo lato query (ilike, jolly disabilitati) per non scaricare
  // l'intera tabella fatture ad ogni salvataggio.
  // Stesso numero e stesso soggetto: la partita IVA quando c'è su entrambe,
  // altrimenti il nome (stessa regola di lib/soggetti.js, ripetuta qui per
  // non aggiungere un modulo a quelli che servono all'avvio).
  async trovaDuplicato({ fornitore, numero_fattura, partita_iva }, escludiId) {
    if (!numero_fattura || !fornitore) return null;   // senza numero non si può parlare di duplicato
    const norm = (v) => String(v || "").trim().toLowerCase().split(" ").filter(Boolean).join(" ");
    const sb = await sbClient();
    const { data, error } = await sb.from("fatture")
      .select("id, fornitore, partita_iva, numero_fattura, data_fattura, importo")
      .ilike("numero_fattura", numero_fattura.trim().replace(/[%_]/g, m => '\\' + m))
      // Il limite era 20, e su una numerazione ordinaria non bastava: i
      // fornitori piccoli numerano le fatture 1, 2, 3…, quindi le righe con
      // lo stesso numero sono facilmente decine e il duplicato vero poteva
      // restare fuori dalle prime 20 (che oltretutto non erano ordinate).
      // L'avviso non compariva proprio nei casi in cui serve di più.
      .order("id", { ascending: true })
      .limit(1000);
    if (error) throw error;
    const cercato = norm(fornitore);
    const stessoSoggetto = (f) => (partita_iva && f.partita_iva) ? f.partita_iva === partita_iva : norm(f.fornitore) === cercato;
    return (data || []).find(f => f.id !== escludiId && norm(f.numero_fattura) === norm(numero_fattura) && stessoSoggetto(f)) || null;
  },
  async remove(id) {
    const sb = await sbClient();
    const { error } = await sb.from("fatture").delete().eq("id", id);
    if (error) throw error;
  },
  // Elenco dei fornitori già usati, per l'autocompletamento nell'editor.
  // Il fornitore è un campo di testo libero (non c'è una tabella anagrafica):
  // senza un suggerimento, "Enel SpA" e "ENEL S.p.A." finiscono per essere due
  // soggetti distinti nel Report, e il totale per fornitore si spezza in due.
  // Qui si scarica la sola colonna fornitore e si raggruppa in JavaScript
  // ignorando maiuscole e spazi doppi, tenendo come etichetta la grafia più
  // usata: è quella che l'utente si ritrova proposta la volta dopo.
  async fornitoriNoti() { return nomiNoti('fatture', 'fornitore'); },
};

// Condivisa fra fatture (fornitore) e fatture attive (cliente): stessa query,
// stessa normalizzazione. Il risultato resta in cache per tutta la sessione,
// così aprire dieci editor di fila non fa dieci giri sul database.
const _cacheNomi = new Map();
export function svuotaCacheNomi() { _cacheNomi.clear(); }
export async function nomiNoti(tabella, colonna) {
  const chiave = `${tabella}.${colonna}`;
  if (_cacheNomi.has(chiave)) return _cacheNomi.get(chiave);
  const sb = await sbClient();
  const BLOCCO = 1000;
  const conteggi = new Map();   // chiave normalizzata -> Map(grafia -> quante volte)
  for (let da = 0; ; da += BLOCCO) {
    const { data, error } = await sb.from(tabella).select(`id, ${colonna}`)
      .order('id', { ascending: true }).range(da, da + BLOCCO - 1);
    if (error) throw error;
    for (const riga of data) {
      const grezzo = String(riga[colonna] || '').trim().replace(/\s+/g, ' ');
      if (!grezzo) continue;
      const norm = grezzo.toLowerCase();
      if (!conteggi.has(norm)) conteggi.set(norm, new Map());
      const grafie = conteggi.get(norm);
      grafie.set(grezzo, (grafie.get(grezzo) || 0) + 1);
    }
    if (data.length < BLOCCO) break;
  }
  const nomi = [...conteggi.values()]
    .map(grafie => [...grafie.entries()].sort((a, b) => b[1] - a[1])[0][0])   // la grafia più ricorrente
    .sort((a, b) => a.localeCompare(b, 'it'));
  _cacheNomi.set(chiave, nomi);
  return nomi;
}

function withResiduo(f) {
  // In centesimi interi: vedi residuoFattura in js/lib/numeri.js.
  const { versato, stornato, residuo } = residuoFattura(f.importo, f.pagamenti || [], f.note_credito_righe || []);
  return { ...f, _pagato: versato, _stornato: stornato, _residuo: residuo };
}

// ---------------------------------------------------------------
//  NOTE DI CREDITO — un documento (testata) che può stornare più fatture
//  insieme, ciascuna per una quota diversa (note_credito_righe). Solo
//  l'admin le scrive (stessa scelta fatta per i pagamenti veri e propri).
// ---------------------------------------------------------------
export const noteCredito = {
  // righe: [{ fattura_id, importo }, ...] — una per ciascuna fattura
  // stornata da questo stesso documento.
  async create({ numero, data, note }, righe) {
    const sb = await sbClient();
    const { data: u } = await sb.auth.getUser();
    const { data: testata, error: errTestata } = await sb.from('note_credito')
      .insert({ numero: numero || null, data, note: note || null, created_by: u?.user?.id })
      .select().single();
    if (errTestata) throw errTestata;
    const payloadRighe = righe.map(r => ({ nota_credito_id: testata.id, fattura_id: r.fattura_id, importo: r.importo }));
    const { error: errRighe } = await sb.from('note_credito_righe').insert(payloadRighe);
    if (errRighe) {
      // Le righe non sono state scritte: senza questa pulizia la testata
      // resterebbe orfana nel database, invisibile a qualunque vista
      // dell'app (tutte leggono le note di credito tramite le righe).
      await sb.from('note_credito').delete().eq('id', testata.id);
      throw errRighe;
    }
    return testata;
  },
  // Rimuove solo il legame con UNA fattura (una riga), non l'intero documento
  // — ma se era l'ultima riga rimasta, elimina anche la testata: altrimenti
  // resterebbe un documento "vuoto" per sempre, senza alcuna schermata per
  // trovarlo o cancellarlo.
  async removeRiga(rigaId) {
    const sb = await sbClient();
    const { data: riga, error: errGet } = await sb.from('note_credito_righe').select('nota_credito_id').eq('id', rigaId).single();
    if (errGet) throw errGet;
    const { error } = await sb.from('note_credito_righe').delete().eq('id', rigaId);
    if (error) throw error;
    const { count, error: errCount } = await sb.from('note_credito_righe')
      .select('id', { count: 'exact', head: true }).eq('nota_credito_id', riga.nota_credito_id);
    // La riga è già tolta: un errore qui non va fatto vedere come se lo
    // storno non fosse stato rimosso. Ma una testata rimasta senza righe è
    // invisibile in tutte le viste, quindi almeno lo si scrive in console e
    // si riprova la pulizia alla prossima occasione (chi chiama riceve
    // testataRimasta: true).
    if (errCount) { console.error('Nota di credito: conteggio delle righe non riuscito', errCount); return { testataRimasta: true }; }
    if (count === 0) {
      const { error: errTestata } = await sb.from('note_credito').delete().eq('id', riga.nota_credito_id);
      if (errTestata) { console.error('Nota di credito: testata rimasta senza righe', riga.nota_credito_id, errTestata); return { testataRimasta: true }; }
    }
    return { testataRimasta: false };
  },
};

// ---------------------------------------------------------------
//  PAGAMENTI (acconti / rate)
// ---------------------------------------------------------------
export const pagamenti = {
  // Il pagamento con la data più recente: come fatture.ultima, per dire fin
  // dove è aggiornato lo scadenziario.
  async ultimo() {
    const sb = await sbClient();
    const { data, error } = await sb.from('pagamenti').select('data_pagamento')
      .not('data_pagamento', 'is', null)
      .order('data_pagamento', { ascending: false }).limit(1);
    if (error) throw error;
    return data[0] || null;
  },
  // `decisore` è opzionale: serve solo per etichettare le eventuali proposte
  // di pagamento che questo pagamento chiude (vedi sotto), non per il
  // pagamento in sé.
  async add(fatturaId, rec, decisore) {
    const sb = await sbClient();
    const { data: u } = await sb.auth.getUser();
    const payload = { ...rec, fattura_id: fatturaId, created_by: u?.user?.id };
    const { data, error } = await sb.from('pagamenti').insert(payload).select().single();
    if (error) throw error;
    // Un pagamento registrato direttamente (fuori dal flusso "conferma
    // proposta", es. dal pagamento rapido) chiude la proposta ancora in attesa
    // per quella fattura: senza, resterebbe bloccata e riconfermabile in
    // seguito, con un secondo pagamento duplicato come conseguenza.
    //
    // Ma solo se ce n'è UNA. L'app permette di proposito più proposte
    // pendenti sulla stessa fattura (due acconti proposti separatamente: vedi
    // contaInAttesaPerFattura, che avvisa senza bloccare), e chiuderle tutte
    // insieme faceva sparire il secondo acconto come se fosse stato pagato.
    // Con più proposte aperte non si può indovinare quale sia stata pagata:
    // restano dove sono, e l'admin decide dalla pagina "Proposte".
    //
    // Lo fa il database (chiudi_proposta_unica): da quando registra i
    // pagamenti anche l'operatore, che per le RLS non vede le proposte altrui
    // e non può deciderle, dal client la proposta restava aperta. Se la
    // funzione non c'è ancora (patch non eseguita), si torna al modo di prima,
    // che per l'admin funziona.
    const { error: errChiudi } = await sb.rpc('chiudi_proposta_unica', { p_pagamento_id: data.id });
    if (!errChiudi) return data;
    const { data: pendenti } = await sb.from('proposte_pagamento')
      .select('id').eq('fattura_id', fatturaId).eq('stato', 'proposta');
    if (pendenti?.length === 1) {
      await sb.from('proposte_pagamento')
        .update({ stato: 'confermata', pagamento_id: data.id, decisa_da: u?.user?.id, decisa_da_nome: decisore?.nome || null, decisa_il: new Date().toISOString() })
        .eq('id', pendenti[0].id)
        .eq('stato', 'proposta');
    }
    return data;
  },
  async remove(id) {
    const sb = await sbClient();
    const { error } = await sb.from('pagamenti').delete().eq('id', id);
    if (error) throw error;
  },
  // Somma dei pagamenti in un intervallo di date, di QUALUNQUE fattura anche
  // se ormai archiviata (vedi fatture.listAperte/listArchivio): le statistiche
  // "Pagato questo mese/anno" della dashboard devono contare anche un
  // pagamento appena registrato su una fattura vecchia già chiusa, che non fa
  // più parte del sottoinsieme caricato di default.
  //
  //  Come list(), scorre a blocchi: PostgREST limita ogni risposta a 1000
  //  righe, quindi superati i 1000 pagamenti nel periodo la somma risultava
  //  più bassa del vero — in silenzio, senza alcun errore visibile. È lo
  //  stesso difetto già corretto per l'elenco fatture.
  //  Dal 27/09/2026 la somma la fa il database (somma_pagamenti, vedi
  //  supabase/patch-2026-09-27-somme-periodo.sql): una riga sola invece di
  //  tutte quelle del periodo. Finché la patch non è stata eseguita la
  //  funzione non esiste (PGRST202) e si ripiega sul calcolo qui sotto.
  async sommaPeriodo(da, a) {
    const sb = await sbClient();
    const { data: somma, error: errRpc } = await sb.rpc('somma_pagamenti', { p_da: da, p_a: a });
    if (!errRpc) return Number(somma) || 0;
    if (errRpc.code !== 'PGRST202') throw errRpc;
    const BLOCCO = 1000;
    let centesimi = 0;
    for (let inizio = 0; ; inizio += BLOCCO) {
      const { data, error } = await sb.from('pagamenti').select('importo')
        .gte('data_pagamento', da).lte('data_pagamento', a)
        .order('id', { ascending: true })   // ordine stabile: senza, i blocchi possono sovrapporsi
        .range(inizio, inizio + BLOCCO - 1);
      if (error) throw error;
      centesimi = data.reduce((s, p) => s + Math.round(Number(p.importo || 0) * 100), centesimi);
      if (data.length < BLOCCO) break;
    }
    return centesimi / 100;
  },
};

// ---------------------------------------------------------------
//  RITENUTE D'ACCONTO
// ------------------------------------------------------------
//  Le fatture con ritenuta (di qualunque anno: una fattura vecchia pagata
//  oggi matura una ritenuta da versare il mese prossimo, anche se è già in
//  archivio) e gli F24 già versati, un mese per riga. I conti stanno in
//  js/lib/ritenute.js.
// ---------------------------------------------------------------
export const ritenute = {
  async fatture() {
    const sb = await sbClient();
    const BLOCCO = 1000;
    const tutte = [];
    for (let da = 0; ; da += BLOCCO) {
      const { data, error } = await sb.from('fatture')
        .select('id, fornitore, partita_iva, numero_fattura, data_fattura, importo, stato, ritenuta, ritenuta_codice_tributo, pagamenti(id, importo, data_pagamento, metodo)')
        .not('ritenuta', 'is', null)
        .order('id', { ascending: true })
        .range(da, da + BLOCCO - 1);
      if (error) throw error;
      tutte.push(...data);
      if (data.length < BLOCCO) break;
    }
    return tutte;
  },
  // Fatture senza ritenuta segnata ma che nelle note ne parlano: quelle
  // registrate prima che il campo esistesse (vedi ritenutaDaNote).
  async daNote() {
    const sb = await sbClient();
    const { data, error } = await sb.from('fatture')
      .select('id, fornitore, numero_fattura, data_fattura, importo, stato, note')
      .is('ritenuta', null).eq('tipo_documento', 'fattura').ilike('note', '%ritenuta%')
      .order('data_fattura', { ascending: false }).limit(500);
    if (error) throw error;
    return data || [];
  },
  async segna(id, ritenuta, codice) {
    const sb = await sbClient();
    const { error } = await sb.from('fatture').update({ ritenuta, ritenuta_codice_tributo: codice }).eq('id', id);
    if (error) throw error;
  },
  async versamenti() {
    const sb = await sbClient();
    const { data, error } = await sb.from('ritenute_versamenti').select('*').order('mese', { ascending: false });
    if (error) throw error;
    return data || [];
  },
  // Un mese ha al più un versamento (vincolo unique su mese): segnarlo di
  // nuovo lo corregge invece di aggiungerne un secondo.
  async segnaVersato({ mese, data_versamento, importo, note }) {
    const sb = await sbClient();
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb.from('ritenute_versamenti')
      .upsert({ mese, data_versamento, importo, note: note || null, created_by: u?.user?.id }, { onConflict: 'mese' })
      .select().single();
    if (error) throw error;
    return data;
  },
  async annullaVersamento(id) {
    const sb = await sbClient();
    const { error } = await sb.from('ritenute_versamenti').delete().eq('id', id);
    if (error) throw error;
  },
};

// ---------------------------------------------------------------
//  PROPOSTE DI PAGAMENTO
// ------------------------------------------------------------
//  L'operatore propone (importo, data prevista, metodo); solo l'admin può
//  confermarle (scrive il pagamento vero e proprio, che a sua volta fa
//  scattare il ricalcolo automatico dello stato della fattura) o rifiutarle.
//  Le RLS filtrano già cosa list() restituisce: l'operatore vede solo le
//  proprie proposte, l'admin le vede tutte.
// ---------------------------------------------------------------
export const proposte = {
  // Include i pagamenti/note di credito della fattura collegata per poterne
  // calcolare il residuo (vedi withResiduo): senza, l'admin confermava una
  // proposta senza sapere se la fattura risultava già saldata da un altro
  // pagamento nel frattempo.
  async list() {
    const sb = await sbClient();
    const BLOCCO = 1000;
    const tutte = [];
    for (let da = 0; ; da += BLOCCO) {
      const { data, error } = await sb.from('proposte_pagamento')
        .select('*, fatture(fornitore, numero_fattura, data_fattura, importo, scadenza, stato, pagamenti(*), note_credito_righe(*))')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })   // ordine stabile: senza, i blocchi possono sovrapporsi
        .range(da, da + BLOCCO - 1);
      if (error) throw error;
      tutte.push(...data);
      if (data.length < BLOCCO) break;
    }
    return tutte.map(r => ({ ...r, fatture: r.fatture ? withResiduo(r.fatture) : r.fatture }));
  },
  async create(fatturaId, rec, proponente) {
    const sb = await sbClient();
    const { data: u } = await sb.auth.getUser();
    const payload = { ...rec, fattura_id: fatturaId, proposta_da: u?.user?.id, proposta_da_nome: proponente?.nome || null, proposta_da_email: proponente?.email || null };
    const { data, error } = await sb.from('proposte_pagamento').insert(payload).select().single();
    if (error) throw error; return data;
  },
  // Mappa fattura_id -> n. proposte ancora in attesa, per i badge 📨 della
  // dashboard. Volutamente NON usa list(): quella porta con sé l'embed di
  // fatture(…, pagamenti(*), note_credito_righe(*)) ed era la query più
  // pesante dell'app, rieseguita ad ogni caricamento e ad ogni ricarica solo
  // per contare dei badge. Qui si scaricano due sole colonne delle sole
  // proposte ancora aperte (e si pagina, perché anche questa risposta è
  // soggetta al limite di 1000 righe di PostgREST).
  async conteggioInAttesa() {
    const sb = await sbClient();
    const BLOCCO = 1000;
    const mappa = new Map();
    for (let inizio = 0; ; inizio += BLOCCO) {
      const { data, error } = await sb.from('proposte_pagamento')
        .select('id, fattura_id').eq('stato', 'proposta')
        .order('id', { ascending: true })
        .range(inizio, inizio + BLOCCO - 1);
      if (error) throw error;
      for (const r of data) mappa.set(r.fattura_id, (mappa.get(r.fattura_id) || 0) + 1);
      if (data.length < BLOCCO) break;
    }
    return mappa;
  },
  // Quante proposte sono già in attesa per questa fattura: usato solo per
  // avvisare prima di inviarne una seconda (es. doppio click), non per
  // impedirlo — può essere voluto (due acconti proposti separatamente).
  async contaInAttesaPerFattura(fatturaId) {
    const sb = await sbClient();
    const { count, error } = await sb.from('proposte_pagamento')
      .select('id', { count: 'exact', head: true }).eq('fattura_id', fatturaId).eq('stato', 'proposta');
    if (error) throw error;
    return count || 0;
  },
  // Ritira una propria proposta ancora in attesa (le RLS impediscono di
  // cancellare quelle altrui o già decise dall'admin).
  async remove(id) {
    const sb = await sbClient();
    const { error } = await sb.from('proposte_pagamento').delete().eq('id', id);
    if (error) throw error;
  },
  // Registra il pagamento vero e proprio e marca la proposta come confermata.
  // Si "prenota" la proposta PRIMA di scrivere il pagamento, passandola a
  // 'confermata' solo se in quel momento è ancora 'proposta' (condizione
  // nella .eq qui sotto): se due admin la confermano quasi insieme, il
  // secondo update tocca zero righe e la funzione si ferma subito, invece
  // di creare comunque un secondo pagamento duplicato.
  async confermare(proposta, { importo, data_pagamento, metodo }, decisore) {
    const sb = await sbClient();
    const { data: u } = await sb.auth.getUser();
    const { data: prenotate, error: errPrenota } = await sb.from('proposte_pagamento')
      .update({ stato: 'confermata', decisa_da: u?.user?.id, decisa_da_nome: decisore?.nome || null, decisa_il: new Date().toISOString() })
      .eq('id', proposta.id).eq('stato', 'proposta')
      .select('id');
    if (errPrenota) throw errPrenota;
    if (!prenotate || !prenotate.length) throw new Error('Questa proposta è già stata gestita nel frattempo (da un altro admin, o in un\'altra scheda).');
    const { data: pag, error: errPag } = await sb.from('pagamenti')
      .insert({ fattura_id: proposta.fattura_id, importo, data_pagamento, metodo: metodo || null, created_by: u?.user?.id })
      .select().single();
    if (errPag) {
      // Il pagamento non è stato registrato: si riporta la proposta in
      // attesa invece di lasciarla "confermata" senza alcun pagamento
      // collegato, cosa che la nasconderebbe per sempre senza che sia
      // stato davvero pagato nulla.
      await sb.from('proposte_pagamento').update({ stato: 'proposta', decisa_da: null, decisa_da_nome: null, decisa_il: null }).eq('id', proposta.id);
      throw errPag;
    }
    const { error: errLink } = await sb.from('proposte_pagamento').update({ pagamento_id: pag.id }).eq('id', proposta.id);
    // A questo punto il pagamento ESISTE: un errore generico qui faceva
    // credere che non fosse stato registrato, e lo si registrava una seconda
    // volta a mano. Manca solo il collegamento, e lo si dice.
    if (errLink) throw new Error('Il pagamento è stato registrato, ma non collegato alla proposta: non registrarlo di nuovo. (' + errLink.message + ')');
    return pag;
  },
  // Solo una proposta ancora in attesa si può rifiutare, come per confermare:
  // senza la condizione sullo stato, un admin con la pagina vecchia poteva
  // segnare "rifiutata" una proposta già confermata (col pagamento già
  // registrato), e l'operatore la riproponeva — un pagamento doppio.
  async rifiutare(id, motivo, decisore) {
    const sb = await sbClient();
    const { data: u } = await sb.auth.getUser();
    const { data: rifiutate, error } = await sb.from('proposte_pagamento')
      .update({ stato: 'rifiutata', decisa_da: u?.user?.id, decisa_da_nome: decisore?.nome || null, decisa_il: new Date().toISOString(), motivo_rifiuto: motivo || null })
      .eq('id', id).eq('stato', 'proposta')
      .select('id');
    if (error) throw error;
    if (!rifiutate || !rifiutate.length) throw new Error('Questa proposta è già stata gestita nel frattempo (da un altro admin, o in un\'altra scheda).');
  },
};

// ---------------------------------------------------------------
//  IMPOSTAZIONI (riga singola, configurazione globale)
// ---------------------------------------------------------------
export const impostazioni = {
  async get() {
    const sb = await sbClient();
    const { data, error } = await sb.from('impostazioni').select('*').eq('id', 1).single();
    if (error) throw error;
    return data;
  },
  async save(rec) {
    const sb = await sbClient();
    const { data, error } = await sb.from('impostazioni').update(rec).eq('id', 1).select().single();
    if (error) throw error;
    return data;
  },
};

// ---------------------------------------------------------------
//  LOG MODIFICHE (solo admin)
// ---------------------------------------------------------------
export const logModifiche = {
  async list({ limit = 300 } = {}) {
    const sb = await sbClient();
    const { data, error } = await sb.from('log_modifiche').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw error; return data;
  },
};
