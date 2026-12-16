// ============================================================
//  La giornata del Direttore: i conti della to-do list di un giorno.
//  Il giorno su cui si apre la pagina, lo spostamento fra i giorni, il
//  riordino a mano e il riepilogo in testa. E la tabella nuova, che deve
//  essere personale e chiusa al lettore come le altre della sezione.
// ============================================================
import { gruppo, prova, uguale, vero, RADICE } from './aiuto.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  giornoDiPartenza, spostaGiorno, giornoValido, nomeRelativo,
  riepilogoGiornata, spostaVoce, prossimoOrdine, ORA_DOMANI,
} from '../js/direttore/calc.js';

gruppo('Direttore — giornata');

prova('di giorno si apre su oggi, dopo le 17 su domani', () => {
  uguale(giornoDiPartenza(new Date(2026, 11, 16, 9, 0)), '2026-12-16', 'mattina');
  uguale(giornoDiPartenza(new Date(2026, 11, 16, ORA_DOMANI - 1, 59)), '2026-12-16', 'poco prima');
  uguale(giornoDiPartenza(new Date(2026, 11, 16, ORA_DOMANI, 0)), '2026-12-17', 'sera');
  uguale(giornoDiPartenza(new Date(2026, 11, 31, 20, 0)), '2027-01-01', 'a capodanno si cambia anno');
});

prova('i giorni si spostano senza farsi ingannare da mesi e ora legale', () => {
  uguale(spostaGiorno('2026-02-28', 1), '2026-03-01');
  uguale(spostaGiorno('2028-02-28', 1), '2028-02-29', 'anno bisestile');
  uguale(spostaGiorno('2026-10-25', 1), '2026-10-26', 'cambio dell’ora');
  uguale(spostaGiorno('2026-01-01', -1), '2025-12-31');
});

prova('una data dall’indirizzo vale solo se esiste davvero', () => {
  vero(giornoValido('2026-12-17'));
  vero(!giornoValido('2026-02-30'), '30 febbraio');
  vero(!giornoValido('domani'));
  vero(!giornoValido(undefined));
});

prova('il giorno ha un nome solo quando è vicino', () => {
  const oggi = '2026-12-16';
  uguale(nomeRelativo('2026-12-16', oggi), 'oggi');
  uguale(nomeRelativo('2026-12-17', oggi), 'domani');
  uguale(nomeRelativo('2026-12-15', oggi), 'ieri');
  uguale(nomeRelativo('2026-12-20', oggi), '');
});

prova('il riepilogo conta fatte e mancanti, anche a lista vuota', () => {
  uguale(riepilogoGiornata([]), { totale: 0, fatte: 0, mancanti: 0, percento: 0 });
  uguale(riepilogoGiornata([{ fatto: true }, { fatto: false }, { fatto: false }]),
    { totale: 3, fatte: 1, mancanti: 2, percento: 33 });
});

prova('spostare una voce scambia solo lei e la vicina, e agli estremi non fa nulla', () => {
  const v = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  uguale(spostaVoce(v, 'b', -1).map(x => x.id), ['b', 'a', 'c']);
  uguale(spostaVoce(v, 'b', +1).map(x => x.id), ['a', 'c', 'b']);
  uguale(spostaVoce(v, 'a', -1).map(x => x.id), ['a', 'b', 'c'], 'la prima non sale');
  uguale(spostaVoce(v, 'c', +1).map(x => x.id), ['a', 'b', 'c'], 'l’ultima non scende');
  uguale(v.map(x => x.id), ['a', 'b', 'c'], 'l’elenco di partenza non si tocca');
});

prova('una voce nuova va in fondo', () => {
  uguale(prossimoOrdine([]), 0);
  uguale(prossimoOrdine([{ ordine: 0 }, { ordine: 4 }, { ordine: 2 }]), 5);
});

prova('il piano del giorno è personale: ogni policy guarda chi lo ha scritto', () => {
  const sql = fs.readFileSync(path.join(RADICE, 'supabase/patch-2026-12-16-giornata-direttore.sql'), 'utf8');
  const policy = [...sql.matchAll(/create policy (piano_dir_\w+) on public\.piano_direttore[^;]*;/g)];
  uguale(policy.length, 4, 'lettura, inserimento, modifica, eliminazione');
  for (const p of policy) vero(/utente_id = auth\.uid\(\)/.test(p[0]), `${p[1]} non controlla l’utente`);
});
