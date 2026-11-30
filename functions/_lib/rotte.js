// ============================================================
//  Elenco delle /api/* con i metodi ammessi, in un posto solo.
//  Lo usano sia worker.js (deploy come Worker, dove le route vanno
//  instradate a mano) sia functions/_middleware.js (deploy su Pages, dove
//  le route le trova Pages dai nomi dei file ma il 405 sul metodo sbagliato
//  va dato da noi): aggiungendo un endpoint si scrive qui e basta.
// ============================================================

import { onRequestPost as estraiFatturaPost } from '../api/estrai-fattura.js';
import { onRequestPost as estraiFatturaAttivaPost } from '../api/estrai-fattura-attiva.js';
import { onRequestPost as creaUtentePost } from '../api/crea-utente.js';
import { onRequestPost as eliminaUtentePost } from '../api/elimina-utente.js';
import { onRequestPost as geocodePost } from '../api/geocode.js';
import { onRequestPost as routePost } from '../api/route.js';
import { onRequestGet as prezzoItaliaGet } from '../api/prezzo-italia.js';
import { onRequestGet as prezzoEuGet } from '../api/prezzo-eu.js';
import { onRequestPost as promemoriaPost } from '../api/promemoria.js';
import { onRequestPost as promemoriaProvaPost } from '../api/promemoria-prova.js';
import { onRequestPost as telegramPost } from '../api/telegram.js';
import { onRequestGet as telegramStatoGet } from '../api/telegram-stato.js';
import { onRequestPost as telegramConfiguraPost } from '../api/telegram-configura.js';
import { onRequestPost as datiFatturazionePost } from '../api/dati-fatturazione.js';
import { onRequestPost as patentiPost } from '../api/patenti.js';
import { onRequestPost as centroCondivisoPost } from '../api/centro-condiviso.js';
import { onRequestPost as emailAccessoPost } from '../api/email-accesso.js';

export const ROUTES = {
  '/api/estrai-fattura': { POST: estraiFatturaPost },
  '/api/estrai-fattura-attiva': { POST: estraiFatturaAttivaPost },
  '/api/crea-utente': { POST: creaUtentePost },
  '/api/elimina-utente': { POST: eliminaUtentePost },
  // Sezione trasporti: proxy verso OpenRouteService (chiave ORS_KEY lato
  // server) e prezzi carburante ufficiali.
  '/api/geocode': { POST: geocodePost },
  '/api/route': { POST: routePost },
  '/api/prezzo-italia': { GET: prezzoItaliaGet },
  '/api/prezzo-eu': { GET: prezzoEuGet },
  // Promemoria email: il primo lo chiama il timer del database, il secondo
  // l'utente dalla pagina Promemoria (email di prova a sé stesso).
  '/api/promemoria': { POST: promemoriaPost },
  '/api/promemoria-prova': { POST: promemoriaProvaPost },
  // Bot Telegram delle idee del Direttore: il webhook lo chiama Telegram,
  // gli altri due la pagina Idee.
  '/api/telegram': { POST: telegramPost },
  '/api/telegram-stato': { GET: telegramStatoGet },
  '/api/telegram-configura': { POST: telegramConfiguraPost },
  // Modulo pubblico dei dati di fatturazione: lo chiama il cliente dal link
  // del preventivo, senza login (vedi l'intestazione del file).
  '/api/dati-fatturazione': { POST: datiFatturazionePost },
  // Modulo pubblico delle patenti CRI: lo chiamano i volontari dal link
  // della segreteria, senza login (vedi l'intestazione del file).
  '/api/patenti': { POST: patentiPost },
  // Pagina pubblica di sola lettura di un centro di costo (Analisi): la apre
  // chi ha ricevuto il link, senza login (vedi l'intestazione del file).
  '/api/centro-condiviso': { POST: centroCondivisoPost },
  // Login con nome e cognome: traduce il nome nell'email dell'account, prima
  // del login e quindi senza (vedi l'intestazione del file).
  '/api/email-accesso': { POST: emailAccessoPost },
};

// Risposta per un metodo non previsto su una route esistente. Senza, la
// richiesta proseguiva verso gli asset statici, che per /api/... rispondevano
// con la pagina "non trovato" — un errore fuorviante (sembra un endpoint
// inesistente) al posto di quello vero.
// Rete di sicurezza per un'eccezione non gestita dentro una function (una
// risposta non JSON di un servizio esterno, un bug): senza, Cloudflare
// rispondeva con la sua pagina d'errore 1101, senza le nostre intestazioni
// di sicurezza e con un testo che il portale non sa leggere. Il dettaglio
// resta nei log.
export async function eseguiProtetto(gestore, contesto, percorso) {
  try {
    return await gestore(contesto);
  } catch (e) {
    console.error(`[api] ${percorso}:`, e);
    return new Response(
      JSON.stringify({ error: 'Errore interno del server: riprova tra poco.' }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
    );
  }
}

export function metodoNonAmmesso(route) {
  return new Response(
    JSON.stringify({ error: 'Metodo non ammesso.' }),
    { status: 405, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Allow: Object.keys(route).join(', ') } },
  );
}
