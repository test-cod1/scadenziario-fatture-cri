// ============================================================
//  Passi del tour guidato della sezione GESTIONE STURLINE.
//  Il motore sta in js/lib/tour.js: qui c'è solo il copione. Il tour
//  passa dalla scheda di una prenotazione nuova senza salvare nulla.
// ============================================================

export function passi(ctx) {
  const lettore = ctx?.user?.ruolo === 'lettore';
  const admin = ctx?.user?.ruolo === 'admin';
  return [
    {
      hash: '#/accoglienza/tabellone',
      titolo: 'Tour guidato',
      testo: 'Un breve giro nella Gestione Sturline: le stanze delle ville di Via Sturla e le famiglie seguite dal Gaslini che vi sono ospitate. Usa «Avanti» per proseguire, oppure «Salta tour» in qualsiasi momento.',
    },
    {
      selettore: '.acc-stats',
      titolo: 'La situazione di oggi',
      testo: 'Quante persone sono ospitate, quante stanze aperte sono ancora libere, chi arriva e chi parte oggi, e quante famiglie aspettano una stanza. Il riquadro della lista d’attesa apre l’elenco di quelle famiglie.',
    },
    {
      selettore: '.acc-tab-scroll',
      titolo: 'Il tabellone',
      testo: 'Le stanze in righe, divise per villa, e quattro settimane in colonne. Ogni barra è una famiglia, dall’arrivo alla partenza: verde chi è in casa, blu chi arriva, tratteggiata quella da confermare. Le stanze ferme sono grigie. '
        + (lettore ? 'Un clic su una barra apre la prenotazione.'
          : 'Un clic su una casella libera prenota quella stanza da quel giorno; un clic su una barra apre la prenotazione.'),
    },
    {
      selettore: '.acc-nav',
      titolo: 'Spostarsi nel tempo',
      testo: 'Le frecce portano avanti e indietro di quattro settimane, «Oggi» riporta alla settimana corrente, e la data porta direttamente al giorno che serve.',
    },
    {
      hash: '#/accoglienza/prenotazioni',
      selettore: '.toolbar',
      titolo: 'Le prenotazioni',
      testo: 'L’elenco si apre su chi è in casa, chi arriva e chi è in lista d’attesa. La tendina mostra anche le concluse e le annullate; la ricerca guarda famiglia, paziente, reparto, telefono e note.',
    },
    ...(lettore ? [] : [{
      hash: '#/accoglienza/nuova',
      selettore: '#f-partenza',
      titolo: 'Partenza da definire',
      testo: 'Se non si sa quando la famiglia ripartirà, la partenza resta vuota: la stanza è occupata fino a nuovo avviso. Il giorno in cui partono, «🧳 Partiti oggi» nella prenotazione la libera.',
    },
    {
      selettore: '#f-stanza',
      titolo: 'La stanza',
      testo: 'Scritte le date e il numero di persone, sotto compaiono le stanze libere con abbastanza letti: un clic la sceglie. Una stanza già occupata in quei giorni non si può prenotare due volte. Senza stanza, la famiglia resta in lista d’attesa.',
    }]),
    {
      hash: '#/accoglienza/stanze',
      selettore: '.acc-stanze',
      titolo: 'Le stanze',
      testo: 'Per ogni villa le stanze con i letti, chi c’è oggi e chi arriva dopo. ' + (admin
        ? 'Da admin della sezione cambi qui i letti, le note e se una stanza è ferma o disponibile.'
        : 'Letti e stanze ferme li aggiorna l’admin della sezione.'),
    },
    {
      hash: '#/accoglienza/tabellone',
      selettore: '.tour-fab',
      titolo: 'Tour completato',
      testo: 'Puoi rivedere questo tour quando vuoi cliccando su questo pulsante. Ogni sezione del portale ha il suo.',
    },
  ];
}
