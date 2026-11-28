// Caricamento di più fatture insieme: mentre si verifica la fattura corrente,
// la lettura (AI) della successiva parte già, così arriva pronta. Qui si
// controlla che ogni file si legga UNA volta sola (ogni lettura AI consuma la
// quota giornaliera) e che l'anticipo resti entro il limite.
import { gruppo, prova, uguale, vero, preparaAmbienteDocumenti, RADICE } from './aiuto.mjs';
import { pathToFileURL } from 'node:url';

preparaAmbienteDocumenti();
const { letturaAnticipata } = await import(pathToFileURL(RADICE + '/js/lib/documenti.js').href);

function lettoreFinto() {
  const chiamate = [];
  const estrai = (file) => { chiamate.push(file); return file.startsWith('rotto') ? Promise.reject(new Error('illeggibile')) : Promise.resolve({ nome: file }); };
  return { chiamate, estrai };
}

gruppo('Lettura anticipata delle fatture in coda');

prova('la fattura successiva si legge in anticipo, e una volta sola', async () => {
  const { chiamate, estrai } = lettoreFinto();
  const l = letturaAnticipata(estrai);
  const coda = ['a.pdf', 'b.pdf', 'c.pdf'];
  const primo = l.leggi(coda.shift());
  l.anticipa(coda);
  uguale(chiamate, ['a.pdf', 'b.pdf'], 'parte solo la prossima, non tutta la coda');
  uguale(await primo, { nome: 'a.pdf' });
  const secondo = l.leggi(coda.shift());
  uguale(await secondo, { nome: 'b.pdf' });
  uguale(chiamate, ['a.pdf', 'b.pdf'], 'b.pdf non si rilegge: si riprende quella anticipata');
  l.anticipa(coda);
  l.anticipa(coda);
  uguale(chiamate, ['a.pdf', 'b.pdf', 'c.pdf'], 'chiedere due volte l\'anticipo non raddoppia la lettura');
});

prova('una lettura anticipata fallita arriva come errore a chi la mostra', async () => {
  const { estrai } = lettoreFinto();
  const l = letturaAnticipata(estrai);
  l.anticipa(['rotto.pdf']);
  await new Promise(r => setTimeout(r, 0));   // nessun rifiuto non gestito nel frattempo
  let errore = null;
  try { await l.leggi('rotto.pdf'); } catch (e) { errore = e; }
  vero(errore && errore.message === 'illeggibile', 'l\'errore non si perde');
});

prova('dopo un errore, ricaricare lo stesso file lo rilegge davvero', async () => {
  const { chiamate, estrai } = lettoreFinto();
  const l = letturaAnticipata(estrai);
  await l.leggi('rotto.pdf').catch(() => {});
  await l.leggi('rotto.pdf').catch(() => {});
  uguale(chiamate.length, 2);
});
