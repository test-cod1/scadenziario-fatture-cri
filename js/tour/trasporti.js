// ============================================================
//  Passi del tour guidato della sezione TRASPORTI LUNGHI (preventivi).
//  Il motore (tooltip, evidenziazione, navigazione fra le pagine) sta in
//  js/lib/tour.js ed è condiviso con le altre sezioni: qui c'è solo il
//  copione, cioè dove andare, cosa evidenziare e cosa raccontare.
//
//  Il tour passa davvero dall'editor di un preventivo nuovo: non salva nulla
//  (finché non si preme "Salva" non esiste alcun preventivo), quindi si può
//  seguire in tranquillità anche in mezzo al lavoro.
//
//  Chi ha la sezione in sola visualizzazione (ruolo 'lettore') fa un giro
//  più corto: i passi marcati «scrive» parlano di comandi che per lui non
//  ci sono (l'editor di un preventivo nuovo, l'aggiornamento dei prezzi UE)
//  e si tolgono; dove serve, «perLettore» sostituisce selettore e testo.
// ============================================================

export function passi(ctx) {
  const lettore = ctx?.user?.ruolo === 'lettore';
  const tutti = [
    {
      hash: '#/trasporti/preventivi',
      titolo: 'Tour guidato',
      testo: 'Un breve giro tra le funzioni della sezione Trasporti lunghi, il gestionale dei preventivi per i trasporti sanitari fuori Genova. Usa «Avanti» per proseguire, oppure «Salta tour» in qualsiasi momento.',
    },
    {
      selettore: '.grid.stats',
      titolo: 'Il colpo d\'occhio',
      testo: 'Quanti preventivi hai in archivio, quanto valgono in totale come addebito al cliente e quale margine stimato lasciano rispetto alla spesa viva.',
    },
    {
      selettore: '.toolbar',
      titolo: 'Ritrovare un preventivo',
      testo: 'Cerca per titolo o per destinazione: utile quando ti richiedono un trasporto simile a uno già fatto e vuoi ripartire da quei numeri.',
    },
    {
      selettore: '.card .tbl-wrap',
      titolo: 'L\'elenco',
      testo: 'Ogni riga è un preventivo: clicca per riaprirlo e modificarlo. In fondo alla riga i pulsanti scaricano il preventivo in Word, lo stampano in PDF o lo eliminano.',
      perLettore: {
        testo: 'Ogni riga è un preventivo: clicca per aprirlo e vederne itinerario, voci e conto. In fondo alla riga i pulsanti scaricano il preventivo in Word o lo stampano in PDF.',
      },
    },
    {
      scrive: true,
      hash: '#/trasporti/nuovo',
      selettore: '.page-head .inline',
      titolo: 'Un preventivo nuovo',
      testo: 'Siamo entrati nella creazione di un preventivo. Da qui torni all\'elenco, vedi l\'anteprima, scarichi il documento in Word o lo stampi in PDF, oppure salvi il lavoro: finché non salvi, nulla viene registrato.',
    },
    {
      scrive: true,
      selettore: '#mezzo',
      titolo: 'Il mezzo',
      testo: 'Scegli il mezzo dal parco configurato: il consumo in km/l viene da lì ed è il primo ingrediente del costo del carburante. L\'alimentazione accanto decide se usare il prezzo del gasolio o della benzina.',
    },
    {
      scrive: true,
      selettore: '#prezzoCarb',
      titolo: 'Il prezzo del carburante',
      testo: 'Si compila da solo: media italiana aggiornata dai dati ufficiali del Ministero, oppure prezzo del Paese di destinazione se il viaggio è all\'estero. L\'etichetta "auto" indica che il valore è quello automatico; se lo correggi a mano resta il tuo.',
    },
    {
      scrive: true,
      selettore: '.tappe',
      titolo: 'L\'itinerario',
      testo: 'La partenza è la sede CRI, ma puoi cambiarla. Scrivi la destinazione e scegli un indirizzo fra quelli proposti: serve a riconoscere il Paese (per prezzi e pedaggi) e a calcolare i chilometri veri. Con "Aggiungi tappa" metti destinazioni intermedie.',
    },
    {
      scrive: true,
      selettore: '#kmTotali',
      titolo: 'I chilometri',
      testo: 'Si calcolano da soli sul percorso reale, andata e ritorno compresi se la casella è spuntata. Restano comunque correggibili a mano: se il servizio mappe non risponde, scrivi il numero e il preventivo si completa lo stesso.',
    },
    {
      scrive: true,
      selettore: '#tariffaKm',
      titolo: 'La tariffa al chilometro',
      testo: 'È la leva principale dell\'addebito: totale = km × tariffa, più le voci attive. I tre preset accanto sono le tariffe usate più spesso, per non doverle riscrivere.',
    },
    {
      scrive: true,
      selettore: '.switch-row',
      titolo: 'Le voci facoltative',
      testo: 'Pasti, pernottamento, personale sanitario e materiale si accendono solo quando servono davvero: ogni interruttore fa comparire i campi corrispondenti, e le voci spente non entrano nel conto.',
    },
    {
      scrive: true,
      selettore: '.summary',
      titolo: 'Il conto, in tempo reale',
      testo: 'A destra il riepilogo si aggiorna a ogni modifica: il dettaglio della spesa viva (carburante, pasti, pedaggi…), quanto addebiti al cliente e il margine che resta. Se il margine è rosso, il trasporto costa più di quanto stai chiedendo.',
    },
    {
      scrive: true,
      selettore: '#cliente',
      titolo: 'A chi va il preventivo',
      testo: 'Cliente, indirizzo e referente compaiono in cima al documento, sotto «Spett.le». Qui stanno anche il numero di protocollo — se serve — e la data del servizio, che il preventivo riporta fra i dati del trasporto.',
    },
    {
      scrive: true,
      selettore: '#btn-word',
      titolo: 'Il documento da consegnare',
      testo: 'Word per un file modificabile, «Stampa / PDF» per la versione da firmare e mandare, «Anteprima» per controllare prima come viene. Esce sulla carta intestata del Comitato, come i preventivi delle altre sezioni, e riporta itinerario, dati del servizio e importo richiesto. Il costo vivo e il margine restano qui dentro: nel documento non compaiono.',
    },
    {
      hash: '#/trasporti/impostazioni',
      selettore: '#mezzi',
      titolo: 'Il parco mezzi',
      testo: 'Qui vivono i mezzi con i loro consumi reali: è la base del calcolo del carburante, quindi tenerli aggiornati è ciò che rende affidabili tutti i preventivi. Con «➕ Aggiungi mezzo» ne metti uno nuovo. Le modifiche di questa pagina valgono solo dopo «💾 Salva impostazioni», in alto.',
      perLettore: {
        testo: 'Qui vivono i mezzi con i loro consumi reali: sono la base del calcolo del carburante di tutti i preventivi. Con la sola visualizzazione i parametri di questa pagina si leggono, ma non si cambiano.',
      },
    },
    {
      selettore: '#pastoCosto',
      titolo: 'I parametri di calcolo',
      testo: 'Costo del pasto, tariffa al chilometro proposta, pedaggi esteri al chilometro e tariffe orarie di medico e infermiere: sono i valori con cui parte ogni preventivo nuovo. Dentro il singolo preventivo restano tutti modificabili.',
    },
    {
      scrive: true,
      selettore: '#update-eu',
      titolo: 'Prezzi carburante europei',
      testo: 'Per i viaggi all\'estero: un clic su «🇪🇺 Aggiorna prezzi UE» scarica il bollettino settimanale della Commissione Europea e aggiorna i prezzi di tutti i Paesi UE in un colpo solo. I valori restano comunque modificabili a mano nella tabella qui sotto.',
    },
    {
      selettore: '#qfuel',
      titolo: 'I prezzi del carburante',
      testo: 'La tabella dei prezzi medi di gasolio e benzina Paese per Paese, con la data dell\'ultimo aggiornamento: servono per i viaggi all\'estero. Scrivi un Paese per trovarlo subito.',
    },
    {
      selettore: '#f-ruolo',
      titolo: 'La firma',
      testo: 'Ruolo e nome di chi firma: sono le due righe in fondo a ogni preventivo, così non vanno riscritte ogni volta. Lasciando vuoto il nome resta la sola qualifica.',
    },
    {
      selettore: '.card textarea',
      titolo: 'I testi fissi',
      testo: 'Premessa, avvertenza, regime IVA e saluti finali: sono le parti del documento uguali per tutti i preventivi. Si scrivono una volta e valgono da lì in poi; la riga dell\'IVA, se lasciata vuota, non compare.',
    },
    {
      hash: '#/trasporti/preventivi',
      selettore: '.tour-fab',
      titolo: 'Tour completato',
      testo: 'Puoi rivedere questo tour quando vuoi cliccando su questo pulsante. Ogni sezione del portale ha il suo.',
    },
  ];
  if (!lettore) return tutti.map(({ scrive, perLettore, ...p }) => p);
  return tutti.filter(p => !p.scrive).map(({ scrive, perLettore, ...p }) => ({ ...p, ...perLettore }));
}
