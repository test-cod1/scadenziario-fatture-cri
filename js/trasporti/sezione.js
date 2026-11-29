// ============================================================
//  SEZIONE TRASPORTI — punto di ingresso unico.
//  Fa quello che nel vecchio gestionale autonomo faceva startApp(): carica le
//  impostazioni (parametri di calcolo, mezzi, prezzi carburante), aggiorna il
//  prezzo medio italiano dalla fonte ufficiale e poi smista alla vista
//  giusta. Sta qui e non in js/app.js perché il router del portale non deve
//  sapere come funziona una singola sezione.
// ============================================================
import { impostazioni } from './data/store.js';
import { fetchPrezzoItaliaLive, applicaPrezzoItaliaLive } from './data/fuel-prices.js';
import { renderDashboard } from './views/dashboard.js';
import { renderPreventivo } from './views/preventivo.js';
import { renderImpostazioni } from './views/impostazioni.js';

// Le impostazioni si tengono in memoria per non rileggerle a ogni cambio di
// pagina, ma non per sempre (come in formazione, assistenze e straordinari):
// chi lavora con la scheda aperta continuerebbe a preventivare con tariffa,
// consumi e prezzi vecchi anche ore dopo che un collega li ha cambiati.
// Cinque minuti evitano la lettura a ogni clic senza farle invecchiare.
const DURATA_CACHE = 5 * 60 * 1000;
let _imp = null;
let _impLetteAlle = 0;

// La media MISE del prezzo italiano cambia una volta al giorno: si tiene più
// a lungo delle impostazioni, così rileggere queste ultime ogni cinque
// minuti non aggiunge ogni volta fino a 4 secondi di attesa della fonte.
const DURATA_PREZZO_LIVE = 6 * 60 * 60 * 1000;
let _live = null;
let _liveLettoAlle = 0;

async function prezzoItaliaLive() {
  if (_live && Date.now() - _liveLettoAlle < DURATA_PREZZO_LIVE) return _live;
  // Se la fonte non risponde entro pochi secondi si procede con i valori di
  // riferimento salvati (o con l'ultima media letta), senza bloccare
  // l'apertura della sezione.
  const live = await Promise.race([
    fetchPrezzoItaliaLive().catch(() => null),
    new Promise(res => setTimeout(() => res(null), 4000)),
  ]);
  if (live) { _live = live; _liveLettoAlle = Date.now(); }
  return live || _live;
}

async function caricaImpostazioni() {
  const imp = await impostazioni.get();
  // Prezzo Italia aggiornato dai dati ufficiali MISE.
  const live = await prezzoItaliaLive();
  imp._prezzoItaliaLiveAl = applicaPrezzoItaliaLive(imp, live) ? live.aggiornatoAl : null;
  _impLetteAlle = Date.now();
  return imp;
}

export async function renderTrasporti(view, ctx, sub, param) {
  if (!_imp || Date.now() - _impLetteAlle > DURATA_CACHE) _imp = await caricaImpostazioni();

  const ctxT = {
    user: ctx.user,
    imp: _imp,
    go: ctx.go,
    // Ruolo 'lettore': le viste mostrano tutto ma non offrono nulla che scriva.
    solaLettura: !!ctx.solaLettura,
    // Si rilegge passando da caricaImpostazioni() e non da impostazioni.get():
    // quest'ultima restituisce solo ciò che sta su Supabase, quindi dopo un
    // salvataggio delle impostazioni il prezzo italiano tornava al valore
    // salvato, perdendo la media MISE del giorno applicata all'ingresso nella
    // sezione (e con essa la data di aggiornamento).
    reloadImp: async () => { _imp = await caricaImpostazioni(); ctxT.imp = _imp; },
  };

  // La pagina iniziale della sezione è il preventivo nuovo: chi è in sola
  // visualizzazione non può scriverlo, e finisce sull'elenco. replace() e non
  // un link: «Indietro» non deve riportarlo qui per rimandarlo avanti.
  if (sub === 'nuovo' && ctxT.solaLettura) { location.replace('#/trasporti/preventivi'); return; }
  if (sub === 'nuovo') return renderPreventivo(view, null, ctxT);
  if (sub === 'preventivo' && param) return renderPreventivo(view, param, ctxT);
  if (sub === 'impostazioni') return renderImpostazioni(view, ctxT);
  return renderDashboard(view, ctxT);
}
