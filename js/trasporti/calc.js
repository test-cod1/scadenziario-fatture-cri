// ============================================================
//  MOTORE DI CALCOLO DEL PREVENTIVO
// ------------------------------------------------------------
//  Ricalca la logica dello storico foglio Excel "conto trasferte"
//  e la estende. Produce SEMPRE due totali affiancati:
//    • SPESA REALE  = costo effettivo sostenuto (rimborso vivo)
//    • ADDEBITO     = km × tariffa + le voci attive (pasti/pernottamento/
//                     sanitari/pedaggi/materiale), quello che si chiede
//    • MARGINE      = addebito − spesa reale
// ============================================================

import { FUEL_DATA_DATE } from './data/fuel-prices.js';
import { centesimi } from '../lib/numeri.js';

// ---- Impostazioni di default (modificabili in app) ---------------------
export const DEFAULT_IMPOSTAZIONI = {
  // Parco mezzi con consumo medio (km/litro) e alimentazione.
  // Valori di consumo presi dallo storico Excel.
  mezzi: [
    { id: 'ambulanza', nome: 'Ambulanza',  alimentazione: 'diesel',  consumo: 9.4 },
    { id: 'doblo',     nome: 'Doblò',       alimentazione: 'diesel',  consumo: 12 },
    { id: 'vettura',   nome: 'Vettura',     alimentazione: 'benzina', consumo: 13 },
  ],

  // In Italia la CRI è esente da pedaggi: si applicano SOLO ai viaggi
  // all'estero. Stima €/km di riferimento per i pedaggi/vignette esteri.
  pedaggiEsteroKm: 0.10,

  pastoCosto: 25,        // € a pasto a persona (Excel: 25)
  tariffaKm: 1.20,       // € / km per l'addebito (Excel usava 1,15 e 1,20)
  medicoTariffaOraria: 50,      // €/ora indicativa per il medico (modificabile)
  infermiereTariffaOraria: 30,  // €/ora indicativa per l'infermiere (modificabile)

  fuelDataDate: FUEL_DATA_DATE,

  // Testi fissi del documento consegnato al cliente. Stanno qui e non nel
  // codice perché sono formule che cambiano con le convenzioni: si correggono
  // in Impostazioni senza rifare il sito. Il regime IVA nasce VUOTO di
  // proposito — una dichiarazione fiscale non va messa per impostazione
  // predefinita in un documento che qualcuno firma: si scrive quando si sa
  // quale sia, e finché è vuota la riga non compare.
  testi: {
    premessa: 'A seguito della Vostra richiesta indichiamo il preventivo di spesa per il servizio di trasporto sanitario in oggetto:',
    // Il carburante non compare nel documento come voce a sé (è compreso
    // nella tariffa chilometrica): l'avvertenza parla quindi di quello da cui
    // l'importo dipende davvero, i chilometri e le spese effettive.
    avvertenza: 'Il presente preventivo è indicativo: gli importi possono variare in funzione del percorso effettivamente compiuto e delle spese sostenute durante il servizio.',
    iva: '',
    chiusura: 'Restando a disposizione per ogni ulteriore chiarimento, si porgono cordiali e distinti saluti.',
  },

  firma: {
    ruolo: 'La Presidente',
    nome: 'Federica Bonelli',
  },
};

// ---- Input di default per un nuovo preventivo --------------------------
// Un nuovo preventivo parte AZZERATO, tranne le voci di listino precompilate
// (costo pasto a persona, tariffa km): così l'operatore compila solo ciò che
// serve per il viaggio specifico, senza rischiare di stampare un preventivo
// con tariffa km a 0€ per dimenticanza.
export function nuovoInput(imp = DEFAULT_IMPOSTAZIONI) {
  return {
    kmTotali: 0,
    mezzoId: imp.mezzi[0]?.id || 'ambulanza',
    alimentazione: imp.mezzi[0]?.alimentazione || 'diesel',
    prezzoCarburante: null,        // €/l, precompilato dal Paese di destinazione
    persone: 0,
    pastiPersona: 0,
    pastoCosto: imp.pastoCosto,    // UNICA voce non azzerata
    pastiOn: false,         // sezione Pasti disattivata di default (interruttore in Itinerario)
    notti: 0,
    camere: 0,
    prezzoCameraNotte: 0,          // € a camera a notte
    prezzoPersonaNotte: 0,         // € a persona a notte (opzionale)
    pernottamentoOn: false, // sezione Pernottamento disattivata di default
    sanitariOn: false,      // sezione Sanitari (medico/infermiere) disattivata di default
    medicoOre: 0,           // ore stimate dalla durata del percorso, condivise tra i ruoli (modificabili)
    medicoOn: true,         // ruolo Medico incluso di default (se la sezione è attiva)
    medicoOraria: imp.medicoTariffaOraria, // €/ora medico, modificabile
    medico: 0,              // totale medico (auto = ore x tariffa oraria, sempre modificabile)
    infermiereOn: false,    // ruolo Infermiere incluso di default
    infermiereOraria: imp.infermiereTariffaOraria, // €/ora infermiere, modificabile
    infermiere: 0,          // totale infermiere (auto = ore x tariffa oraria, sempre modificabile)
    estero: false,          // viaggio fuori Italia -> abilita i pedaggi/vignette
    pedaggi: 0,             // pedaggi/vignette esteri (0 e nascosti in Italia)
    materiale: [],                 // [{ desc, importo }]
    materialeOn: false,     // sezione Materiale di consumo disattivata di default
    tariffaKm: imp.tariffaKm,      // precompilata dal default in Impostazioni, modificabile con preset o a mano
  };
}

// ---- Compatibilità con i preventivi salvati prima degli interruttori -----
// Serve all'editor E all'elenco (stampa e Word dalla riga): prima stava solo
// nell'editor, e dal pulsante 🖨️/📄 dell'elenco un preventivo vecchio usciva
// con pasti, pernottamento, sanitari e materiale a zero, perché il documento
// ricalcola il totale e senza il flag la sezione risultava spenta.
export function normalizzaInput(rawInput, imp = DEFAULT_IMPOSTAZIONI) {
  const raw = rawInput || {};
  const input = { ...nuovoInput(imp), ...raw };
  // Se il flag non esisteva ancora, la sezione era sempre attiva -> resta attiva.
  if (raw.pastiOn === undefined) input.pastiOn = true;
  if (raw.pernottamentoOn === undefined) input.pernottamentoOn = true;
  // "Sanitari" nasce dalla vecchia sezione "Medico al seguito": il suo interruttore
  // era prima memorizzato in medicoOn. Se assente, eredita da lì (o resta attivo se
  // il preventivo è ancora più vecchio, precedente a qualunque interruttore).
  if (raw.sanitariOn === undefined) input.sanitariOn = raw.medicoOn !== undefined ? raw.medicoOn : true;
  // Il ruolo Medico era l'unico esistente prima dei due ruoli separati: resta incluso
  // di default per i preventivi vecchi. L'Infermiere è un ruolo nuovo, assente prima.
  if (raw.medicoOn === undefined) input.medicoOn = true;
  if (raw.infermiereOn === undefined) input.infermiereOn = false;
  if (raw.materialeOn === undefined) input.materialeOn = true;
  return input;
}

// Il preventivo letto dal database, pronto per l'editor o per il documento.
// Restituisce una copia: il record dell'elenco resta quello letto.
export function normalizzaPreventivo(prev, imp = DEFAULT_IMPOSTAZIONI) {
  return { ...prev, input: normalizzaInput(prev?.input, imp), tappe: prev?.tappe || [] };
}

// Durata del percorso in "Xh Ym". Si arrotondano prima i minuti totali:
// 59,6 minuti con Math.round(durata % 60) davano "0h 60m".
export function testoDurata(durataMin) {
  const tot = Math.max(0, Math.round(Number(durataMin) || 0));
  return `${Math.floor(tot / 60)}h ${tot % 60}m`;
}

// Nessuna voce del preventivo ha senso negativa (km, persone, notti, importi...):
// un valore negativo incollato o inserito a mano ridurrebbe il totale in modo
// silenzioso invece di dare un errore, quindi viene clampato a 0.
const n = (v) => { const x = Number(v); return Number.isFinite(x) ? Math.max(0, x) : 0; };

// ---- Calcolo principale -----------------------------------------------
export function calcola(input, imp = DEFAULT_IMPOSTAZIONI) {
  const mezzo = imp.mezzi.find(m => m.id === input.mezzoId) || imp.mezzi[0] || { consumo: 10, alimentazione: 'diesel' };
  const consumo = n(mezzo.consumo) || 10;
  const km = n(input.kmTotali);

  // --- Carburante ---
  const litri = consumo > 0 ? km / consumo : 0;
  const carburante = litri * n(input.prezzoCarburante);
  const isDiesel = (input.alimentazione || mezzo.alimentazione) === 'diesel';

  // --- Pasti (sezione disattivabile: conta solo se pastiOn) ---
  const pasti = input.pastiOn ? centesimi(n(input.persone) * n(input.pastiPersona) * n(input.pastoCosto)) : 0;

  // --- Pernottamento (sezione disattivabile: conta solo se pernottamentoOn) ---
  // Le due tariffe sono ALTERNATIVE (29/11/2026): prima si sommavano, e chi
  // compilava sia le camere sia il «€ a persona / notte» pagava il
  // pernottamento due volte. Se c'è una tariffa a camera (camere × prezzo > 0)
  // vale quella; altrimenti la tariffa a persona.
  const usaCamere = n(input.camere) * n(input.prezzoCameraNotte) > 0;
  const pernCamere = (input.pernottamentoOn && usaCamere) ? centesimi(n(input.notti) * n(input.camere) * n(input.prezzoCameraNotte)) : 0;
  const pernPersone = (input.pernottamentoOn && !usaCamere) ? centesimi(n(input.notti) * n(input.persone) * n(input.prezzoPersonaNotte)) : 0;
  const pernottamento = centesimi(pernCamere + pernPersone);

  // --- Sanitari (Medico + Infermiere): sezione disattivabile, ogni ruolo
  // scelto indipendentemente (uno solo, entrambi, o nessuno anche a sezione attiva) ---
  const medico = (input.sanitariOn && input.medicoOn) ? centesimi(n(input.medico)) : 0;
  const infermiere = (input.sanitariOn && input.infermiereOn) ? centesimi(n(input.infermiere)) : 0;
  const sanitari = centesimi(medico + infermiere);
  // In Italia niente pedaggi (CRI esente): contano solo se estero attivo.
  const pedaggi = input.estero ? centesimi(n(input.pedaggi)) : 0;
  // Materiale di consumo (sezione disattivabile: conta solo se materialeOn)
  const materiale = input.materialeOn ? centesimi((input.materiale || []).reduce((s, r) => s + centesimi(n(r.importo)), 0)) : 0;

  // --- SPESA REALE (costo vivo) ---
  const spesaReale = carburante + pasti + pernottamento + sanitari + pedaggi + materiale;

  // --- ADDEBITO (km × tariffa + tutte le voci attive) ---
  // Ogni voce che il documento stampa si arrotonda al centesimo PRIMA di
  // sommarla (27/09/2026): 437,5 km × 1,23 €/km fa 538,125, che stampato
  // diventa 538,13 ma nel totale entrava intero, e le righe della tabella
  // non tornavano più con il "Totale" scritto sotto. Le voci a rimborso
  // (pasti, pernottamento, sanitari, pedaggi, materiale) sono già arrotondate
  // dove nascono; il carburante resta esatto, perché non finisce nel documento.
  const addebitoKm = centesimi(km * n(input.tariffaKm));
  const passthrough = centesimi(pasti + pernottamento + sanitari + pedaggi + materiale);
  const addebito = centesimi(addebitoKm + passthrough);

  const margine = addebito - spesaReale;

  return {
    litri, carburante,
    pasti, pernottamento, pernCamere, pernPersone,
    medico, infermiere, sanitari, pedaggi, materiale,
    spesaReale,
    addebitoKm, passthrough, addebito,
    margine,
    margineperc: spesaReale > 0 ? (margine / spesaReale) * 100 : null,
    tariffaEffettiva: km > 0 ? addebito / km : null,
    consumo, isDiesel,
  };
}
