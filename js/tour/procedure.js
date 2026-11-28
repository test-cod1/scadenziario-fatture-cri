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
      testo: 'Un breve giro nella sezione Procedure: il manuale del Comitato, cioè come si fa una cosa, passo per passo. Usa «Avanti» per proseguire, oppure «Salta tour» in qualsiasi momento.',
    },
    {
      selettore: '.prc-griglia',
      titolo: 'Divise in card',
      testo: 'Come la home del portale: una card per ogni area, per esempio Mezzi. Dentro una card ci possono essere altre card (Mezzi → Messa in pista) e le procedure.' + (lettore ? '' : ' Sotto ogni card ci sono i pulsanti per rinominarla o cambiarle colore.'),
    },
    {
      selettore: '.toolbar',
      titolo: 'Ritrovare una procedura',
      testo: 'La ricerca guarda in tutte le card, anche dentro i passaggi e i documenti: cercando il nome di un modulo si trova la procedura che lo usa.',
    },
    ...(lettore ? [] : [{
      hash: '#/procedure/nuova',
      selettore: '#f-passi',
      titolo: 'Una to do list',
      testo: 'I passaggi si scrivono uno per riga, nell\'ordine in cui si fanno. Aprendo la procedura diventano una lista da spuntare man mano: la spunta resta salvata, con chi l\'ha data e quando, e «Ricomincia» le toglie tutte per rifarla da capo.',
    },
    {
      selettore: '#f-cartella',
      titolo: 'In quale card',
      testo: 'La card in cui sta la procedura. Creandola dall\'interno di una card, è già scelta.',
    }]),
    {
      hash: '#/procedure/elenco',
      selettore: '.tour-fab',
      titolo: 'Tour completato',
      testo: 'Puoi rivedere questo tour quando vuoi cliccando su questo pulsante. Ogni sezione del portale ha il suo.',
    },
  ];
}
