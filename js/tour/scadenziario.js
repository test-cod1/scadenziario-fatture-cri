// ============================================================
//  Passi del tour guidato della sezione SCADENZIARIO.
//  Il motore (tooltip, evidenziazione, navigazione fra le pagine) sta in
//  js/lib/tour.js ed è condiviso: qui c'è solo il copione, cioè dove andare,
//  cosa evidenziare e cosa raccontare. Ogni sezione ha il suo file in
//  js/tour/, dichiarato in js/sezioni.js.
//
//  Lo scadenziario ha DUE tour, uno per parte: le fatture passive (quelle
//  che paghiamo) e le fatture attive (quelle che incassiamo). Sono due
//  lavori diversi, spesso fatti da persone diverse, e il tour unico che
//  passava dall'una all'altra a metà strada era lungo e confondeva. Il
//  pulsante 🎓 avvia quello della parte in cui ci si trova.
// ============================================================

function isAdmin(ctx) { return ctx.user?.ruolo === 'admin'; }
// Sola visualizzazione: i pulsanti che scrivono sono nascosti, quindi i
// passi non devono raccontarli né puntarli.
function isLettore(ctx) { return ctx.user?.ruolo === 'lettore'; }

// Parte dello scadenziario in cui si trova l'utente, letta dall'indirizzo
// (o da ctx.hash, che usano le prove). Fuori dal browser non c'è `location`
// e si sceglie, come all'ingresso della sezione, le passive.
function parteCorrente(ctx) {
  const hash = ctx.hash ?? (typeof location !== 'undefined' ? location.hash : '');
  return /^#\/scadenziario\/attive(\/|$)/.test(hash) ? 'attive' : 'passive';
}

export function passi(ctx) {
  return parteCorrente(ctx) === 'attive' ? passiAttive(ctx) : passiPassive(ctx);
}

// Le Impostazioni valgono per entrambe le parti e le vede solo l'admin.
function passoImpostazioni() {
  return {
    hash: '#/scadenziario/impostazioni',
    selettore: '.page-head h1',
    titolo: 'Impostazioni',
    testo: 'Visibile solo agli amministratori dello scadenziario: qui imposti la scadenza predefinita per le fatture che non ne hanno una e consulti il registro di tutte le modifiche, sia delle passive sia delle attive. Gli utenti e i loro permessi si gestiscono invece in «Utenti e autorizzazioni».',
  };
}

// ------------------------------------------------------------
//  FATTURE PASSIVE — le fatture dei fornitori, che paghiamo noi
// ------------------------------------------------------------
export function passiPassive(ctx) {
  const admin = isAdmin(ctx);
  const lettore = isLettore(ctx);
  const passi = [
    {
      hash: '#/scadenziario/passive/fatture',
      titolo: 'Tour delle Fatture Passive',
      testo: 'Un giro tra le funzioni delle Fatture Passive: le fatture ricevute dai fornitori, che il Comitato deve pagare. Per le fatture emesse ai clienti c\'è un tour a parte: passa a «Fatture Attive» e premi di nuovo 🎓. Usa «Avanti» per proseguire o «Salta tour» per chiudere.',
    },
    {
      selettore: '.section-switch',
      titolo: 'Passive e Attive',
      testo: 'Lo scadenziario ha due parti con dati separati: «Fatture Passive» (quelle che paghiamo) e «Fatture Attive» (quelle che incassiamo). Si passa dall\'una all\'altra con questi due pulsanti.',
    },
    {
      selettore: '#alert-zone > *',
      titolo: 'Avvisi',
      testo: 'In cima trovi quante fatture sono già scadute e non pagate e quante scadono nei prossimi 7 giorni.',
    },
    {
      selettore: '#stats',
      titolo: 'La situazione a colpo d\'occhio',
      testo: 'Quanto resta da pagare, quanto è già scaduto, quanto è stato pagato questo mese e quest\'anno. Ogni card è cliccabile e filtra la tabella su quelle fatture. L\'interruttore «Biscione» sulle prime due card include o esclude dal totale le fatture de Il Biscione.',
    },
    {
      selettore: '.page-head .actions',
      titolo: lettore ? 'Esportare' : 'Aggiungere ed esportare',
      testo: lettore
        ? 'Da qui esporti in Excel o in PDF l\'elenco così come lo stai filtrando.'
        : 'Da qui inserisci una fattura a mano, la carichi da PDF o XML (i dati si leggono da soli, ritenuta d\'acconto compresa; puoi anche trascinare i file sulla pagina), registri una nota di credito o esporti l\'elenco filtrato in Excel o PDF.',
    },
    {
      selettore: '.toolbar',
      titolo: 'Cerca e filtra',
      testo: 'Cerca per fornitore, numero fattura o note, oppure filtra per stato, intervallo di scadenza e importo. «Azzera filtri» riporta l\'elenco completo.',
    },
    {
      selettore: '#tbl-zone',
      titolo: 'L\'elenco delle fatture',
      testo: lettore
        ? 'Ci sono le fatture dell\'anno e quelle ancora da pagare degli anni prima. Clicca su una riga per consultare la fattura con pagamenti e note di credito; i titoli delle colonne ordinano l\'elenco. Il segno RA indica una fattura con ritenuta d\'acconto.'
        : admin
        ? 'Ci sono le fatture dell\'anno e quelle ancora da pagare degli anni prima. Clicca su una riga (o sulla matita) per aprire e modificare la fattura, oppure sul suo stato per registrare subito un pagamento. I titoli delle colonne ordinano l\'elenco; il segno RA indica una fattura con ritenuta d\'acconto.'
        : 'Ci sono le fatture dell\'anno e quelle ancora da pagare degli anni prima. Clicca su una riga per aprire la fattura, oppure sul suo stato per registrare un pagamento o proporlo a un amministratore. I titoli delle colonne ordinano l\'elenco; il segno RA indica una fattura con ritenuta d\'acconto.',
    },
    {
      selettore: '#tbl-zone thead .sel-fattura',
      titolo: 'Più fatture insieme',
      testo: lettore
        ? 'Con le caselle a sinistra spunti più fatture: in basso compare quanto resta da pagare in totale, con «Copia importo» per incollarlo dove serve.'
        : `Con le caselle a sinistra spunti più fatture da pagare: in basso compare il totale, con «Copia importo» per incollarlo nel bonifico e «Segna come pagate» per ${admin ? 'registrare' : 'registrare o proporre'} il pagamento di tutte in un colpo solo.`,
    },
    {
      selettore: '#archivio',
      titolo: 'Archivio',
      testo: 'Le fatture chiuse (pagate o stornate) degli anni precedenti non restano nell\'elenco: le trovi qui, aprendo questo pannello.',
    },
    {
      hash: '#/scadenziario/passive/proposte',
      selettore: '.nav a[data-nav="proposte"]',
      titolo: 'Proposte di pagamento',
      testo: admin
        ? 'Qui arrivano le proposte di pagamento degli operatori: confermale quando esegui davvero il pagamento, oppure rifiutale. Una proposta confermata registra il pagamento sulla fattura.'
        : lettore
        ? 'Qui vedi le proposte di pagamento inviate dagli operatori agli amministratori, con chi le ha fatte e se sono in attesa, confermate o rifiutate.'
        : 'Qui segui le proposte di pagamento che hai inviato agli amministratori e il loro stato: in attesa, confermata o rifiutata.',
    },
    {
      hash: '#/scadenziario/passive/ritenute',
      selettore: '.nav a[data-nav="ritenute"]',
      titolo: 'Ritenute d\'acconto',
      testo: admin
        ? 'Le ritenute trattenute ai professionisti, raggruppate per mese di pagamento: ogni mese è un F24 da versare entro il 16 del mese dopo. Quando l\'hai versato, segnalo qui con data e importo. In fondo trovi le fatture vecchie che citano una ritenuta nelle note, da sistemare con un clic.'
        : 'Le ritenute trattenute ai professionisti, raggruppate per mese di pagamento, con la scadenza dell\'F24 (il 16 del mese dopo) e se è già stato versato.',
    },
    {
      hash: '#/scadenziario/passive/report',
      selettore: '.nav a[data-nav="report"]',
      titolo: 'Report fornitori',
      testo: 'Fatturato, pagato, da pagare e tempo medio di pagamento nel periodo che scegli, la spesa per fornitore e il grafico mese per mese, con l\'esportazione in Excel. Cliccando un fornitore torni all\'elenco con le sole sue fatture, anche se il nome è scritto in modi diversi.',
    },
  ];
  if (admin) passi.push(passoImpostazioni());
  passi.push({
    hash: '#/scadenziario/passive/fatture',
    selettore: '.tour-fab',
    titolo: 'Tour completato',
    testo: 'Puoi rivedere questo tour quando vuoi da questo pulsante. Dalle Fatture Attive lo stesso pulsante avvia il tour degli incassi.',
  });
  return passi;
}

// ------------------------------------------------------------
//  FATTURE ATTIVE — le fatture emesse ai clienti, che incassiamo
// ------------------------------------------------------------
export function passiAttive(ctx) {
  const admin = isAdmin(ctx);
  const lettore = isLettore(ctx);
  const passi = [
    {
      hash: '#/scadenziario/attive/fatture',
      titolo: 'Tour delle Fatture Attive',
      testo: 'Un giro tra le funzioni delle Fatture Attive: le fatture emesse dal Comitato ai clienti, da incassare. Per le fatture dei fornitori c\'è un tour a parte: passa a «Fatture Passive» e premi di nuovo 🎓. Usa «Avanti» per proseguire o «Salta tour» per chiudere.',
    },
    {
      selettore: '.section-switch button[data-sotto="attive"]',
      titolo: 'Sei nelle Fatture Attive',
      testo: 'I dati delle attive sono separati da quelli delle passive: niente di quello che registri qui compare dall\'altra parte. Con i due pulsanti passi dall\'una all\'altra.',
    },
    {
      selettore: '#alert-zone > *',
      titolo: 'Incassi in ritardo',
      testo: 'Qui vedi quante fatture sono state emesse da oltre 60 giorni e non sono ancora state incassate: sono quelle da sollecitare.',
    },
    {
      selettore: '#stats',
      titolo: 'Da incassare e incassato',
      testo: 'Quanto c\'è ancora da incassare e quanto è stato incassato questo mese e quest\'anno. Le card «Da incassare» e «Incassato questo mese» sono cliccabili: filtrano subito la tabella su quelle fatture.',
    },
    {
      selettore: '.page-head .actions',
      titolo: lettore ? 'Esportare' : 'Aggiungere ed esportare',
      testo: lettore
        ? 'Da qui esporti in Excel o in PDF l\'elenco così come lo stai filtrando.'
        : 'Da qui inserisci a mano una fattura emessa, la carichi da PDF o XML (i dati si leggono da soli; puoi anche trascinare i file sulla pagina), registri una nota di credito o esporti l\'elenco filtrato in Excel o PDF.',
    },
    {
      selettore: '.toolbar',
      titolo: 'Cerca e filtra',
      testo: 'Cerca per cliente, numero fattura o note, oppure filtra per stato, data della fattura e importo. «Azzera filtri» riporta l\'elenco completo.',
    },
    {
      selettore: '#tbl-zone',
      titolo: 'Incassi, solleciti e note',
      testo: lettore
        ? 'Ogni riga parte dal numero della fattura e mostra cliente, stato dell\'incasso, quanto resta, l\'ultimo sollecito e le note. Clicca su una riga per consultare la fattura; i titoli delle colonne ordinano l\'elenco.'
        : 'Ogni riga parte dal numero della fattura. Clicca sullo stato per registrare un incasso (il metodo proposto è il bonifico), su «Sollecito» per segnare la data dell\'ultimo sollecito inviato al cliente e su «Note» per scrivere un appunto senza aprire la fattura. Il resto della riga, o la matita, apre la fattura intera.',
    },
    {
      selettore: '#archivio',
      titolo: 'Archivio',
      testo: 'Le fatture chiuse (incassate o stornate) degli anni precedenti non restano nell\'elenco: le trovi qui, aprendo questo pannello.',
    },
    {
      hash: '#/scadenziario/attive/report',
      selettore: '.nav a[data-nav="report"]',
      titolo: 'Report clienti',
      testo: 'Fatturato, incassato, da incassare e tempo medio di incasso nel periodo che scegli, il fatturato per cliente e il grafico mese per mese, con l\'esportazione in Excel. Cliccando un cliente torni all\'elenco con le sole sue fatture.',
    },
    {
      hash: '#/scadenziario/attive/clienti',
      selettore: '.nav a[data-nav="clienti"]',
      titolo: 'Clienti',
      testo: admin
        ? 'Lo stesso cliente a volte è scritto in modi diversi sulle fatture, e i conti per cliente si spezzano. Qui vedi le grafie che sono probabilmente lo stesso ente e le unifichi: quelle identiche anche tutte insieme, le altre una per una. Unificare riscrive solo il nome: nessuna fattura viene spostata o cancellata.'
        : 'Lo stesso cliente a volte è scritto in modi diversi sulle fatture. Qui vedi tutte le grafie dei nomi e quelle che sembrano lo stesso ente: a unificarle è un amministratore.',
    },
  ];
  if (admin) passi.push(passoImpostazioni());
  passi.push({
    hash: '#/scadenziario/attive/fatture',
    selettore: '.tour-fab',
    titolo: 'Tour completato',
    testo: 'Puoi rivedere questo tour quando vuoi da questo pulsante. Dalle Fatture Passive lo stesso pulsante avvia il tour dei pagamenti.',
  });
  return passi;
}
