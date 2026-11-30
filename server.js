// ============================================================
//  Server statico per lo sviluppo locale + le /api/* del portale
//  Avvio:  node server.js      (poi apri http://localhost:4323)
//
//  Le chiavi si mettono in un file .dev.vars, una per riga:
//    GEMINI_API_KEY=...             lettura AI delle fatture (PDF/immagini)
//    SUPABASE_SERVICE_ROLE_KEY=...  creazione utenti (Supabase > Settings > API)
//    ORS_KEY=...                    percorsi e indirizzi dei preventivi trasporti
//  In alternativa si passano come variabili d'ambiente:
//    Windows PowerShell:  $env:GEMINI_API_KEY="la-tua-chiave"; node server.js
//    macOS/Linux:         GEMINI_API_KEY=la-tua-chiave node server.js
//  Senza chiavi il resto dell'app funziona comunque: manca solo la funzione
//  che dipende dalla chiave assente.
// ============================================================
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 4323;
// Solo da questo computer. In ascolto su tutte le interfacce (com'era fino
// al 27/09/2026) il server rispondeva a chiunque sulla stessa rete Wi-Fi, e
// chiunque poteva chiedergli, per esempio, i file di backup/ con fatture e
// profili veri. Per provarlo da un telefono sulla stessa rete, di proposito:
//   PowerShell:  $env:HOST="0.0.0.0"; node server.js
const HOST = process.env.HOST || '127.0.0.1';

// Chiavi dal file .dev.vars (stesso formato dei secret di Cloudflare): quelle
// già presenti nell'ambiente hanno la precedenza.
try {
  for (const riga of fs.readFileSync(path.join(ROOT, '.dev.vars'), 'utf8').split('\n')) {
    const m = riga.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}

// Le stesse intestazioni di sicurezza servite in produzione dal Worker (unica
// fonte in js/lib/securityHeaders.mjs, un modulo ES caricato qui con un
// import() dinamico perché questo file è CommonJS): se in locale non ci
// fossero, una violazione della CSP verrebbe scoperta solo dopo il deploy.
let HEADER_SICUREZZA = {};

// File e cartelle che non fanno parte del sito e non vanno mai serviti.
// L'elenco è quello di .assetsignore, letto da lì come fa la build di Pages
// (tools/build-pages.mjs): prima era una copia scritta a mano, rimasta senza
// backup/, test/ e README.md. Il confronto è in minuscolo perché su Windows
// il disco non distingue: "/Supabase/schema.sql" apriva lo stesso file di
// "/supabase/schema.sql" e aggirava il controllo.
const NON_SERVIBILI = new Set([
  '.dev.vars', '.env', '.git', '.wrangler', 'node_modules', 'dist', 'backup',
  ...fs.readFileSync(path.join(ROOT, '.assetsignore'), 'utf8')
    .split(/\r?\n/).map(r => r.trim()).filter(r => r && !r.startsWith('#'))
    .map(r => r.replace(/\/$/, '')),
].map(v => v.toLowerCase()));
function nonServibile(relativo) {
  const pezzi = relativo.split(path.sep).map(s => s.toLowerCase());
  return NON_SERVIBILI.has(pezzi[0])
    // Nessun file o cartella nascosta, a qualunque livello.
    || pezzi.some(s => s.startsWith('.'))
    // Nomi corti 8.3 di Windows: "/DEV~1.VAR" apriva .dev.vars (e
    // "/CLAUDE~1/…" la cartella .claude) scavalcando il confronto sul nome.
    // Nessun file del sito ha una tilde nel nome.
    || pezzi.some(s => s.includes('~'));
}

// Percorso vero del file sul disco, con i nomi lunghi: è su questo che si
// ripete il controllo, così nessun altro alias (nomi corti, maiuscole,
// collegamenti) può portare a un file escluso. null se il file non c'è.
function percorsoReale(file) {
  try { return fs.realpathSync.native(file); } catch { return null; }
}

// Con l'ascolto solo su questo computer (il default) si risponde solo a chi
// chiama il server col suo nome locale: una pagina web qualunque che facesse
// puntare un suo dominio a 127.0.0.1 (DNS rebinding) non può leggere i file.
const HOST_LOCALI = new Set(['localhost', '127.0.0.1', '[::1]']);
function hostAmmesso(intestazione) {
  if (HOST !== '127.0.0.1') return true;
  const nome = String(intestazione || '').replace(/:\d+$/, '').toLowerCase();
  return HOST_LOCALI.has(nome);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.webp': 'image/webp',
};

// Un indirizzo malformato ("/%E0%A4%A", un Host che non è un nome) faceva
// lanciare un'eccezione dentro il gestore async, che nessuno raccoglieva:
// con le versioni recenti di Node una promessa rifiutata e non gestita
// chiude il processo, e una sola richiesta spegneva il server.
const server = http.createServer(async (req, res) => {
  try {
    await gestisci(req, res);
  } catch {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad request');
  }
});

async function gestisci(req, res) {
  if (!hostAmmesso(req.headers.host)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Forbidden'); }
  const u = new URL(req.url, `http://${req.headers.host}`);

  if (u.pathname.startsWith('/api/')) return apiFunction(req, res, u.pathname);

  let p = decodeURIComponent(u.pathname);
  if (p === '/') p = '/index.html';
  // Indirizzi senza .html (/patenti): Cloudflare Pages li serve così, ed è
  // quello il link che il portale fa mandare ai volontari.
  if (!path.extname(p) && fs.existsSync(path.join(ROOT, `${p}.html`))) p = `${p}.html`;
  const file = path.join(ROOT, p);
  // path.sep in coda: senza, una cartella FRATELLA il cui nome inizia come
  // ROOT (es. "…-backup") avrebbe superato il controllo.
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  // Stessa lista di .assetsignore, che in produzione tiene questi file fuori
  // dagli asset serviti dal Worker: in locale mancava, e `GET /.dev.vars`
  // restituiva in chiaro la chiave Gemini e la service_role key di Supabase.
  if (nonServibile(path.relative(ROOT, file))) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  const reale = percorsoReale(file);
  const radiceReale = percorsoReale(ROOT);
  if (!reale || !radiceReale || !reale.startsWith(radiceReale + path.sep)
      || nonServibile(path.relative(radiceReale, reale))) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found');
  }
  fs.readFile(reale, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, Object.assign({
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    }, HEADER_SICUREZZA));
    res.end(data);
  });
}
Promise.all([import('./js/lib/securityHeaders.mjs'), import('./functions/_lib/rotte.js')]).then(([{ HEADER_SICUREZZA: h }, rotte]) => {
  HEADER_SICUREZZA = h;
  ROTTE = rotte;
  const stato = (n) => `${n} ${process.env[n] ? 'presente' : 'ASSENTE'}`;
  server.listen(PORT, HOST, () => console.log(
    `Server attivo su http://localhost:${PORT}  (${stato('GEMINI_API_KEY')}, ${stato('SUPABASE_SERVICE_ROLE_KEY')}, ${stato('ORS_KEY')})`));
});

// ============================================================
//  /api/* — qui girano LE STESSE function che stanno in produzione
//  (functions/api/*.js), non una loro copia riscritta per Node: prima erano
//  duplicate a mano in questo file e le due versioni finivano per divergere
//  (il controllo del ruolo in /api/crea-utente era rimasto indietro di una
//  riscrittura). Le function sono scritte per l'ambiente Worker, che espone
//  le stesse API standard del web disponibili in Node: si costruisce una
//  Request, si chiama l'handler e si riversa la Response nella risposta HTTP.
// ============================================================
// L'elenco delle route è quello di produzione (functions/_lib/rotte.js,
// caricato all'avvio): prima ce n'era una copia qui, e /api/elimina-utente
// in locale non esisteva.
let ROTTE = null;

// La cache edge di Cloudflare (usata da /api/prezzo-italia per non riscaricare
// l'elenco dei distributori ad ogni richiesta) in Node non esiste: qui si
// finge una cache sempre vuota, così la function funziona lo stesso e in
// locale i dati sono semplicemente sempre freschi.
if (!globalThis.caches) {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
}

// L'indirizzo della connessione, senza il prefisso "::ffff:" che Node mette
// agli IPv4 quando ascolta anche in IPv6.
function indirizzoClient(req) {
  return String(req.socket?.remoteAddress || '').replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '');
}

function leggiCorpo(req) {
  return new Promise((res) => {
    const pezzi = [];
    req.on('data', (c) => pezzi.push(c));
    req.on('end', () => res(Buffer.concat(pezzi)));
  });
}

async function apiFunction(req, res, pathname) {
  const route = ROTTE.ROUTES[pathname];
  if (!route) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Endpoint inesistente.' }));
  }
  const handler = route[req.method];
  if (!handler) {
    res.writeHead(405, { 'Content-Type': 'application/json', Allow: Object.keys(route).join(', ') });
    return res.end(JSON.stringify({ error: 'Metodo non ammesso.' }));
  }
  const corpo = ['GET', 'HEAD'].includes(req.method) ? undefined : await leggiCorpo(req);
  // Le intestazioni di Node possono avere valori multipli (array): la Request
  // standard vuole stringhe.
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k] = Array.isArray(v) ? v.join(', ') : v;
  // In produzione CF-Connecting-IP lo scrive Cloudflare e il client non può
  // cambiarlo; qui arrivava così come lo mandava il client, che cambiandolo a
  // ogni richiesta azzerava i limiti per indirizzo degli endpoint pubblici.
  // Vale l'indirizzo vero della connessione (Node dà i nomi in minuscolo).
  headers['cf-connecting-ip'] = indirizzoClient(req);
  const request = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers, body: corpo });

  try {
    // `waitUntil` serve alle function che continuano un lavoro dopo aver
    // risposto (in produzione: salvare in cache). Qui non c'è nulla da tenere
    // in vita — il processo resta acceso comunque — ma la funzione deve
    // esistere, altrimenti la chiamata va in errore.
    const out = await handler({ request, env: process.env, waitUntil: (p) => Promise.resolve(p).catch(() => {}) });
    const buf = Buffer.from(await out.arrayBuffer());
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(buf);
  } catch (e) {
    console.error(`[api] ${pathname}:`, e);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Errore interno: ' + e.message }));
  }
}

