// ============================================================
//  Sezione Scadenze (js/scadenze/calc.js): le date delle ricorrenze, lo
//  stato con il preavviso, l'ordine dell'elenco.
// ============================================================
import { gruppo, prova, uguale, vero } from './aiuto.mjs';
import { prossimaData, stato, etichetta, ordina, totali, successiva, giorniA, giornoBaseDi } from '../js/scadenze/calc.js';

gruppo('Scadenze');

prova('la scadenza successiva tiene il giorno, o l\'ultimo del mese se non c\'è', () => {
  uguale(prossimaData('2026-01-31', 'mensile'), '2026-02-28');
  uguale(prossimaData('2028-01-31', 'mensile'), '2028-02-29', 'anno bisestile');
  uguale(prossimaData('2026-11-15', 'trimestrale'), '2027-02-15', 'cambio d\'anno');
  uguale(prossimaData('2028-02-29', 'annuale'), '2029-02-28');
  uguale(prossimaData('2026-10-19', 'quinquennale'), '2031-10-19');
  uguale(prossimaData('2026-10-19', 'nessuna'), null);
});

prova('una mensile dal 31 torna al 31 dopo un mese corto (giorno base)', () => {
  uguale(prossimaData('2026-02-28', 'mensile', 31), '2026-03-31');
  uguale(prossimaData('2026-04-30', 'mensile', 31), '2026-05-31');
  uguale(prossimaData('2026-03-31', 'mensile', 31), '2026-04-30', 'aprile ha 30 giorni');
  uguale(prossimaData('2029-02-28', 'annuale', 29), '2030-02-28', 'non bisestile: resta il 28');
  uguale(prossimaData('2031-02-28', 'annuale', 29), '2032-02-29', 'bisestile: torna il 29');
  // una data spostata a mano a metà mese tiene il suo giorno
  uguale(prossimaData('2026-02-15', 'mensile', 31), '2026-03-15');
  // un giorno base più piccolo non sposta indietro
  uguale(prossimaData('2026-03-31', 'mensile', 15), '2026-04-30');
  // la catena proiettata non resta bloccata al 28
  let d = '2026-01-31';
  const viste = [];
  for (let i = 0; i < 4; i++) { d = prossimaData(d, 'mensile', 31); viste.push(d); }
  uguale(viste, ['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
});

prova('il giorno base si ricava dalla prima scadenza della catena', () => {
  const elenco = [
    { id: 'a', data_scadenza: '2026-01-31', ricorrenza: 'mensile', fatta: true },
    { id: 'b', data_scadenza: '2026-02-28', ricorrenza: 'mensile', fatta: true, precedente_id: 'a' },
    { id: 'c', data_scadenza: '2026-03-28', ricorrenza: 'mensile', fatta: false, precedente_id: 'b' },
  ];
  uguale(giornoBaseDi(elenco[2], elenco), 31);
  uguale(giornoBaseDi(elenco[1], elenco), 31);
  // catena non disponibile: il giorno della scadenza stessa
  uguale(giornoBaseDi(elenco[1], []), 28);
  uguale(giornoBaseDi({ id: 'z', data_scadenza: '2026-02-28', precedente_id: 'manca' }, elenco), 28);
  // un ciclo non blocca
  const ciclo = [{ id: 'x', data_scadenza: '2026-02-28', precedente_id: 'y' }, { id: 'y', data_scadenza: '2026-01-31', precedente_id: 'x' }];
  vero(Number.isInteger(giornoBaseDi(ciclo[0], ciclo)));
  // la successiva vera usa il giorno base se glielo si passa
  uguale(successiva(elenco[1], giornoBaseDi(elenco[1], elenco)).data_scadenza, '2026-03-31');
  uguale(successiva(elenco[1]).data_scadenza, '2026-03-28', 'senza giorno base: comportamento di prima');
});

prova('lo stato tiene conto del preavviso', () => {
  const oggi = '2026-10-19';
  uguale(stato({ data_scadenza: '2026-10-18', preavviso_giorni: 30 }, oggi), 'scaduta');
  uguale(stato({ data_scadenza: '2026-10-19', preavviso_giorni: 30 }, oggi), 'oggi');
  uguale(stato({ data_scadenza: '2026-11-10', preavviso_giorni: 30 }, oggi), 'preavviso');
  uguale(stato({ data_scadenza: '2026-11-10', preavviso_giorni: 7 }, oggi), 'futura');
  uguale(stato({ data_scadenza: '2026-10-01', fatta: true }, oggi), 'fatta');
  uguale(etichetta({ data_scadenza: '2026-10-16', preavviso_giorni: 0 }, oggi).testo, 'scaduta da 3 giorni');
});

prova('giorni a una data senza farsi ingannare dall\'ora legale', () => {
  uguale(giorniA('2026-10-26', '2026-10-24'), 2, 'a cavallo del cambio d\'ora di ottobre');
});

prova('elenco: aperte per data, poi le fatte', () => {
  const r = ordina([
    { titolo: 'B', data_scadenza: '2026-12-01' },
    { titolo: 'F', data_scadenza: '2026-01-01', fatta: true, fatta_il: '2026-01-02' },
    { titolo: 'A', data_scadenza: '2026-09-01' },
  ]);
  uguale(r.map(s => s.titolo), ['A', 'B', 'F']);
});

prova('i numeri in testa alla pagina', () => {
  const t = totali([
    { data_scadenza: '2026-10-01', preavviso_giorni: 30 },
    { data_scadenza: '2026-10-25', preavviso_giorni: 30 },
    { data_scadenza: '2027-05-01', preavviso_giorni: 30 },
    { data_scadenza: '2026-10-01', fatta: true },
  ], '2026-10-19');
  uguale(t, { aperte: 3, scadute: 1, preavviso: 1, mese: 1, fatte: 1 });
});

prova('segnata fatta una ricorrente, la successiva è da fare e ricorda da dove viene', () => {
  const s = successiva({ id: 'x', titolo: 'Bollo', data_scadenza: '2026-10-31', ricorrenza: 'annuale', fatta: true, fatta_il: 'ieri', created_by: 'u' });
  uguale([s.data_scadenza, s.fatta, s.fatta_il, s.precedente_id, s.id, s.created_by], ['2027-10-31', false, null, 'x', undefined, undefined]);
  uguale(successiva({ data_scadenza: '2026-10-31', ricorrenza: 'nessuna' }), null);
});
