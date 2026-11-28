// ============================================================
//  Sezione Procedure (js/procedure/data/store.js): i passi della to do
//  list, le spunte e l'albero delle card.
// ============================================================
import { gruppo, prova, uguale, vero } from './aiuto.mjs';
import { elencoPassi, avanzamento, figlie, percorso, alberoPiatto, discendenti } from '../js/procedure/data/store.js';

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
