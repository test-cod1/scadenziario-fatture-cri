// Il registro degli straordinari: ore, segni e saldo del mese. Qui non ci
// sono euro, ma le ore che le persone hanno davvero lavorato.
import { gruppo, prova, uguale, circa, RADICE } from './aiuto.mjs';
import { pathToFileURL } from 'node:url';

const s = await import(pathToFileURL(RADICE + '/js/straordinari/calc.js').href);

gruppo('Straordinari — ore e saldo');

prova('la durata di un turno, mezzanotte compresa', () => {
  uguale(s.durataOre('09:00', '13:30'), 4.5);
  uguale(s.durataOre('22:00', '02:00'), 4, 'un rientro notturno non dura meno di zero');
  uguale(s.durataOre('', '13:00'), null, 'un orario incompleto non vale zero ore: non si sa quante siano');
  uguale(s.durataOre('09:00', '09:00'), 0, 'inizio e fine uguali: zero ore come nelle assistenze, non 24');
});

prova('le ore si scrivono come vengono e si capiscono lo stesso', () => {
  uguale(s.parseOre('2,5'), 2.5);
  uguale(s.parseOre('2.5'), 2.5);
  uguale(s.parseOre('2'), 2);
  uguale(s.parseOre('7:30'), 7.5);
  uguale(s.parseOre('7:59'), 7 + 59 / 60);
  uguale(s.parseOre('7:75'), null, 'minuti oltre 59: non è un orario, non 8,25 h');
  uguale(s.parseOre('7:60'), null);
});

prova('un elenco di causali vuoto resta vuoto; senza chiave arrivano quelle di partenza', () => {
  uguale(s.mergeImpostazioni({ causali: [] }).causali, [], 'la pagina promette «il campo resterà libero»');
  uguale(s.mergeImpostazioni({ causali: ['  ', ''] }).causali, [], 'righe vuote scartate, elenco vuoto rispettato');
  uguale(s.mergeImpostazioni({ causali: [' Formazione '] }).causali, ['Formazione']);
  uguale(s.mergeImpostazioni({}).causali, s.IMPOSTAZIONI_DEFAULT.causali, 'mai salvate: elenco di partenza');
  uguale(s.mergeImpostazioni(null).causali, s.IMPOSTAZIONI_DEFAULT.causali);
  const d = s.mergeImpostazioni(null);
  d.causali.push('x');
  uguale(s.IMPOSTAZIONI_DEFAULT.causali.includes('x'), false, 'copia, non il riferimento all\'elenco di partenza');
});

prova('i recuperi contano col segno meno, gli straordinari col più', () => {
  uguale(s.oreConSegno({ tipo: 'straordinario', ore: 3 }), 3);
  uguale(s.oreConSegno({ tipo: 'recupero', ore: 3 }), -3);
});

prova('il saldo del mese è straordinari meno recuperi', () => {
  const t = s.totali([
    { tipo: 'straordinario', ore: 4 },
    { tipo: 'straordinario', ore: 2.5 },
    { tipo: 'recupero', ore: 3 },
  ]);
  circa(t.positive, 6.5);
  circa(t.recuperi, 3);
  circa(t.saldo, 3.5);
});

prova('le ore si scrivono all\'italiana, e i recuperi col meno', () => {
  uguale(s.fmtOre(9.5), '9,5 h');
  uguale(s.fmtOre(8), '8 h');
  uguale(s.fmtOre(-3, { segno: true }), '−3 h');
  uguale(s.fmtOre(0, { segno: true }), '0 h', 'zero non ha segno');
});

prova('il mese si sposta avanti e indietro senza sbagliare l\'anno', () => {
  uguale(s.meseSpostato('2026-01', -1), '2025-12');
  uguale(s.meseSpostato('2026-12', 1), '2027-01');
  uguale(s.ultimoGiorno('2028-02'), '2028-02-29', 'anno bisestile');
});

prova('Pasqua si calcola giusta, anche negli anni difficili', () => {
  uguale(s.pasqua(2025), '2025-04-20');
  uguale(s.pasqua(2026), '2026-04-05');
  uguale(s.pasqua(2027), '2027-03-28');
  uguale(s.pasqua(2038), '2038-04-25', 'la Pasqua più tardi possibile');
});

prova('i festivi non sono solo sabato e domenica', () => {
  const aprile = s.giorniDelMese('2026-04');
  const giorno = (iso) => aprile.find(g => g.iso === iso);
  uguale(giorno('2026-04-06').festivo, true, 'Pasquetta (lunedì)');
  uguale(giorno('2026-04-06').festa, 'Lunedì dell\'Angelo');
  uguale(giorno('2026-04-07').festivo, false, 'martedì feriale');
  uguale(s.festa('2026-06-24'), 'San Giovanni Battista (patrono di Genova)');
  uguale(s.festa('2026-12-25'), 'Natale');
  uguale(s.festa('2026-10-04'), 'San Francesco d\'Assisi');
  uguale(s.festa('2025-10-04'), null, 'San Francesco torna festa solo dal 2026');
});
