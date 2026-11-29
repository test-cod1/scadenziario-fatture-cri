// Il calcolo dei preventivi delle tre sezioni che producono documenti.
// Sono i numeri che finiscono in una lettera firmata e poi in una fattura:
// meritano di essere controllati da qualcosa che non si dimentica.
import { gruppo, prova, uguale, circa, vero, RADICE } from './aiuto.mjs';
import { pathToFileURL } from 'node:url';

const mod = (p) => import(pathToFileURL(RADICE + p).href);

const formazione = await mod('/js/formazione/calc.js');
const assistenze = await mod('/js/assistenze/calc.js');
const trasporti = await mod('/js/trasporti/calc.js');

// ------------------------------------------------------------------
gruppo('Formazione esterna — corsi, sconti e IVA');

const corso = (id, discenti, listino, prezzo) => ({ id, nome: id, discenti, listino, prezzo });

prova('somma i corsi per numero di discenti', () => {
  const r = formazione.calcola({ righe: [corso('blsd', 8, 60, 55), corso('retraining', 4, 40, 35)] });
  uguale(r.totaleCorsi, 580);
  uguale(r.totale, 580);
  uguale(r.discenti, 12);
  uguale(r.risparmio, 60, 'quanto il cliente risparmia rispetto al listino');
});

prova('un corso senza discenti non incide sul totale', () => {
  const r = formazione.calcola({ righe: [corso('blsd', null, 60, 55)] });
  uguale(r.totale, 0);
});

prova('tutti i corsi da definire: lo sconto non si applica alla sola trasferta', () => {
  // Il documento stampa la trasferta piena e dice che lo sconto «si
  // applicherà»: il totale salvato deve dire lo stesso, non 45 €.
  const r = formazione.calcola({
    righe: [corso('blsd', null, 60, 55), corso('ps', 0, 100, 100)],
    sede_tipo: 'cliente', trasferta: 50, sconto_percentuale: 10,
  });
  vero(r.senzaTotale, 'nessun corso ha i discenti');
  uguale(r.sconto, 0);
  uguale(r.sconti.length, 0);
  uguale(r.totale, 50, 'la trasferta piena, come nel documento');
  // Appena un corso ha i discenti, lo sconto torna a valere.
  const s = formazione.calcola({
    righe: [corso('blsd', 10, 60, 55), corso('ps', null, 100, 100)],
    sede_tipo: 'cliente', trasferta: 50, sconto_percentuale: 10,
  });
  uguale(s.sconto, 60);
  uguale(s.totale, 540);
});

prova('la trasferta conta solo se il corso è dal committente', () => {
  const righe = [corso('blsd', 8, 60, 55)];
  uguale(formazione.calcola({ righe, sede_tipo: 'cliente', trasferta: 50 }).totale, 490);
  uguale(formazione.calcola({ righe, sede_tipo: 'nostra', trasferta: 50 }).totale, 440,
    'riportata la sede da noi, la trasferta non deve continuare a sommarsi');
});

prova('lo sconto in percentuale e quello in valore si applicano in ordine', () => {
  const righe = [corso('blsd', 10, 60, 60)];   // 600 €
  const r = formazione.calcola({ righe, sconto_percentuale: 10, sconto_valore: 50 });
  uguale(r.sconto, 110, '10% di 600 = 60, più 50 fissi');
  uguale(r.totale, 490);
});

prova('lo sconto non può superare il totale', () => {
  const r = formazione.calcola({ righe: [corso('blsd', 1, 60, 60)], sconto_valore: 1000 });
  uguale(r.totale, 0);
  vero(r.sconti.some(s => s.ridotto), 'lo sconto ridotto va segnalato a chi compila');
});

prova('l\'IVA si calcola sul netto, non sul prezzo pieno', () => {
  const righe = [corso('blsd', 10, 60, 60)];   // 600 €
  const r = formazione.calcola({ righe, sconto_percentuale: 10, regime_iva: 'soggetto' });
  uguale(r.imponibile, 540);
  circa(r.iva, 118.8, 0.005, 'il 22% di 540');
  uguale(r.totale, 658.8);
});

prova('senza regime IVA il totale è il netto e basta', () => {
  const r = formazione.calcola({ righe: [corso('blsd', 10, 60, 60)], regime_iva: 'nessuno' });
  uguale(r.iva, 0);
  uguale(r.totale, 600);
});

prova('l\'oggetto proposto raggruppa le sigle dei corsi scelti', () => {
  uguale(formazione.oggettoProposto([{ sigla: 'BLSD' }, { sigla: 'BLSD' }]), 'PREVENTIVO CORSI BLSD');
  uguale(formazione.oggettoProposto([{ sigla: 'BLSD' }, { sigla: 'Primo soccorso' }]),
    'PREVENTIVO CORSI BLSD E PRIMO SOCCORSO');
  uguale(formazione.oggettoProposto([]), 'PREVENTIVO CORSI DI FORMAZIONE');
});

// ------------------------------------------------------------------
gruppo('Formazione esterna — rinnovi e validità');

const catalogo = [{ id: 'ps', rinnovo_anni: 3 }, { id: 'blsd', rinnovo_anni: null }];
const confermato = (cliente, data, righe = [{ id: 'ps' }]) => ({ cliente, data_documento: data, stato: 'confermato', righe });

prova('il rinnovo si conta dalla data del preventivo, col corso che scade prima', () => {
  uguale(formazione.dataRinnovo(confermato('A', '2024-03-15'), catalogo), '2027-03-15');
  uguale(formazione.dataRinnovo(confermato('A', '2024-03-15', [{ id: 'ps' }, { id: 'x', rinnovo_anni: 2 }]), catalogo),
    '2026-03-15', 'vale la scadenza più vicina');
  uguale(formazione.dataRinnovo(confermato('A', '2024-03-15', [{ id: 'blsd' }]), catalogo), null,
    'un corso senza cadenza non fa scattare niente');
});

prova('il 29 febbraio non slitta a marzo', () => {
  uguale(formazione.sommaAnniISO('2024-02-29', 3), '2027-02-28');
  uguale(formazione.sommaAnniISO('2024-02-29', 4), '2028-02-29');
});

prova('da ricontattare: finestra di un anno indietro e di 120 giorni avanti', () => {
  const lista = [
    confermato('Vicino', '2023-12-01'),     // rinnovo 2026-12-01: fra un mese
    confermato('Lontano', '2024-10-01'),    // 2027-10-01: troppo presto
    confermato('Perso', '2022-06-01'),      // 2025-06-01: oltre l'anno di ritardo
    confermato('Passato', '2023-05-01'),    // 2026-05-01: scaduto da sei mesi
    { ...confermato('Bozza', '2023-12-01'), stato: 'bozza' },
  ];
  uguale(formazione.daRicontattare(lista, catalogo, '2026-11-02').map(x => x.prev.cliente), ['Passato', 'Vicino']);
});

prova('da ricontattare: non chi ha già un preventivo più recente', () => {
  const lista = [
    confermato('Omnia srl', '2023-12-01'),
    { cliente: 'OMNIA SRL ', data_documento: '2026-10-20', stato: 'inviato', righe: [] },
  ];
  uguale(formazione.daRicontattare(lista, catalogo, '2026-11-02'), []);
});

prova('la validità dell\'offerta si legge dalla frase delle impostazioni', () => {
  uguale(formazione.giorniValidita('Il presente preventivo è valido 60 giorni dalla data di emissione.'), 60);
  uguale(formazione.giorniValidita('Valido fino a fine anno'), null);
});

prova('i cataloghi salvati prima dei rinnovi li riprendono dai corsi di partenza', () => {
  const imp = formazione.mergeImpostazioni({ corsi: [{ id: 'ps-a-16', nome: 'PS A' }, { id: 'mio', nome: 'Altro' }, { id: 'blsd', rinnovo_anni: 2 }] });
  uguale(imp.corsi.map(c => c.rinnovo_anni), [3, null, 2]);
  uguale(formazione.rigaDaCorso(imp.corsi[0]).rinnovo_anni, 3, 'la riga si porta dietro la cadenza');
});

// ------------------------------------------------------------------
gruppo('Assistenze sanitarie — turni e tariffario');

prova('un turno che passa la mezzanotte non dura un tempo negativo', () => {
  uguale(assistenze.oreTurno({ dalle: '22:00', alle: '02:00' }), 4);
  uguale(assistenze.oreTurno({ dalle: '09:00', alle: '18:30' }), 9.5);
  uguale(assistenze.oreTurno({ dalle: 'boh', alle: '18:00' }), 0);
});

prova('le voci a ore si moltiplicano per la durata, quelle fisse no', () => {
  const prev = {
    voci: [
      { id: 'amb', nome: 'Ambulanza', tipo: 'oraria', prezzo: 45 },
      { id: 'gaz', nome: 'Gazebo', tipo: 'fissa', prezzo: 80 },
    ],
    calendario: [
      { data: '2026-10-10', dalle: '09:00', alle: '18:00', qta: { amb: 1, gaz: 1 } },
      { data: '2026-10-11', dalle: '09:00', alle: '13:00', qta: { amb: 1 } },
    ],
  };
  const r = assistenze.calcola(prev);
  uguale(r.totaleLordo, 665, '9h×45 + 80 + 4h×45');
  const gazebo = r.riepilogo.find(v => v.id === 'gaz');
  uguale(gazebo.ore, 0, 'le ore di una voce a prezzo fisso non vogliono dire niente');
});

// ------------------------------------------------------------------
gruppo('Trasporti lunghi — spesa viva e addebito');

const impT = trasporti.DEFAULT_IMPOSTAZIONI;

prova('il carburante esce dai km e dal consumo del mezzo', () => {
  const r = trasporti.calcola({ kmTotali: 640, mezzoId: 'ambulanza', prezzoCarburante: 1.75 }, impT);
  circa(r.litri, 640 / 9.4, 0.01);
  circa(r.carburante, (640 / 9.4) * 1.75, 0.01);
});

prova('le sezioni spente non entrano nel conto', () => {
  const base = { kmTotali: 100, mezzoId: 'ambulanza', prezzoCarburante: 1.7, tariffaKm: 1.2 };
  const spente = trasporti.calcola({ ...base, persone: 3, pastiPersona: 2, pastoCosto: 25, pastiOn: false }, impT);
  const accese = trasporti.calcola({ ...base, persone: 3, pastiPersona: 2, pastoCosto: 25, pastiOn: true }, impT);
  uguale(spente.pasti, 0);
  uguale(accese.pasti, 150);
});

prova('in Italia non ci sono pedaggi, all\'estero sì', () => {
  const base = { kmTotali: 100, mezzoId: 'ambulanza', prezzoCarburante: 1.7, pedaggi: 40 };
  uguale(trasporti.calcola({ ...base, estero: false }, impT).pedaggi, 0);
  uguale(trasporti.calcola({ ...base, estero: true }, impT).pedaggi, 40);
});

prova('il pernottamento a camera e quello a persona sono alternativi, non si sommano', () => {
  const base = { kmTotali: 100, mezzoId: 'ambulanza', prezzoCarburante: 1.7, tariffaKm: 1.2,
    persone: 4, pernottamentoOn: true, notti: 2 };
  // entrambi compilati: vale la tariffa a camera (2 notti × 2 camere × 80)
  const entrambi = trasporti.calcola({ ...base, camere: 2, prezzoCameraNotte: 80, prezzoPersonaNotte: 30 }, impT);
  uguale(entrambi.pernottamento, 320);
  uguale(entrambi.pernPersone, 0);
  uguale(entrambi.passthrough, 320, 'nessun doppio conteggio nel totale');
  // solo a persona (camere vuote o prezzo camera 0): 2 notti × 4 persone × 30
  uguale(trasporti.calcola({ ...base, prezzoPersonaNotte: 30 }, impT).pernottamento, 240);
  uguale(trasporti.calcola({ ...base, camere: 2, prezzoCameraNotte: 0, prezzoPersonaNotte: 30 }, impT).pernottamento, 240);
  // sezione spenta: niente in ogni caso
  uguale(trasporti.calcola({ ...base, pernottamentoOn: false, camere: 2, prezzoCameraNotte: 80, prezzoPersonaNotte: 30 }, impT).pernottamento, 0);
});

prova('l\'addebito è km per tariffa più le voci a rimborso, e il margine è la differenza', () => {
  const r = trasporti.calcola({
    kmTotali: 640, mezzoId: 'ambulanza', prezzoCarburante: 1.75, tariffaKm: 1.2,
    persone: 3, pastiOn: true, pastiPersona: 2, pastoCosto: 25,
    pernottamentoOn: true, notti: 1, camere: 2, prezzoCameraNotte: 80,
    sanitariOn: true, medicoOn: true, medico: 600,
    materialeOn: true, materiale: [{ desc: 'Ossigeno', importo: 40 }, { desc: 'DPI', importo: 25 }],
  }, impT);
  uguale(r.addebitoKm, 768);
  uguale(r.passthrough, 975, 'pasti 150 + pernottamento 160 + medico 600 + materiale 65');
  uguale(r.addebito, 1743);
  circa(r.margine, r.addebito - r.spesaReale, 0.001);
  vero(r.margine > 0, 'con questi numeri il servizio non è in perdita');
});

// ------------------------------------------------------------------
gruppo('Arrotondamenti — le righe tornano col totale');

prova('formazione: conta i corsi coi discenti da definire', () => {
  const parziale = formazione.calcola({ righe: [corso('blsd', null, 60, 60), corso('ps', 5, 100, 100)] });
  uguale(parziale.daDefinire, 1);
  uguale(parziale.senzaTotale, false);
  const nessuno = formazione.calcola({ righe: [corso('blsd', null, 60, 60)] });
  uguale(nessuno.senzaTotale, true);
  uguale(formazione.calcola({ righe: [corso('ps', 5, 100, 100)] }).daDefinire, 0);
});

prova('assistenze: il totale è la somma delle righe del riepilogo arrotondate', () => {
  // Due voci da 25 €/h per 20 minuti: 8,333… ciascuna. Stampate sono 8,33 +
  // 8,33, e il totale deve essere 16,66, non 16,67.
  const r = assistenze.calcola({
    voci: [
      { id: 'a', nome: 'Ambulanza', tipo: 'oraria', prezzo: 25 },
      { id: 'b', nome: 'Squadra', tipo: 'oraria', prezzo: 25 },
    ],
    calendario: [{ data: '2026-10-10', dalle: '10:00', alle: '10:20', qta: { a: 1, b: 1 } }],
  });
  uguale(r.riepilogo.map(v => v.importo), [8.33, 8.33]);
  uguale(r.totaleLordo, 16.66);
  uguale(r.totale, 16.66);
});

prova('trasporti: la percorrenza si arrotonda prima di entrare nel totale', () => {
  const r = trasporti.calcola({ kmTotali: 437.5, mezzoId: 'ambulanza', prezzoCarburante: 1.75, tariffaKm: 1.23 }, impT);
  uguale(r.addebitoKm, 538.13);
  uguale(r.addebito, 538.13);
});

prova('trasporti: un preventivo salvato prima degli interruttori tiene attive le sue voci', () => {
  // Nessun flag *On: com'erano i preventivi vecchi. Stampa e Word dall'elenco
  // devono vedere le stesse voci dell'editor.
  const vecchio = { id: 'x', titolo: 'Vecchio', input: { kmTotali: 100, mezzoId: 'ambulanza', prezzoCarburante: 1.75, tariffaKm: 1.2,
    persone: 2, pastiPersona: 1, pastoCosto: 25, notti: 1, camere: 1, prezzoCameraNotte: 80, medico: 100,
    materiale: [{ desc: 'DPI', importo: 10 }] } };
  const p = trasporti.normalizzaPreventivo(vecchio, impT);
  uguale([p.input.pastiOn, p.input.pernottamentoOn, p.input.sanitariOn, p.input.medicoOn, p.input.infermiereOn, p.input.materialeOn],
    [true, true, true, true, false, true]);
  const r = trasporti.calcola(p.input, impT);
  uguale([r.pasti, r.pernottamento, r.medico, r.materiale], [50, 80, 100, 10]);
  uguale(vecchio.input.pastiOn, undefined, 'il record dell’elenco non va toccato');
  uguale(p.tappe, []);
});

prova('trasporti: i flag già salvati restano quelli, e i Sanitari ereditano dal vecchio medicoOn', () => {
  const nuovo = trasporti.normalizzaInput({ pastiOn: false, pernottamentoOn: false, sanitariOn: false, materialeOn: false, medicoOn: true }, impT);
  uguale([nuovo.pastiOn, nuovo.pernottamentoOn, nuovo.sanitariOn, nuovo.materialeOn], [false, false, false, false]);
  uguale(trasporti.normalizzaInput({ medicoOn: false }, impT).sanitariOn, false);
  uguale(trasporti.normalizzaInput(null, impT).tariffaKm, impT.tariffaKm);
});

prova('trasporti: la durata del percorso non scrive mai «60m»', () => {
  uguale(trasporti.testoDurata(59.6), '1h 0m');
  uguale(trasporti.testoDurata(119.5), '2h 0m');
  uguale(trasporti.testoDurata(125.2), '2h 5m');
  uguale(trasporti.testoDurata(0), '0h 0m');
  uguale(trasporti.testoDurata(undefined), '0h 0m');
});

prova('trasporti: la data del documento non può essere di un anno passato', async () => {
  const { dataAmmessa, INIZIO_ANNO, ANNO } = await mod('/js/trasporti/date.js');
  uguale(INIZIO_ANNO, ANNO + '-01-01');
  vero(dataAmmessa(''), 'vuota resta ammessa');
  vero(dataAmmessa(INIZIO_ANNO));
  vero(!dataAmmessa((ANNO - 1) + '-12-31'), 'l’anno prima va rifiutato');
});
