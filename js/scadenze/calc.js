// ============================================================
//  CALCOLI DELLA SEZIONE SCADENZE
//  Una scadenza ha una data e un preavviso: da quel numero di giorni prima
//  comincia a "chiamare". Lo stato a parole («scaduta da 3 giorni», «fra
//  12 giorni») e l'ordine dell'elenco nascono da qui, come la data della
//  scadenza successiva quando una ricorrente viene segnata fatta.
// ============================================================

export const RICORRENZE = [
  { id: 'nessuna', label: 'Non si ripete', mesi: 0 },
  { id: 'mensile', label: 'Ogni mese', mesi: 1 },
  { id: 'bimestrale', label: 'Ogni 2 mesi', mesi: 2 },
  { id: 'trimestrale', label: 'Ogni 3 mesi', mesi: 3 },
  { id: 'semestrale', label: 'Ogni 6 mesi', mesi: 6 },
  { id: 'annuale', label: 'Ogni anno', mesi: 12 },
  { id: 'biennale', label: 'Ogni 2 anni', mesi: 24 },
  { id: 'triennale', label: 'Ogni 3 anni', mesi: 36 },
  { id: 'quinquennale', label: 'Ogni 5 anni', mesi: 60 },
];
export function ricorrenzaDi(id) { return RICORRENZE.find(r => r.id === id) || RICORRENZE[0]; }

// Le categorie che si propongono quando non ce ne sono ancora di proprie:
// la categoria resta un testo libero, queste sono solo suggerimenti.
export const CATEGORIE_SUGGERITE = [
  'Assicurazioni', 'Bollo auto', 'Revisione mezzi', 'Manutenzione mezzi', 'Contratti',
  'Abbonamenti e licenze', 'Certificazioni', 'Sicurezza sul lavoro', 'Formazione obbligatoria',
  'Adempimenti fiscali', 'Utenze', 'Affitti', 'Privacy', 'Altro',
];

export function oggiISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Giorni da `da` a `iso`: negativo se la data è passata. Mezzogiorno UTC,
// così il cambio dell'ora legale non sposta il risultato.
export function giorniA(iso, da = oggiISO()) {
  if (!iso) return null;
  const t = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12);
  const g = Math.round((t(iso) - t(da)) / 86400000);
  return Number.isFinite(g) ? g : null;
}

// La data della scadenza successiva. I mesi si sommano tenendo il giorno,
// e se quel giorno nel mese d'arrivo non c'è si prende l'ultimo: un
// contratto che scade il 31 gennaio, mensile, scade poi il 28 (o 29)
// febbraio, e non il 3 marzo. Dal 28 febbraio annuale si arriva al 28.
//
// giornoBase (facoltativo, 29/11/2026): il giorno da cui la ricorrenza è
// partita. Senza, dal 31/01 si andava al 28/02 e poi si restava al 28 per
// sempre, perché il 28 diventava il nuovo giorno. Il giorno base vale solo
// quando la data di partenza è l'ultimo del mese ed è più piccolo del base,
// cioè quando quel giorno è stato davvero «tagliato» da un mese corto: una
// data spostata a mano a metà mese tiene il suo giorno.
export function prossimaData(iso, ricorrenza, giornoBase = null) {
  const mesi = ricorrenzaDi(ricorrenza).mesi;
  if (!mesi || !iso) return null;
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1, d = +iso.slice(8, 10);
  const base = Number(giornoBase);
  const ultimoDiPartenza = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const giorno = (Number.isInteger(base) && base > d && base <= 31 && d === ultimoDiPartenza) ? base : d;
  const totale = m + mesi;
  const anno = y + Math.floor(totale / 12);
  const mese = totale % 12;
  const ultimo = new Date(Date.UTC(anno, mese + 1, 0)).getUTCDate();
  return `${anno}-${String(mese + 1).padStart(2, '0')}-${String(Math.min(giorno, ultimo)).padStart(2, '0')}`;
}

// Il giorno base di una ricorrente, senza colonne nuove: è il giorno della
// prima scadenza della catena, risalendo i precedente_id fra le righe che si
// hanno già in memoria (l'elenco della sezione, che le contiene tutte, fatte
// comprese). Se la catena non è disponibile resta il giorno della scadenza
// stessa. Il limite ai passi protegge da catene corrotte (un ciclo).
export function giornoBaseDi(s, elenco = []) {
  if (!s?.data_scadenza) return null;
  const perId = new Map((elenco || []).map(r => [r.id, r]));
  let cur = s;
  for (let passi = 0; passi < 1000 && cur.precedente_id && perId.has(cur.precedente_id); passi++) {
    cur = perId.get(cur.precedente_id);
  }
  const g = +String(cur.data_scadenza || s.data_scadenza).slice(8, 10);
  return Number.isInteger(g) && g >= 1 ? g : null;
}

// Lo stato di una scadenza, per colore e filtri:
//   fatta · scaduta · oggi · preavviso (dentro i giorni di preavviso) · futura
export function stato(s, da = oggiISO()) {
  if (s.fatta) return 'fatta';
  const g = giorniA(s.data_scadenza, da);
  if (g === null) return 'futura';
  if (g < 0) return 'scaduta';
  if (g === 0) return 'oggi';
  if (g <= (Number(s.preavviso_giorni) || 0)) return 'preavviso';
  return 'futura';
}

// L'etichetta a parole, con la classe del chip (le stesse del Direttore).
export function etichetta(s, da = oggiISO()) {
  const g = giorniA(s.data_scadenza, da);
  const st = stato(s, da);
  if (st === 'fatta') return { testo: 'fatta', classe: 'ok' };
  if (g === null) return { testo: 'senza data', classe: 'sca-nessuna' };
  if (g < -1) return { testo: `scaduta da ${-g} giorni`, classe: 'sca-scaduto' };
  if (g === -1) return { testo: 'scaduta ieri', classe: 'sca-scaduto' };
  if (g === 0) return { testo: 'scade oggi', classe: 'sca-oggi' };
  const testo = g === 1 ? 'scade domani'
    : g <= 60 ? `fra ${g} giorni`
    : Math.round(g / 30) < 24 ? `fra ${Math.round(g / 30)} mesi`
    : `fra ${Math.round(g / 365)} anni`;
  return { testo, classe: st === 'preavviso' ? 'sca-vicino' : 'sca-lontano' };
}

// Elenco: prima le aperte per data (le scadute in cima, perché la data è
// più vecchia), poi le fatte, le più recenti per prime.
export function ordina(elenco) {
  return [...(elenco || [])].sort((a, b) => {
    if (!!a.fatta !== !!b.fatta) return a.fatta ? 1 : -1;
    if (a.fatta) return String(b.fatta_il || '').localeCompare(String(a.fatta_il || ''));
    const d = String(a.data_scadenza || '').localeCompare(String(b.data_scadenza || ''));
    return d || String(a.titolo || '').localeCompare(String(b.titolo || ''), 'it');
  });
}

export function totali(elenco, da = oggiISO()) {
  const t = { aperte: 0, scadute: 0, preavviso: 0, mese: 0, fatte: 0 };
  for (const s of elenco || []) {
    const st = stato(s, da);
    if (st === 'fatta') { t.fatte++; continue; }
    t.aperte++;
    if (st === 'scaduta') t.scadute++;
    if (st === 'oggi' || st === 'preavviso') t.preavviso++;
    const g = giorniA(s.data_scadenza, da);
    if (g !== null && g >= 0 && g <= 30) t.mese++;
  }
  return t;
}

// La scadenza che nasce quando si segna fatta una ricorrente: stessi dati,
// data spostata in avanti, di nuovo da fare.
// giornoBase: vedi prossimaData (chi chiama può ricavarlo con giornoBaseDi).
export function successiva(s, giornoBase = null) {
  const data = prossimaData(s.data_scadenza, s.ricorrenza, giornoBase);
  if (!data) return null;
  const { id, created_at, updated_at, created_by, fatta, fatta_il, ...resto } = s;
  return { ...resto, data_scadenza: data, fatta: false, fatta_il: null, precedente_id: id };
}

// Il giorno in cui è stato segnato un timestamp, nel fuso di chi guarda
// (o in quello indicato). fatta_il/fatto_il arrivano dal database in UTC:
// tagliarne i primi dieci caratteri dava il giorno di Greenwich, e una cosa
// segnata fatta alle 00:30 di notte in Italia risultava «fatta il» giorno
// prima. Una data già senza ora resta com'è.
export function giornoLocale(istante, fuso) {
  if (!istante) return '';
  const testo = String(istante);
  if (/^\d{4}-\d{2}-\d{2}$/.test(testo)) return testo;
  const d = new Date(testo);
  if (Number.isNaN(d.getTime())) return testo.slice(0, 10);
  const parti = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const v = (tipo) => parti.find(p => p.type === tipo).value;
  return `${v('year')}-${v('month')}-${v('day')}`;
}
