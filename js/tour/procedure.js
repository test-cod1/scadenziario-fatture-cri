// ============================================================
//  Passi del tour guidato della sezione PROCEDURE.
//  Il motore sta in js/lib/tour.js: qui c'è solo il copione. Il tour
//  passa dal modulo di una procedura nuova senza salvare nulla.
// ============================================================

export function passi(ctx) {
  // In sola visualizzazione il modulo mostra solo un avviso: i passi sui
  // suoi campi si saltano.
  const lettore = ctx?.user?.ruolo === 'lettore';
  return [
    {
      hash: '#/procedure/elenco',
      titolo: 'Tour guidato',
      testo: 'Un breve giro nella sezione Procedure: il manuale del Comitato, cioè come si fa una cosa, passo per passo, chi se ne occupa e quali documenti servono. Usa «Avanti» per proseguire, oppure «Salta tour» in qualsiasi momento.',
    },
    {
      selettore: '.toolbar',
      titolo: 'Ritrovare una procedura',
      testo: 'La ricerca guarda dappertutto, anche dentro i passi e i documenti: cercando il nome di un modulo si trova la procedura che lo usa. La tendina filtra per categoria.',
    },
    {
      selettore: '.prc-gruppi',
      titolo: 'Raggruppate per categoria',
      testo: 'Un clic su una procedura la apre da leggere, con i passi numerati e il pulsante per stamparla.' + (lettore ? '' : ' La matita apre direttamente il modulo per correggerla.'),
    },
    ...(lettore ? [] : [{
      hash: '#/procedure/nuova',
      selettore: '#f-passi',
      titolo: 'I passi, uno per riga',
      testo: 'Si scrivono nell\'ordine in cui si fanno, uno per riga: la numerazione la mette la pagina. Se si incolla un elenco già numerato, i numeri vecchi si tolgono da soli.',
    },
    {
      selettore: '#f-categoria',
      titolo: 'Categorie libere',
      testo: 'Si sceglie fra quelle suggerite o se ne scrive una nuova, senza chiedere a nessuno di aggiungerla a un elenco.',
    }]),
    {
      hash: '#/procedure/elenco',
      selettore: '.tour-fab',
      titolo: 'Tour completato',
      testo: 'Puoi rivedere questo tour quando vuoi cliccando su questo pulsante. Ogni sezione del portale ha il suo.',
    },
  ];
}
