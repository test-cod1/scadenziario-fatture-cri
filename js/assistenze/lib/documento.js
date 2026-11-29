// ============================================================
//  IL PREVENTIVO COME MODELLO DI BLOCCHI
//  Un preventivo esce in due formati (PDF di stampa e Word sulla carta
//  intestata) che non hanno nulla in comune tecnicamente. Per non scrivere
//  due volte il documento — e non ritrovarsi con un PDF e un Word diversi —
//  il contenuto si costruisce una volta sola qui, come elenco di blocchi
//  neutri; poi stampa.js li rende in HTML e docx.js in OOXML.
//
//  Tipi di blocco: 'p' (paragrafo), 'titolo', 'tabella', 'firma', 'spazio'.
// ============================================================
import { calcola, inLettere } from '../calc.js';
import { fraseLinkFatturazione } from '../../lib/datiFatturazione.mjs';

const euro = (n) => Number(n || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const num = (n, d = 0) => Number(n || 0).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
// Una percentuale si scrive con i decimali che ha, fino a due: con uno solo
// il 12,25% concordato diventava «12,3%» nel documento.
const numPerc = (n) => Number(n || 0).toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 2 });


export function fmtData(iso) {
  if (!iso) return '';
  const d = new Date(String(iso).length === 10 ? iso + 'T00:00:00' : iso);
  return isNaN(d) ? String(iso) : d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Ore in forma leggibile: 9,5 → "9h 30'". Nei preventivi la mezz'ora scritta
// come "9,5 ore" si legge male e si presta a fraintendimenti.
export function fmtOre(ore) {
  const tot = Math.round((Number(ore) || 0) * 60);
  const h = Math.floor(tot / 60), m = tot % 60;
  return m ? `${h}h ${String(m).padStart(2, '0')}'` : `${h}h`;
}

export function costruisciBlocchi(prev, imp) {
  const r = calcola(prev);
  const testi = imp?.testi || {};
  const firma = imp?.firma || {};
  const blocchi = [];

  // ---- destinatario ----
  // Stesse formule della formazione e dei trasporti ("Spett.le" e "Alla
  // c.a."): i tre preventivi del Comitato si presentano allo stesso modo.
  blocchi.push({ t: 'p', testo: 'Spett.le' });
  const dest = [prev.cliente, prev.cliente_indirizzo, prev.cliente_cf ? `C.F./P.I. ${prev.cliente_cf}` : '']
    .filter(Boolean);
  for (const [i, riga] of dest.entries()) {
    blocchi.push({ t: 'p', testo: riga, grassetto: i === 0 });
  }
  if (prev.referente) blocchi.push({ t: 'p', testo: `Alla c.a. ${prev.referente}` });
  const rif = [
    prev.referente_email ? `Email: ${prev.referente_email}` : '',
    prev.referente_telefono ? `Telefono: ${prev.referente_telefono}` : '',
  ].filter(Boolean);
  for (const riga of rif) blocchi.push({ t: 'p', testo: riga, piccolo: true });

  // ---- data ----
  blocchi.push({ t: 'spazio' });
  blocchi.push({ t: 'p', testo: `Genova, ${fmtData(prev.data_documento)}`, allineamento: 'destra' });

  // ---- oggetto ----
  // Il trattino e il luogo si aggiungono solo se c'è qualcosa da dire: con
  // l'oggetto vuoto usciva «…assistenza sanitaria — .» (o «— , presso X.»).
  const oggetto = String(prev.oggetto || '').trim();
  const luogo = prev.luogo ? `, presso ${prev.luogo}` : '';
  blocchi.push({
    t: 'p',
    testo: `Oggetto: preventivo di spesa per servizio di assistenza sanitaria${oggetto ? ` — ${oggetto}` : ''}${luogo}.`,
    grassetto: true,
  });
  blocchi.push({ t: 'spazio' });

  // ---- premessa e riepilogo economico ----
  if (testi.premessa) blocchi.push({ t: 'p', testo: testi.premessa });

  blocchi.push({
    t: 'tabella',
    intestazioni: ['Voce', 'Quantità', 'Prezzo', 'Importo'],
    allineamenti: ['sx', 'dx', 'dx', 'dx'],
    larghezze: [46, 20, 17, 17],
    righe: r.riepilogo.map(v => [
      v.nome,
      v.tipo === 'fissa' ? `n. ${num(v.quantita)}` : `${fmtOre(v.ore)} complessive`,
      v.tipo === 'fissa' ? `${euro(v.prezzo)} cad.` : `${euro(v.prezzo)}/ora`,
      euro(v.importo),
    ]),
    // Con uno sconto il piede si allunga: il totale pieno, una riga per ogni
    // sconto applicato (percentuale e/o importo fisso) e quanto resta da
    // pagare. Senza sconti resta una riga sola.
    piede: r.sconto > 0
      ? [
          { celle: ['Totale', '', '', euro(r.totaleLordo)] },
          ...r.sconti.map(s => ({
            celle: [etichettaSconto(s), '', '', '− ' + euro(s.importo)],
          })),
          { celle: ['Totale da corrispondere', '', '', euro(r.totale)], forte: true },
        ]
      : [{ celle: ['Totale', '', '', euro(r.totale)], forte: true }],
  });
  blocchi.push({ t: 'p', testo: `Importo complessivo: ${euro(r.totale)} (euro ${inLettere(r.totale)}).`, grassetto: true });
  if (testi.iva) blocchi.push({ t: 'p', testo: testi.iva });

  // ---- calendario ----
  if (r.righe.length) {
    blocchi.push({ t: 'titolo', testo: 'Calendario dell\'assistenza' });
    const vociUsate = r.riepilogo;
    // Larghezze esplicite: le colonne fisse prendono lo stretto necessario e
    // quello che resta si divide fra le voci, così il calendario sta nella
    // pagina anche con tutto il tariffario attivo. Con molte voci il corpo si
    // rimpicciolisce, altrimenti date e orari finirebbero spezzati a metà.
    const quotaVoci = Math.max(6, Math.round(46 / Math.max(vociUsate.length, 1)));
    const grezze = [15, 8, 8, 9, ...vociUsate.map(() => quotaVoci), Math.max(10, 60 - quotaVoci * vociUsate.length)];
    // I minimi (6 a voce, 10 per le note) con nove voci o più portano la
    // somma oltre 100 — 104 con nove, 110 con dieci — e la tabella usciva dal
    // margine destro della pagina (27/09/2026). Si riportano le proporzioni
    // a 100: le colonne restano nel rapporto voluto, solo un po' più strette.
    const sommaGrezze = grezze.reduce((s, w) => s + w, 0);
    const larghezze = sommaGrezze > 100
      ? grezze.map(w => Math.round(w * 10000 / sommaGrezze) / 100)
      : grezze;
    blocchi.push({
      t: 'tabella',
      intestazioni: ['Data', 'Dalle', 'Alle', 'Durata', ...vociUsate.map(v => v.nome), 'Note'],
      allineamenti: ['sx', 'centro', 'centro', 'dx', ...vociUsate.map(() => 'centro'), 'sx'],
      larghezze,
      compatta: vociUsate.length >= 3,
      righe: r.righe.map(riga => [
        fmtData(riga.data),
        riga.dalle || '',
        riga.alle || '',
        fmtOre(riga.ore),
        ...vociUsate.map(v => {
          const q = Number(riga.qta?.[v.id]) || 0;
          return q ? num(q) : '—';
        }),
        riga.note || '',
      ]),
    });
  }

  // ---- clausole e chiusura ----
  for (const chiave of ['banca', 'mezzi', 'privacy']) {
    if (testi[chiave]) {
      blocchi.push({ t: 'spazio' });
      // I testi lunghi possono contenere elenchi puntati scritti a capo: ogni
      // riga diventa un paragrafo, così l'impaginazione è la stessa nei due
      // formati.
      for (const riga of String(testi[chiave]).split('\n')) {
        if (riga.trim()) blocchi.push({ t: 'p', testo: riga.trim(), piccolo: chiave === 'privacy' });
      }
    }
  }
  if (prev.note) {
    blocchi.push({ t: 'spazio' });
    for (const riga of String(prev.note).split('\n')) if (riga.trim()) blocchi.push({ t: 'p', testo: riga.trim() });
  }
  // Il link al modulo dei dati di fatturazione, se l'editor (o l'elenco)
  // ne ha uno valido per questo preventivo: vedi js/lib/linkFatturazione.js.
  if (prev._linkFatturazione) {
    blocchi.push({ t: 'spazio' });
    blocchi.push({ t: 'p', testo: fraseLinkFatturazione(prev._linkFatturazione) });
  }
  if (testi.chiusura) {
    blocchi.push({ t: 'spazio' });
    blocchi.push({ t: 'p', testo: testi.chiusura });
  }

  // ---- firma ----
  // Ruolo e nome come campi distinti e non come array di righe: con il
  // .filter(Boolean) di prima un ruolo vuoto faceva scalare il nome al suo
  // posto, e il nome finiva senza grassetto sulla riga sbagliata.
  blocchi.push({ t: 'firma', ruolo: firma.ruolo || '', nome: firma.nome || '' });

  return { blocchi, calcolo: r };
}

// Come si legge uno sconto nel documento: la percentuale va scritta,
// altrimenti il cliente vede un importo sottratto senza sapere su cosa.
export function etichettaSconto(s) {
  if (s.tipo !== 'percentuale') return 'Sconto';
  return `Sconto ${numPerc(s.percentuale)}%`;
}

// Nome del file (PDF o Word) proposto al salvataggio.
export function nomeFile(prev, estensione) {
  const pezzi = ['Preventivo assistenza', prev.cliente, prev.data_documento].filter(Boolean);
  return pezzi.join(' - ').replace(/[\\/:*?"<>|]/g, '-') + '.' + estensione;
}
