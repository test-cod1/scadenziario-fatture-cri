// ============================================================
//  Sezione Procedure (js/procedure/data/store.js): i passi della to do
//  list, le spunte e l'albero delle card.
// ============================================================
import { gruppo, prova, uguale, vero } from './aiuto.mjs';
import { elencoPassi, avanzamento, conSpunta, segnaPasso, figlie, percorso, alberoPiatto, discendenti } from '../js/procedure/data/store.js';
import { conLink } from '../js/procedure/views/procedura.js';

gruppo('Procedure');

prova('i passi incollati già numerati perdono la numerazione vecchia', () => {
  uguale(elencoPassi('1. Uno\n2) Due\n\n- Tre\n• Quattro\nCinque'), ['Uno', 'Due', 'Tre', 'Quattro', 'Cinque']);
});

prova('avanzamento: conta le spunte dei passi che esistono ancora', () => {
  const p = { passi: 'Controllo olio\nGomme\nDotazioni', passi_fatti: [
    { passo: 'Gomme', il: '2026-11-28T10:00:00Z', da: 'Mario' },
    { passo: 'Passo cancellato', il: '2026-11-28T10:00:00Z', da: 'Mario' },
  ] };
  const a = avanzamento(p);
  uguale([a.fatti, a.totale, a.completa], [1, 3, false]);
  uguale(a.voci[1].fatto.da, 'Mario');
  vero(avanzamento({ ...p, passi: 'Gomme' }).completa, 'con l’unico passo spuntato è completa');
  vero(!avanzamento({ passi: '' }).completa, 'senza passi non è «completa»');
});

const CARD = [
  { id: 'm', nome: 'Mezzi', genitore_id: null, ordine: 1 },
  { id: 'a', nome: 'Amministrazione', genitore_id: null, ordine: 2 },
  { id: 'p', nome: 'Messa in pista', genitore_id: 'm', ordine: 1 },
  { id: 'x', nome: 'Controlli', genitore_id: 'p', ordine: 1 },
];

prova('card: figlie in ordine, percorso e albero', () => {
  uguale(figlie(CARD, null).map(c => c.nome), ['Mezzi', 'Amministrazione']);
  uguale(percorso(CARD, 'x').map(c => c.nome), ['Mezzi', 'Messa in pista', 'Controlli']);
  uguale(alberoPiatto(CARD).map(c => `${c.livello}:${c.nome}`), ['0:Mezzi', '1:Messa in pista', '2:Controlli', '0:Amministrazione']);
  uguale([...discendenti(CARD, 'm')].sort(), ['m', 'p', 'x']);
});

prova('due passaggi con lo stesso testo si spuntano uno per volta', () => {
  const p = { passi: 'Chiamare il fornitore\nFirmare\nChiamare il fornitore', passi_fatti: [] };
  p.passi_fatti = conSpunta(p, 2, 'Chiamare il fornitore', true, { il: '2026-11-29T10:00:00Z', da: 'Anna' });
  const a = avanzamento(p);
  uguale(a.voci.map(v => !!v.fatto), [false, false, true]);
  uguale(a.voci[2].fatto.da, 'Anna');
  p.passi_fatti = conSpunta(p, 0, 'Chiamare il fornitore', true, { il: '2026-11-29T11:00:00Z', da: 'Bruno' });
  uguale(avanzamento(p).voci.map(v => v.fatto?.da || null), ['Bruno', null, 'Anna']);
  p.passi_fatti = conSpunta(p, 2, 'Chiamare il fornitore', false);
  uguale(avanzamento(p).voci.map(v => !!v.fatto), [true, false, false], 'togliere la spunta al terzo lascia il primo');
});

prova('le spunte salvate col solo testo valgono ancora, per il primo passo con quel testo', () => {
  const p = { passi: 'Gomme\nOlio\nGomme', passi_fatti: [{ passo: 'Gomme', il: '2026-11-28T10:00:00Z', da: 'Mario' }] };
  uguale(avanzamento(p).voci.map(v => !!v.fatto), [true, false, false]);
  // Togliendo la spunta al primo sparisce la spunta vecchia.
  uguale(conSpunta(p, 0, 'Gomme', false), []);
  // Spuntando il secondo «Gomme» la vecchia resta al primo.
  const dopo = conSpunta(p, 2, 'Gomme', true, { il: '2026-11-29T10:00:00Z', da: 'Anna' });
  uguale(avanzamento({ ...p, passi_fatti: dopo }).voci.map(v => !!v.fatto), [true, false, true]);
});

prova('spunta su un passo il cui testo è cambiato nel frattempo: ci si ferma', () => {
  let errore = '';
  try { conSpunta({ passi: 'Uno\nDue', passi_fatti: [] }, 1, 'Tre', true, { il: 'x' }); } catch (e) { errore = e.message; }
  vero(/cambiato/.test(errore), 'doveva fermarsi');
});

// Un Supabase finto, quanto basta a segnaPasso: una riga sola, e un
// collega che può intervenire fra la lettura e la scrittura.
function sbFinto(riga, { primaDellaScrittura = null, solaLettura = false } = {}) {
  const db = { riga, scritture: 0 };
  return { db, from() {
    const st = { op: 'select', filtri: [], valori: null };
    const b = {
      select() { return b; },
      update(v) { st.op = 'update'; st.valori = v; return b; },
      eq(c, v) { st.filtri.push([c, v]); return b; },
      async maybeSingle() {
        if (st.op === 'update' && primaDellaScrittura) { const f = primaDellaScrittura; primaDellaScrittura = null; f(db); }
        const ok = st.filtri.every(([c, v]) => c === 'passi_fatti' ? JSON.stringify(db.riga.passi_fatti) === v : db.riga[c] === v);
        if (!ok || (st.op === 'update' && solaLettura)) return { data: null, error: null };
        if (st.op === 'update') { db.riga = { ...db.riga, ...st.valori }; db.scritture++; }
        return { data: JSON.parse(JSON.stringify(db.riga)), error: null };
      },
    };
    return b;
  } };
}

prova('due spunte nello stesso istante: nessuna si perde', async () => {
  const sb = sbFinto({ id: 'p1', passi: 'A\nB\nC', passi_fatti: [] }, {
    // Il collega spunta B dopo che abbiamo letto, prima che scriviamo.
    primaDellaScrittura: (db) => { db.riga = { ...db.riga, passi_fatti: [{ passo: 'B', n: 1, il: 't0', da: 'Bruno' }] }; },
  });
  const r = await segnaPasso(sb, 'p1', 0, 'A', true, 'Anna');
  uguale(avanzamento(r).voci.map(v => v.fatto?.da || null), ['Anna', 'Bruno', null]);
  uguale(sb.db.scritture, 1);
});

prova('spunta rifiutata dai permessi: errore chiaro, nessun giro infinito', async () => {
  const sb = sbFinto({ id: 'p1', passi: 'A', passi_fatti: [] }, { solaLettura: true });
  let errore = '';
  try { await segnaPasso(sb, 'p1', 0, 'A', true, 'Anna'); } catch (e) { errore = e.message; }
  vero(/non consentita/.test(errore), 'manca l’errore: ' + errore);
});

prova('i link nei testi: l’apostrofo dopo l’indirizzo resta fuori, il resto è protetto', () => {
  const h = conLink("Vedi https://x.it/a' e <b>https://y.it/b?c=1&d=2</b>.");
  vero(h.includes('href="https://x.it/a"'), 'l’indirizzo non deve inglobare l’apostrofo: ' + h);
  vero(h.includes('</a>&#39; e &lt;b&gt;'), 'apostrofo e tag vanno protetti fuori dal link: ' + h);
  vero(h.includes('href="https://y.it/b?c=1&amp;d=2"'), 'la & dentro l’indirizzo va protetta: ' + h);
  vero(!h.includes('<b>'), 'nessun tag dal testo');
  uguale(conLink('niente link & basta'), 'niente link &amp; basta');
});

