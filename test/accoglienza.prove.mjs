// ============================================================
//  Sezione Gestione Sturline (js/accoglienza/calc.js): sovrapposizioni
//  nella stessa stanza, stanze libere, il quadro del giorno, le fasi.
//  La regola delle date è quella del vincolo nel database:
//  [arrivo, partenza), partenza vuota = fino a nuovo avviso.
// ============================================================
import { gruppo, prova, uguale, vero } from './aiuto.mjs';
import { sovrapposte, conflitti, stanzeLibere, quadro, fase, notti, lunediDi, perVilla, ordina } from '../js/accoglienza/calc.js';

gruppo('Gestione Sturline');

const STANZE = [
  { id: 'A', villa: 'Villa A', nome: 'A', ordine: 1, letti: 4, ferma: false },
  { id: '1A', villa: 'Villa A', nome: '1 A', ordine: 4, letti: 3, ferma: false },
  { id: '3A', villa: 'Villa A', nome: '3 A', ordine: 6, letti: 2, ferma: false },
  { id: '2A', villa: 'Villa A', nome: '2 A', ordine: 5, letti: null, ferma: true },
  { id: '1B', villa: 'Villa B', nome: '1 B', ordine: 21, letti: null, ferma: true },
];
const p = (id, stanza_id, arrivo, partenza, extra = {}) => ({ id, stanza_id, arrivo, partenza, persone: 2, stato: 'confermata', famiglia: id, ...extra });

prova('il giorno di partenza la stanza è già libera per chi arriva', () => {
  vero(!sovrapposte(p('x', 'A', '2026-12-01', '2026-12-05'), p('y', 'A', '2026-12-05', '2026-12-08')), 'cambio nello stesso giorno');
  vero(sovrapposte(p('x', 'A', '2026-12-01', '2026-12-06'), p('y', 'A', '2026-12-05', '2026-12-08')), 'un giorno in comune');
});

prova('una partenza vuota occupa fino a nuovo avviso', () => {
  vero(sovrapposte(p('x', 'A', '2026-12-01', null), p('y', 'A', '2027-06-01', '2027-06-03')));
  vero(!sovrapposte(p('x', 'A', '2026-12-10', null), p('y', 'A', '2026-12-01', '2026-12-10')));
});

prova('i conflitti guardano solo la stessa stanza e ignorano annullate e lista d’attesa', () => {
  const elenco = [
    p('a', 'A', '2026-12-01', '2026-12-10'),
    p('b', '1A', '2026-12-01', '2026-12-10'),
    p('c', 'A', '2026-12-03', '2026-12-04', { stato: 'annullata' }),
    p('d', null, '2026-12-03', '2026-12-04'),
  ];
  uguale(conflitti(p('n', 'A', '2026-12-05', '2026-12-07'), elenco).map(x => x.id), ['a']);
  uguale(conflitti(p('a', 'A', '2026-12-01', '2026-12-12'), elenco).map(x => x.id), [], 'non è in conflitto con sé stessa');
  uguale(conflitti(p('n', null, '2026-12-05', '2026-12-07'), elenco), [], 'lista d’attesa');
});

prova('stanze libere: niente ferme, niente occupate, abbastanza letti', () => {
  const pren = [p('a', 'A', '2026-12-01', '2026-12-10')];
  const ids = (o) => stanzeLibere(STANZE, pren, o).map(s => s.id);
  uguale(ids({ arrivo: '2026-12-05', partenza: '2026-12-07' }), ['1A', '3A']);
  uguale(ids({ arrivo: '2026-12-05', partenza: '2026-12-07', persone: 3 }), ['1A']);
  uguale(ids({ arrivo: '2026-12-10', partenza: '2026-12-12', persone: 4 }), ['A'], 'libera dal giorno della partenza');
  uguale(ids({ arrivo: '2026-12-05', partenza: '2026-12-07', esclusa: 'a' }), ['A', '1A', '3A'], 'la prenotazione che si modifica non occupa');
});

prova('il quadro del giorno conta ospiti, stanze libere, arrivi e partenze', () => {
  const pren = [
    p('a', 'A', '2026-12-01', '2026-12-09', { persone: 4 }),
    p('b', '1A', '2026-12-09', null, { persone: 3 }),
    p('c', '3A', '2026-12-09', '2026-12-11', { stato: 'annullata' }),
  ];
  const q = quadro(STANZE, pren, '2026-12-09');
  uguale([q.aperte, q.ferme, q.occupate, q.libere, q.letti], [3, 2, 1, 2, 9]);
  uguale([q.famiglie, q.ospiti, q.arrivi, q.partenze], [1, 3, 1, 1]);
});

prova('le fasi di una prenotazione', () => {
  const oggi = '2026-12-09';
  uguale(fase(p('x', null, '2026-12-01', null), oggi), 'attesa');
  uguale(fase(p('x', 'A', '2026-12-10', null), oggi), 'futura');
  uguale(fase(p('x', 'A', '2026-12-09', null), oggi), 'in_corso');
  uguale(fase(p('x', 'A', '2026-12-01', '2026-12-09'), oggi), 'conclusa', 'partiti oggi');
  uguale(fase(p('x', 'A', '2026-12-01', null, { stato: 'annullata' }), oggi), 'annullata');
});

prova('notti, lunedì e ville', () => {
  uguale(notti(p('x', 'A', '2026-12-01', '2026-12-05'), '2026-12-09'), 4);
  uguale(notti(p('x', 'A', '2026-12-01', null), '2026-12-09'), 8, 'aperta: fino a oggi');
  uguale(notti(p('x', 'A', '2026-12-20', null), '2026-12-09'), 0, 'futura e aperta');
  uguale(lunediDi('2026-12-09'), '2026-12-07');
  uguale(lunediDi('2026-12-13'), '2026-12-07', 'la domenica');
  uguale(lunediDi('2026-12-07'), '2026-12-07');
  uguale(perVilla(STANZE).map(v => [v.villa, v.stanze.map(s => s.id)]), [['Villa A', ['A', '1A', '2A', '3A']], ['Villa B', ['1B']]]);
});

prova('l’elenco mette prima chi è in casa, poi chi arriva, poi l’attesa', () => {
  const oggi = '2026-12-09';
  const elenco = [
    p('concl', 'A', '2026-11-01', '2026-11-05'),
    p('attesa', null, '2026-12-01', null),
    p('arriva', '1A', '2026-12-20', null),
    p('casa', 'A', '2026-12-01', null),
    p('ann', '3A', '2026-12-20', null, { stato: 'annullata' }),
  ];
  uguale(ordina(elenco, oggi).map(x => x.id), ['casa', 'arriva', 'attesa', 'concl', 'ann']);
});
