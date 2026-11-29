// ============================================================
//  Passi del tour guidato della sezione PROCEDURE.
//  Il motore sta in js/lib/tour.js: qui c'è solo il copione. Il tour
//  passa dal modulo di una procedura nuova senza salvare nulla.
// ============================================================

export function passi(ctx) {
  const admin = ctx?.user?.ruolo === 'admin';
  // In sola visualizzazione i pulsanti che scrivono sono nascosti
  // (data-scrive) e il modulo mostra solo un avviso: quei passi si saltano.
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
      testo: 'Come la home del portale: una card per ogni area, per esempio Mezzi. Dentro una card ci possono essere altre card (Mezzi → Messa in pista) e le procedure. Su ogni card leggi quante sottocard e procedure contiene.',
    },
    ...(lettore ? [] : [{
      selettore: '.prc-griglia .cc-card-azioni',
      titolo: 'Sistemare una card',
      testo: admin
        ? 'Sotto ogni card, «✏️ Modifica» la rinomina o le cambia colore, e 🗑️ la elimina. Si può eliminare solo una card vuota: sposta prima le sottocard e le procedure che contiene.'
        : 'Sotto ogni card, «✏️ Modifica» la rinomina o le cambia colore. A eliminarla è un amministratore della sezione.',
    },
    {
      selettore: '[data-nuova-card]',
      titolo: 'Nuova card',
      testo: 'Con «🗂️ Nuova card» crei un\'area nuova. Dentro una card lo stesso pulsante diventa «Nuova sottocard», e accanto compare «➕ Nuova procedura» per scriverne una già al suo posto.',
    }]),
    {
      selettore: '.toolbar',
      titolo: 'Ritrovare una procedura',
      testo: 'La ricerca guarda in tutte le card, anche dentro i passaggi e i documenti: cercando il nome di un modulo si trova la procedura che lo usa.',
    },
    {
      selettore: '.prc-lista .dir-lista',
      titolo: 'A che punto sei',
      testo: 'Accanto a ogni procedura una barra e un\'etichetta dicono quanti passaggi sono già fatti. Clicca la procedura per aprirla.',
    },
    ...(lettore ? [] : [{
      hash: '#/procedure/nuova',
      selettore: '#f-passi',
      titolo: 'Una to do list',
      testo: 'I passaggi si scrivono uno per riga, nell\'ordine in cui si fanno. Aprendo la procedura diventano una lista da spuntare man mano: la spunta resta salvata, con chi l\'ha data e quando, e «↺ Ricomincia» le toglie tutte per rifarla da capo.',
    },
    {
      selettore: '#f-cartella',
      titolo: 'In quale card',
      testo: 'La card in cui sta la procedura. Creandola dall\'interno di una card, è già scelta.',
    },
    {
      selettore: '#f-documenti',
      titolo: 'Chi, cosa e dove',
      testo: 'Completa la procedura con chi se ne occupa, i documenti e i riferimenti (uno per riga: i link diventano cliccabili) e le note. Il tour non salva nulla: «← Annulla» per uscire.',
    }]),
    {
      hash: '#/procedure/elenco',
      selettore: '.tour-fab',
      titolo: 'Tour completato',
      testo: lettore
        ? 'Aprendo una procedura vedi i passaggi e quelli già spuntati, e puoi stamparla con «🖨️ Stampa». Puoi rivedere questo tour quando vuoi cliccando su questo pulsante.'
        : 'Aprendo una procedura spunti i passaggi e puoi stamparla con «🖨️ Stampa». Puoi rivedere questo tour quando vuoi cliccando su questo pulsante.',
    },
  ];
}
