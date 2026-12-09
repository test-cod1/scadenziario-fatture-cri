// ============================================================
//  GESTIONE STURLINE — i conti, senza DOM e senza database.
//  Le date sono stringhe ISO (AAAA-MM-GG): si confrontano come testo.
//  Una prenotazione occupa la stanza da `arrivo` (compreso) a `partenza`
//  (esclusa: il giorno della partenza la stanza è già libera per chi
//  arriva). Partenza vuota = fino a nuovo avviso. È la stessa regola del
//  vincolo nel database (patch-2026-12-09-gestione-sturline.sql).
// ============================================================

export const STATI = [
  { id: 'confermata', label: 'Confermata' },
  { id: 'da_confermare', label: 'Da confermare' },
  { id: 'annullata', label: 'Annullata' },
];

export function sommaGiorni(iso, giorni) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + giorni)).toISOString().slice(0, 10);
}

export function giorniFra(da, a) {
  return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(da + 'T00:00:00Z')) / 86400000);
}

// Lunedì della settimana di una data: il tabellone parte da lì.
export function lunediDi(iso) {
  const g = new Date(iso + 'T00:00:00Z').getUTCDay();       // 0 = domenica
  return sommaGiorni(iso, -((g + 6) % 7));
}

// Occupa una stanza? Annullate e lista d'attesa no.
export function occupa(p) {
  return !!p && !!p.stanza_id && p.stato !== 'annullata';
}

// La prenotazione copre il giorno `g`?
export function copre(p, g) {
  return p.arrivo <= g && (!p.partenza || p.partenza > g);
}

// Due intervalli [arrivo, partenza) si toccano?
export function sovrapposte(a, b) {
  const fineA = a.partenza || '9999-12-31';
  const fineB = b.partenza || '9999-12-31';
  return a.arrivo < fineB && b.arrivo < fineA;
}

// Le prenotazioni che occupano la stessa stanza negli stessi giorni.
export function conflitti(p, elenco) {
  if (!occupa(p) || !p.arrivo) return [];
  return elenco.filter(x => x.id !== p.id && occupa(x) && x.stanza_id === p.stanza_id && sovrapposte(p, x));
}

// A che punto è, oggi: annullata, in attesa (senza stanza), futura,
// in corso, conclusa.
export function fase(p, oggi) {
  if (p.stato === 'annullata') return 'annullata';
  if (!p.stanza_id) return 'attesa';
  if (p.arrivo > oggi) return 'futura';
  if (p.partenza && p.partenza <= oggi) return 'conclusa';
  return 'in_corso';
}

export const FASI = {
  attesa: { label: 'Lista d’attesa', classe: 'warn' },
  futura: { label: 'In arrivo', classe: 'info' },
  in_corso: { label: 'Ospiti ora', classe: 'ok' },
  conclusa: { label: 'Conclusa', classe: '' },
  annullata: { label: 'Annullata', classe: '' },
};

// Notti passate o previste: fino alla partenza, oppure fino a oggi se la
// partenza non è ancora decisa.
export function notti(p, oggi) {
  const fine = p.partenza || (oggi > p.arrivo ? oggi : p.arrivo);
  return Math.max(0, giorniFra(p.arrivo, fine));
}

// Stanze libere per un periodo: non ferme, senza prenotazioni sovrapposte
// e — se si sa quante persone sono — con abbastanza letti. `esclusa` è la
// prenotazione che si sta modificando (non è in conflitto con sé stessa).
export function stanzeLibere(stanze, prenotazioni, { arrivo, partenza, persone, esclusa } = {}) {
  if (!arrivo) return [];
  const periodo = { arrivo, partenza: partenza || null };
  return stanze.filter(s => !s.ferma
    && (!persone || s.letti == null || s.letti >= persone)
    && !prenotazioni.some(p => p.id !== esclusa && occupa(p) && p.stanza_id === s.id && sovrapposte(periodo, p)));
}

// Il quadro di un giorno: stanze aperte, occupate, libere, letti e ospiti.
export function quadro(stanze, prenotazioni, g) {
  const aperte = stanze.filter(s => !s.ferma);
  const presenti = prenotazioni.filter(p => occupa(p) && copre(p, g));
  const occupate = new Set(presenti.map(p => p.stanza_id));
  return {
    aperte: aperte.length,
    ferme: stanze.length - aperte.length,
    occupate: aperte.filter(s => occupate.has(s.id)).length,
    libere: aperte.filter(s => !occupate.has(s.id)).length,
    letti: aperte.reduce((t, s) => t + (s.letti || 0), 0),
    famiglie: presenti.length,
    ospiti: presenti.reduce((t, p) => t + (p.persone || 0), 0),
    arrivi: prenotazioni.filter(p => occupa(p) && p.arrivo === g).length,
    partenze: prenotazioni.filter(p => occupa(p) && p.partenza === g).length,
  };
}

// Raggruppa le stanze per villa, nell'ordine delle stanze.
export function perVilla(stanze) {
  const ville = new Map();
  for (const s of [...stanze].sort((a, b) => a.ordine - b.ordine || a.id.localeCompare(b.id))) {
    if (!ville.has(s.villa)) ville.set(s.villa, []);
    ville.get(s.villa).push(s);
  }
  return [...ville].map(([villa, elenco]) => ({ villa, stanze: elenco }));
}

// Ordine dell'elenco: prima chi è in casa, poi chi arriva, la lista
// d'attesa, e in fondo concluse e annullate (le più recenti prima).
const PESO = { in_corso: 0, futura: 1, attesa: 2, conclusa: 3, annullata: 4 };
export function ordina(elenco, oggi) {
  return [...elenco].sort((a, b) => {
    const fa = fase(a, oggi), fb = fase(b, oggi);
    if (fa !== fb) return PESO[fa] - PESO[fb];
    if (fa === 'conclusa' || fa === 'annullata') return b.arrivo.localeCompare(a.arrivo);
    return a.arrivo.localeCompare(b.arrivo) || String(a.famiglia).localeCompare(String(b.famiglia), 'it');
  });
}
