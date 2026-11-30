// ============================================================
//  Patenti CRI: le regole del modulo (js/lib/patenti.mjs) e l'endpoint
//  pubblico che i volontari chiamano senza login (functions/api/
//  patenti.js), provato su un database finto. Il link è uno per tutti:
//  l'endpoint deve accettare solo richieste in regola e tenere a bada chi
//  volesse usarlo per riempire la tabella.
// ============================================================
import { gruppo, prova, uguale, vero } from './aiuto.mjs';
import { controllaRichiesta, PATENTI, percorsoDi, documentiMancanti, servonoRiflessi, serveFoglioRosa, supportoDaGestire } from '../js/lib/patenti.mjs';
import { erroreLettura } from '../js/patenti/data/store.js';
import { improntaIp } from '../functions/_lib/limiti.js';
import { onRequestPost, MAX_PER_MITTENTE, MAX_AL_GIORNO, emailSupporto, EMAIL_SUPPORTO } from '../functions/api/patenti.js';

gruppo('Patenti — regole del modulo');

const TUTTI = { fototessera: true, patente_civile: true, carta_identita: true };
const OK = { nome: '  Mario ', cognome: 'Rossi', tipo: 'nuova', patente: '5', documenti_gaia: TUTTI };

prova('i percorsi delle otto patenti', () => {
  uguale(PATENTI.map(p => p.percorso), ['diretta', 'diretta', 'diretta', 'pratica', 'esame', 'pratica', 'pratica', 'pratica']);
  uguale(percorsoDi(9), null);
});

prova('una richiesta in regola passa, ripulita e col suo percorso', () => {
  const r = controllaRichiesta({ ...OK, estraneo: '<script>' });
  vero(r.ok, JSON.stringify(r.errori));
  uguale(r.dati, { nome: 'Mario', cognome: 'Rossi', tipo: 'nuova', patente: 5, documenti_gaia: ['fototessera', 'patente_civile', 'carta_identita'], percorso: 'esame' });
});

prova('il test dei riflessi serve per la patente 5 e le superiori, nuove o da rinnovare', () => {
  uguale([1, 2, 3, 4, 5, 6, 7, 8].map(n => servonoRiflessi(n)), [false, false, false, false, true, true, true, true]);
  uguale(servonoRiflessi('7'), true, 'anche col numero scritto come testo, come arriva dal modulo');
  uguale(servonoRiflessi(''), false, 'senza patente scelta');
});

prova('il foglio rosa riguarda solo le nuove patenti dalla 4 in su', () => {
  uguale([1, 2, 3, 4, 5, 6, 7, 8].map(n => serveFoglioRosa('nuova', n)), [false, false, false, true, true, true, true, true]);
  uguale([4, 5, 8].map(n => serveFoglioRosa('rinnovo', n)), [false, false, false], 'mai per i rinnovi');
});

prova('bisogna dire se è una nuova patente o un rinnovo', () => {
  uguale(Object.keys(controllaRichiesta({ ...OK, tipo: '' }).errori), ['tipo']);
  uguale(Object.keys(controllaRichiesta({ ...OK, tipo: 'duplicato' }).errori), ['tipo']);
  uguale(controllaRichiesta({ ...OK, tipo: 'rinnovo' }).dati.tipo, 'rinnovo');
});

prova('nome, cognome e una patente da 1 a 8 sono obbligatori', () => {
  uguale(Object.keys(controllaRichiesta({ ...OK, nome: ' ', cognome: '', patente: 9 }).errori), ['nome', 'cognome', 'patente']);
  vero(!controllaRichiesta(null).ok);
});

prova('senza tutti e tre i documenti su Gaia non si invia, se non chiedendo supporto', () => {
  uguale(Object.keys(controllaRichiesta({ ...OK, documenti_gaia: { ...TUTTI, carta_identita: false } }).errori), ['documenti_gaia']);
  uguale(Object.keys(controllaRichiesta({ ...OK, documenti_gaia: { ...TUTTI, fototessera: 'true' } }).errori), ['documenti_gaia'], 'vale solo true');
  const r = controllaRichiesta({ ...OK, documenti_gaia: { ...TUTTI, carta_identita: false }, supporto: true });
  vero(r.ok, JSON.stringify(r.errori));
  uguale(r.dati.documenti_gaia, ['fototessera', 'patente_civile']);
  uguale(documentiMancanti(r.dati.documenti_gaia).map(d => d.id), ['carta_identita']);
});

prova('chi ha tutti i documenti non può chiedere supporto', () => {
  uguale(Object.keys(controllaRichiesta({ ...OK, supporto: true }).errori), ['documenti_gaia']);
});

prova('per il rinnovo serve la foto della patente CRI, non la patente civile', () => {
  const RINNOVO = { ...OK, tipo: 'rinnovo' };
  uguale(Object.keys(controllaRichiesta(RINNOVO).errori), ['documenti_gaia'], 'i tre documenti su Gaia non bastano');
  const r = controllaRichiesta({ ...RINNOVO, documenti_gaia: { ...TUTTI, foto_patente_cri: true } });
  vero(r.ok, JSON.stringify(r.errori));
  uguale(r.dati.documenti_gaia.at(-1), 'foto_patente_cri');
  uguale(documentiMancanti(['fototessera', 'patente_civile', 'carta_identita'], 'rinnovo').map(d => d.id), ['foto_patente_cri']);
  uguale(documentiMancanti(['fototessera', 'carta_identita', 'foto_patente_cri'], 'rinnovo'), [], 'la patente civile non serve');
  const s = controllaRichiesta({ ...RINNOVO, documenti_gaia: { fototessera: true, carta_identita: true, foto_patente_cri: true } });
  vero(s.ok, JSON.stringify(s.errori));
  vero(!s.dati.documenti_gaia.includes('patente_civile'));
  vero(controllaRichiesta({ ...RINNOVO, supporto: true }).ok, 'senza la foto può chiedere supporto');
});

prova('per una nuova patente la foto non si chiede e non si salva', () => {
  const r = controllaRichiesta({ ...OK, documenti_gaia: { ...TUTTI, foto_patente_cri: true } });
  vero(r.ok);
  vero(!r.dati.documenti_gaia.includes('foto_patente_cri'));
  uguale(documentiMancanti(['fototessera', 'patente_civile', 'carta_identita'], 'nuova'), []);
  uguale(documentiMancanti(['fototessera', 'patente_civile', 'carta_identita'], null), [], 'le richieste arrivate prima del tipo');
});

// Il pallino in home e il numero nel menu contavano solo le «Nuove», il
// filtro «Serve supporto» che aprono anche quelle «In lavorazione»: il
// pallino diceva 2 e la lista ne mostrava 5. Ora la regola è una sola.
prova('serve supporto: documento mancante e ancora «Nuova»', () => {
  const manca = ['fototessera', 'patente_civile'];
  const tutti = ['fototessera', 'patente_civile', 'carta_identita'];
  vero(supportoDaGestire({ stato: 'nuova', tipo: 'nuova', documenti_gaia: manca }));
  vero(!supportoDaGestire({ stato: 'in_lavorazione', tipo: 'nuova', documenti_gaia: manca }), 'presa in mano: esce dal conto');
  vero(!supportoDaGestire({ stato: 'completata', tipo: 'nuova', documenti_gaia: manca }));
  vero(!supportoDaGestire({ stato: 'nuova', tipo: 'nuova', documenti_gaia: tutti }), 'documenti completi');
  vero(supportoDaGestire({ stato: 'nuova', tipo: 'rinnovo', documenti_gaia: tutti }), 'al rinnovo manca la foto della patente CRI');
  vero(!supportoDaGestire(null));
});

prova('se la lettura fallisce, il messaggio indica la patch giusta', () => {
  vero(erroreLettura({ code: '42P01', message: 'relation "public.richieste_patenti" does not exist' }).message.includes('patch-2026-11-06'));
  vero(erroreLettura({ code: 'PGRST205', message: "Could not find the table 'public.richieste_patenti'" }).message.includes('patch-2026-11-06'));
  vero(erroreLettura({ code: '42703', message: 'column richieste_patenti.tipo does not exist' }).message.includes('patch-2026-11-07-patenti-tipo'));
  const permessi = { code: '42501', message: 'permission denied for table richieste_patenti' };
  uguale(erroreLettura(permessi), permessi, 'un errore di permessi non è «manca la patch»');
});

prova('i nomi hanno un tetto di lunghezza', () => {
  uguale(controllaRichiesta({ ...OK, nome: 'x'.repeat(500) }).dati.nome.length, 80);
});

// ---------- L'endpoint, con un Supabase finto ----------
gruppo('Patenti — endpoint pubblico');

const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'chiave-di-servizio-di-prova-lunga', SUPABASE_URL: 'https://db' };
let righe;
let email = [];          // le email che l'endpoint ha provato a mandare
let emailRifiutata = false;
// Il contatore atomico (consuma_limite_anonimo): chiave -> conteggio. Con
// contatoreGiu risponde 404, come se la patch non fosse eseguita.
const contatori = new Map();
let contatoreGiu = false;
const azzera = () => { righe = []; email = []; emailRifiutata = false; contatori.clear(); contatoreGiu = false; };
const finto = async (url, opz = {}) => {
  const u = new URL(url);
  if (u.hostname === 'api.resend.com') {
    email.push(JSON.parse(opz.body));
    return new Response(emailRifiutata ? 'no' : '{}', { status: emailRifiutata ? 500 : 200 });
  }
  if (u.pathname.endsWith('/rpc/consuma_limite_anonimo')) {
    if (contatoreGiu) return new Response('{}', { status: 404 });
    const { p_chiave } = JSON.parse(opz.body);
    contatori.set(p_chiave, (contatori.get(p_chiave) || 0) + 1);
    return new Response(String(contatori.get(p_chiave)), { status: 200 });
  }
  const filtri = [...u.searchParams].filter(([k]) => k !== 'select');
  const passa = (r) => filtri.every(([k, v]) => {
    const [op, val] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)];
    return op === 'gte' ? r[k] >= val : String(r[k]) === val;
  });
  if (opz.method === 'HEAD') {
    const n = righe.filter(passa).length;
    return new Response(null, { status: 200, headers: { 'Content-Range': `0-0/${n}` } });
  }
  if (opz.method === 'POST') {
    righe.push({ ...JSON.parse(opz.body), created_at: new Date().toISOString() });
    return new Response(null, { status: 201 });
  }
  return new Response('[]', { status: 405 });
};
// Il fetch finto resta al suo posto finché c'è una chiamata in corso: con
// più chiamate in parallelo, la prima che finiva rimetteva quello vero
// mentre le altre lo stavano ancora usando.
let inCorso = 0, fetchVero = null;
async function chiama(corpo, { env = ENV, ip = '1.2.3.4' } = {}) {
  const request = new Request('https://x/api/patenti', { method: 'POST', headers: { 'CF-Connecting-IP': ip },
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
  if (inCorso++ === 0) { fetchVero = globalThis.fetch; globalThis.fetch = finto; }
  try {
    const res = await onRequestPost({ request, env });
    return { status: res.status, corpo: await res.json(), cache: res.headers.get('Cache-Control') };
  } finally { if (--inCorso === 0) globalThis.fetch = fetchVero; }
}

const ENV_EMAIL = { ...ENV, RESEND_API_KEY: 'k', PROMEMORIA_MITTENTE: 'Amministrazione <a@b.it>' };
const SUPPORTO = { ...OK, documenti_gaia: { fototessera: true, patente_civile: false, carta_identita: false }, supporto: true };

prova('chi chiede supporto fa partire un\'email alla segreteria', async () => {
  azzera();
  uguale((await chiama(SUPPORTO, { env: ENV_EMAIL })).status, 200);
  uguale(email.length, 1);
  uguale(email[0].to, [EMAIL_SUPPORTO]);
  vero(email[0].subject.includes('Mario Rossi'));
  vero(email[0].text.includes("carta d'identità") && email[0].text.includes('#/patenti/richieste/supporto'));
});

prova('una richiesta normale non manda email', async () => {
  azzera();
  uguale((await chiama(OK, { env: ENV_EMAIL })).status, 200);
  uguale(email.length, 0);
});

prova('se l\'email non parte la richiesta di supporto resta salvata', async () => {
  azzera(); emailRifiutata = true;
  uguale((await chiama(SUPPORTO, { env: ENV_EMAIL })).status, 200);
  uguale(righe.length, 1);
  emailRifiutata = false;
  righe = [];
  uguale((await chiama(SUPPORTO)).status, 200, 'anche senza servizio email configurato');
  uguale(righe.length, 1);
});

prova('il destinatario si cambia con PATENTI_EMAIL_SUPPORTO', () => {
  uguale(emailSupporto({ nome: 'A', cognome: 'B', patente: 3, documenti_gaia: [] }, { PATENTI_EMAIL_SUPPORTO: 'x@y.it' }).a, 'x@y.it');
  vero(emailSupporto({ nome: '<b>', cognome: 'B', patente: 3, documenti_gaia: [] }).html.includes('&lt;b&gt;'), 'il nome va scappato nell\'HTML');
});

prova('una richiesta in regola si salva, con l\'impronta e non l\'IP', async () => {
  azzera();
  const r = await chiama(OK);
  uguale([r.status, r.corpo.ok, r.cache], [200, true, 'no-store']);
  uguale(righe.length, 1);
  uguale([righe[0].nome, righe[0].percorso], ['Mario', 'esame']);
  vero(!JSON.stringify(righe[0]).includes('1.2.3.4'), 'l\'IP in chiaro non va salvato');
  const req = (ip) => new Request('https://x', { headers: { 'CF-Connecting-IP': ip } });
  uguale(righe[0].ip_hash, await improntaIp(req('1.2.3.4'), ENV.SUPABASE_SERVICE_ROLE_KEY));
});

prova('dati non in regola: 422 con gli errori, niente salvato', async () => {
  azzera();
  const r = await chiama({ ...OK, documenti_gaia: {} });
  uguale(r.status, 422);
  uguale(Object.keys(r.corpo.errori), ['documenti_gaia']);
  uguale(righe.length, 0);
});

prova('corpo non JSON o troppo grande', async () => {
  azzera();
  uguale((await chiama('{rotto')).status, 400);
  uguale((await chiama({ ...OK, nome: 'x'.repeat(5000) })).status, 413);
});

prova('una richiesta di supporto si salva con i soli documenti caricati', async () => {
  azzera();
  const r = await chiama({ ...OK, documenti_gaia: { fototessera: true, patente_civile: false, carta_identita: false }, supporto: true });
  uguale(r.status, 200);
  uguale(righe[0].documenti_gaia, ['fototessera']);
  vero(!('supporto' in righe[0]), 'il supporto non ha una colonna: lo dicono i documenti mancanti');
});

prova('il campo trappola risponde ok senza salvare', async () => {
  azzera();
  const r = await chiama({ ...OK, sito: 'http://spam' });
  uguale([r.status, righe.length], [200, 0]);
});

prova(`dallo stesso mittente al massimo ${MAX_PER_MITTENTE} richieste l'ora`, async () => {
  azzera();
  for (let i = 0; i < MAX_PER_MITTENTE; i++) uguale((await chiama(OK)).status, 200);
  uguale((await chiama(OK)).status, 429);
  uguale((await chiama(OK, { ip: '5.6.7.8' })).status, 200, 'un altro volontario passa');
});

prova(`oltre ${MAX_AL_GIORNO} richieste al giorno il modulo si ferma per tutti`, async () => {
  azzera();
  contatori.set('patenti:giorno', MAX_AL_GIORNO);
  uguale((await chiama(OK, { ip: '9.9.9.9' })).status, 429);
  uguale(righe.length, 0);
});

prova('IPv6: lo stesso blocco /64 conta come un solo mittente', async () => {
  azzera();
  for (let i = 0; i < MAX_PER_MITTENTE; i++) {
    uguale((await chiama(OK, { ip: `2001:db8:85a3:12:${i.toString(16)}::1` })).status, 200);
  }
  uguale((await chiama(OK, { ip: '2001:db8:85a3:12:ffff:1:2:3' })).status, 429, 'cambiare indirizzo nel /64 non azzera il limite');
  uguale((await chiama(OK, { ip: '2001:db8:85a3:13::1' })).status, 200, 'un altro /64 è un altro mittente');
  uguale(new Set(righe.map(r => r.ip_hash)).size, 2);
});

prova('il tetto per mittente tiene anche con tanti invii nello stesso istante', async () => {
  azzera();
  const esiti = await Promise.all(Array.from({ length: MAX_PER_MITTENTE + 5 }, () => chiama(OK)));
  uguale(esiti.filter(r => r.status === 200).length, MAX_PER_MITTENTE);
  uguale(righe.length, MAX_PER_MITTENTE);
});

prova("l'email di supporto parte solo alla prima richiesta del mittente nell'ora", async () => {
  azzera();
  for (let i = 0; i < 4; i++) uguale((await chiama(SUPPORTO, { env: ENV_EMAIL })).status, 200);
  uguale(righe.length, 4, 'le richieste si salvano tutte');
  uguale(email.length, 1, "ma l'email parte una volta sola");
  uguale((await chiama(SUPPORTO, { env: ENV_EMAIL, ip: '5.6.7.8' })).status, 200);
  uguale(email.length, 2, 'un altro mittente fa partire la sua');
});

prova('se il contatore non risponde, i tetti si contano sulle righe salvate', async () => {
  azzera(); contatoreGiu = true;
  const avviso = console.warn; console.warn = () => {};
  try {
    const adesso = new Date().toISOString();
    righe = Array.from({ length: MAX_AL_GIORNO }, (_, i) => ({ ip_hash: `h${i}`, created_at: adesso }));
    uguale((await chiama(OK)).status, 429, 'tetto giornaliero');
    righe = [];
    for (let i = 0; i < MAX_PER_MITTENTE; i++) uguale((await chiama(OK)).status, 200);
    uguale((await chiama(OK)).status, 429, 'tetto per mittente');
  } finally { console.warn = avviso; }
});

prova('senza chiave di servizio il modulo dice che non è disponibile', async () => {
  azzera();
  uguale((await chiama(OK, { env: {} })).status, 503);
});
