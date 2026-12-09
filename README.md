# Amministrazione CRI — Genova

Portale gestionale della CRI di Genova. Dopo il login si sceglie una **sezione** dalla home; ogni sezione è un gestionale a sé, con i suoi dati e i suoi permessi, e si entra solo dove si è autorizzati:

| Sezione | Stato |
|---|---|
| **Scadenziario** | attiva (è il contenuto storico di questo progetto, descritto qui sotto) |
| **Formazione Esterna** | attiva: il gestionale dei corsi erogati ad aziende ed enti — preventivi in PDF e Word sulla carta intestata, registro dei corsi effettuati con partecipanti ed esito, statistiche |
| **Trasporti lunghi** | attiva: preventivi per i trasporti sanitari fuori Genova (arrivata dal gestionale `preventivo-trasporti`, assorbita qui il 01/09/2026) |
| **Assistenze sanitarie** | attiva: generatore di preventivi per le assistenze a eventi, con uscita in PDF e Word sulla carta intestata |
| **Straordinari** | attiva: registro delle ore in più richieste ai dipendenti dalla centrale operativa |
| **Direttore** | attiva: gli impegni della direzione, ordinati per urgenza, importanza e scadenza |
| **Analisi** | attiva: i centri di costo — entrate e uscite della singola attività, registrate nella sezione e staccate dallo scadenziario |
| **Patenti** | attiva: le richieste di emissione o rinnovo delle patenti CRI che i volontari mandano da un modulo pubblico, con le domande e risposte |
| **Progetto Sturline** | attiva: le idee per il recupero delle due ville di Via Sturla — primi contatti, fonti di sostegno, fondazioni, aziende, istituzioni, stampa e idee per la raccolta — da consultare e cercare. I contenuti stanno in [`js/sturline/dati.js`](js/sturline/dati.js); serve [`patch-2026-11-16-sturline.sql`](supabase/patch-2026-11-16-sturline.sql) per poter abilitare gli utenti |
| **Procedure** | attiva: il manuale delle procedure del Comitato, diviso in card e sottocard come la home (es. Mezzi → Messa in pista). Ogni procedura è una to do list di passaggi da spuntare, con chi e quando, ricerca e stampa. Servono [`patch-2026-11-28-procedure.sql`](supabase/patch-2026-11-28-procedure.sql) e poi [`patch-2026-11-28-procedure-card.sql`](supabase/patch-2026-11-28-procedure-card.sql) |
| **Gestione Sturline** | attiva: l'accoglienza nelle ville di Via Sturla delle famiglie seguite dal Gaslini — un **tabellone** con le stanze divise per villa e quattro settimane di prenotazioni (un clic su una casella libera prenota), l'elenco delle prenotazioni con la **lista d'attesa** (famiglie ancora senza stanza), la scheda con le stanze libere per le date scelte e **le stanze** con letti e stanze ferme (le cambia l'admin della sezione). La partenza può restare vuota (fino a nuovo avviso); due famiglie nella stessa stanza negli stessi giorni le ferma il database. Id di sezione `accoglienza` (`sturline` è il Progetto Sturline). Serve [`patch-2026-12-09-gestione-sturline.sql`](supabase/patch-2026-12-09-gestione-sturline.sql), che carica anche le stanze |

I permessi hanno due livelli: il **ruolo di portale** (`super_admin`, che gestisce utenti e autorizzazioni di tutti, oppure `utente`) e il **ruolo di sezione** (`admin`, `operatore` oppure `lettore` — la **sola visualizzazione** —, uno per ogni sezione a cui si è abilitati). Vedi "Gestire gli utenti dall'app".

## Identita visiva (Manuale di comunicazione istituzionale CRI)

Il portale segue il Manuale CRI. Le regole che valgono ovunque:

- **Un solo rosso**, in due valori per destinazione: `--cri-red` **#EE0000** a schermo e `--cri-red-print` **#CC0000** (Pantone 485) in stampa, applicato da una `@media print` in fondo a [`css/styles.css`](css/styles.css). Gli errori usano lo stesso rosso: non ne esiste un secondo.
- **Arial** come unico font, a schermo e nei documenti. Nessun webfont, nessun `@font-face`.
- **Marchio testuale per esteso**: «Croce Rossa Italiana — Comitato di Genova». Non si abbrevia. «Amministrazione» e il nome dello strumento, non del marchio.
- **Ombre appena percettibili** (`--shadow-card`), **nessun gradiente**, fuoco sempre visibile da tastiera. Gli **angoli restano stondati** come prima dell audit: `--radius` 14px per riquadri e card, 10px per pulsanti e voci di menu, pillole per i chip. L audit chiedeva di portarli fra 0 e 4px (rilievo M5) ed e la seconda deroga voluta, insieme alle card della home.
- **L emblema non si ridisegna**: si usano solo gli asset ufficiali del Comitato.

**Due deroghe volute: le forme.** Gli angoli stondati e le card colorate della home sono stati riportati com erano dopo aver visto il risultato conforme. Il portale si usa tutti i giorni e chi lo usa li ha voluti indietro: i rilievi M3 e M5 restano aperti di proposito.

**Le card della home.** L audit chiedeva (rilievo M3) di togliere i sei colori di sezione e di rendere tutte le card uguali, con fondo chiaro e un filo rosso. La versione conforme e stata fatta e poi ritirata su richiesta: la home torna alle card monocrome a tutto campo, una per sezione, col loro colore e il sollevamento in hover. E una scelta di chi usa il portale tutti i giorni, non una svista — chi riprende in mano l audit sappia che quel punto resta aperto di proposito.

## Sezione Scadenziario

Inserimento manuale o automatico delle fatture (PDF via AI Gemini, XML fattura elettronica letto direttamente), pagamenti/acconti, alert scadenze, ricerca e filtri, export Excel/PDF, registro modifiche per gli admin.

Si divide a sua volta in due parti indipendenti, selezionabili come due schede dalla barra laterale:
- **Fatture Passive**: fatture ricevute dai fornitori (quando *noi* paghiamo).
- **Fatture Attive**: fatture emesse ai clienti (quando *veniamo pagati*) — stesse funzionalità delle passive (inserimento manuale o da PDF/XML, incassi/acconti, note di credito, export, registro modifiche), più un campo per segnare la data dell'ultimo sollecito di pagamento inviato al cliente.

Le due sezioni hanno tabelle, dati e permessi separati: nulla di quanto inserito in una compare nell'altra.

### Ritenute d'acconto (solo sulle passive)

Quando paghiamo un professionista tratteniamo la ritenuta d'acconto e la versiamo noi con l'F24, **entro il 16 del mese dopo quello del pagamento** (non della fattura). Per questo:

- nella scheda della fattura c'è la casella **«Con ritenuta d'acconto»**, con importo e codice tributo (1040 di norma, 1038 per le provvigioni). L'importo della fattura resta il **netto da pagare**, come prima. La lettura dall'XML compila la casella da sola dal blocco `DatiRitenuta` (solo RT01/RT02: i contributi INPS/ENASARCO trattenuti si versano altrove); la lettura con l'AI pure. Nell'elenco le fatture con ritenuta hanno il segno **RA**;
- **Fatture Passive → Ritenute** raggruppa le ritenute per mese di pagamento: per ogni mese le fatture pagate, la quota di ritenuta di ciascun pagamento (pagata a rate, la ritenuta matura in proporzione, e l'ultima rata chiude il conto al centesimo), i totali per codice tributo, la scadenza (il 16, spostato al primo giorno lavorativo; il 20 agosto per i pagamenti di luglio) e se è già stato versato. L'admin segna il versamento con data e importo; se poi i pagamenti del mese cambiano, la pagina avvisa che il versato non torna più;
- in fondo alla pagina, le fatture registrate prima del campo che citano una ritenuta nelle note, da segnare con un clic.

I conti stanno in [`js/lib/ritenute.js`](js/lib/ritenute.js), fissati da [`test/ritenute.prove.mjs`](test/ritenute.prove.mjs). Serve la patch [`supabase/patch-2026-11-09-ritenute.sql`](supabase/patch-2026-11-09-ritenute.sql), **da eseguire prima di pubblicare** questa versione: senza, il salvataggio delle fatture fallisce perché le colonne nuove non esistono.

### Clienti (solo sulle attive)

Il nome del cliente è un campo di testo libero, e va bene così: una fattura si registra col documento in mano, non scegliendo da un'anagrafica che qualcuno deve tenere aggiornata. Il prezzo di quella libertà è che in tre anni e in quattro mani lo stesso ente finisce scritto in tre modi — «FONDAZIONE L'ANCORA ONLUS», «FONDAZIONE L'ANCORA ETS», «FONDAZIONE L'ANCORA» — e **ogni conto per cliente si spezza in tre**. Il più falsato è quello che serve di più, la concentrazione del fatturato: due clienti da 50 al posto di uno da 100 fanno sembrare il Comitato meno dipendente di quanto è.

**Fatture Attive → Clienti** è il posto dove quel prezzo si paga tutto insieme, una volta ogni tanto. Mostra le grafie che con ogni probabilità sono lo stesso ente e le riscrive uguali. Le regole sono tre, e ognuna dice di sé quanto è sicura (stanno in [`js/lib/nomiClienti.js`](js/lib/nomiClienti.js), fissate da [`test/nomi-clienti.prove.mjs`](test/nomi-clienti.prove.mjs)):

| | quando scatta | esempio |
|---|---|---|
| **identico** | stesso nome a meno di maiuscole e spazi | `cooperativa SAN CARLO ONLUS SCS` / `COOPERATIVA SAN CARLO ONLUS SCS` |
| **probabile** | stesso nome togliendo punteggiatura, spazi e forma giuridica (SRL, ONLUS, ETS, ODV…) | `FONDAZIONE L'ANCORA ONLUS` / `… ETS`, `PETERCOM S.R.L.` / `PETERCOM SRL`, `ATS 35` / `ATS35` |
| **da vedere** | un nome è l'inizio dell'altro | `PORTO ANTICO` / `PORTO ANTICO DI GENOVA`, `COMUNE DI GENOVA ATS 41` / `… ATS 41 V MUNICIPIO VALPOLCEVERA` |

Solo i gruppi **identici** si spuntano in blocco. Quelli «da vedere» restano uno per uno, con scritto accanto il dubbio: possono essere lo stesso ufficio scritto due volte oppure due centri di spesa distinti, e **il rischio non è simmetrico** — due clienti lasciati separati per sbaglio si correggono in qualsiasi momento, due uniti per sbaglio non si separano più, perché le fatture hanno perso la grafia che li distingueva. Per lo stesso motivo il modulo non accosta mai due nomi per somiglianza: «ATS 41» e «ATS 47» restano due clienti.

Un gruppo porta la certezza del **legame più debole** che lo tiene insieme: tre grafie unite da un «identico» e un «da vedere» sono un gruppo da vedere. La grafia proposta è quella già usata di più (a pari uso, la più completa), ma si può scrivere qualsiasi altra, e il pulsante ↑ accanto a ogni variante la promuove a nome del gruppo. In fondo c'è l'elenco completo dei clienti, con la matita per rinominarne uno solo: serve per un refuso che nessuna regola può riconoscere come tale, e per fondere a mano due grafie che le tre regole non hanno accostato (scrivendo il nome di un cliente che esiste già — la pagina avvisa che sta per fondere, non per rinominare).

Unificare **non sposta, non unisce e non cancella nessuna fattura**: riscrive un campo di testo, una grafia alla volta, e il trigger di audit conserva il *prima* di ogni riga — dal registro modifiche si vede sempre com'era scritta. La pagina è in sola lettura per chi non è admin dello scadenziario. Non serve nessuna patch al database.

### Allineare l'archivio al registro di fatturazione

Il registro delle fatture emesse esce dal gestionale di fatturazione come stampa, e ogni tanto lo si riversa qui. Riversarlo di nuovo da capo creerebbe un doppione per ogni fattura già presente, quindi l'operazione non è un import ma un **allineamento**: si tiene quello che c'è, si corregge quello che è cambiato, si inserisce solo quello che manca.

Si fa da riga di comando, e lo stesso comando fa sia il controllo sia l'applicazione:

```
npm run backup                                              # prima la copia di sicurezza
npm run allinea-attive -- backup/dati-supabase/registro-<data>.csv      # dice solo che cosa farebbe
npm run allinea-attive -- backup/dati-supabase/registro-<data>.csv --applica
```

Il registro è un CSV con intestazione e colonne separate da punto e virgola — *N. fattura ; Data (gg/mm/aaaa) ; Cliente ; Totale documento ; Incassata il* — riconosciute **dal nome e non dalla posizione**, perché un registro con una colonna in più o in ordine diverso è la cosa più probabile che succeda al prossimo riversamento, e contarle a dita farebbe leggere l'importo dalla casella sbagliata. L'ultima colonna è facoltativa: dov'è valorizzata, la fattura risulta incassata **per intero** a quella data, ma solo se non ha già un incasso registrato a mano — quello il registro non lo tocca, perché conosce una data sola e l'importo pieno e ne sa meno di chi l'ha scritto guardando l'estratto conto. Una riga finale di totali viene ignorata. È **lo stesso file che si rilegge a occhio** prima di eseguire: se lo strumento leggesse un formato suo, quello che si è controllato e quello che viene applicato sarebbero due cose diverse. Il nome va passato sempre, senza un valore di ripiego, perché un percorso predefinito farebbe riversare il registro della volta prima a chi si dimentica l'argomento. Serve la service role key in `.dev.vars`, come per `npm run backup`, e senza `--applica` non scrive niente. Il codice sta in [`tools/allinea-fatture-attive.mjs`](tools/allinea-fatture-attive.mjs), le regole in [`tools/allineamento.mjs`](tools/allineamento.mjs).

La chiave con cui si riconosce una fattura è **numero + anno**, non numero + data: in un registro di vendita il numero non si ripete dentro l'anno, mentre le date già in archivio non sono affidabili (la fattura n. 1 risultava al 28/01/2026 e il registro la dà al 14/01/2026). Cercandole per data sarebbero risultate tutte mancanti, e le avremmo inserite una seconda volta — cioè proprio il doppione da evitare.

Tre cose che lo script **non** fa, di proposito:
- non cancella una riga che ha una storia sua (incassi, note di credito): fra due doppioni ne resta uno solo se l'altro è vuoto, altrimenti il doppione resta segnalato e lo si decide dall'app, perché unire due storie è una decisione;
- non abbassa l'importo di una fattura sotto quanto vi risulta già incassato o stornato: lì c'è un errore da capire, e correggerlo di nascosto lo nasconderebbe;
- non cancella le fatture che stanno in archivio e non nel registro — i numeri mancanti nella serie (annullate, o diventate note di credito) e gli errori di numerazione. Il primo file le elenca sotto «DA CONTROLLARE».

**Le note di credito non sono comprese, ed è voluto.** La stampa del registro le contiene insieme alle fatture, nella stessa numerazione (nel registro al 21/09/2026 sono 13 su 245 documenti), ma non sono fatture: nel portale sono una testata più una riga per ogni fattura stornata, e per collegarle bisogna sapere *quale* fattura stornano. Quel riferimento sulla stampa è testo libero — «a storno totale della fattura 47», «storno totale in riferimento alla Fatt.n.143 NSO n.309 del 25/05 creato erroneamente», e in un caso non c'è affatto — e in più un terzo di esse storna fatture dell'**anno precedente**, che in questo archivio non ci sono. Dedurlo automaticamente vorrebbe dire indovinare su quale fattura scaricare qualche migliaio di euro. Si registrano dall'app, una per una, con l'elenco in `backup/dati-supabase/note-credito-attive-2026-da-registrare.csv` (fuori dal repository: contiene dati reali di clienti e importi) accanto: numero, data, cliente, importo e la causale così com'è scritta sul documento.

Attenzione anche a un tranello dell'estrazione, se un domani il registro si rileggerà da un PDF: le note di credito hanno un'**intestazione diversa** («Nota di credito N.» invece di «Fattura N.»), e un estrattore che cerca solo la seconda non le salta — se le mangia, perché il loro totale finisce assegnato alla fattura che le precede. È successo alla prima estrazione di questo registro, e ha prodotto dieci importi sbagliati, tutti credibilissimi.

Gli script sono **rieseguibili**: dalla seconda volta non trovano più niente da fare. Ogni riga toccata finisce nel registro modifiche. La tabella di appoggio si elimina a mano dopo il commit (l'ultima riga del file 2 dice come).

## Sezione Formazione Esterna

Il gestionale dei **corsi che il Comitato eroga alle aziende** — dal preventivo al corso tenuto, fino alle statistiche: primo soccorso per i lavoratori designati (gruppo A e gruppo B/C, con i rispettivi aggiornamenti), BLSD e retraining BLSD. Sostituisce la lettera scritta a mano ogni volta, dove i prezzi erano righe discorsive senza somma e mancavano il numero dei discenti, la validità dell'offerta e la riga sull'IVA.

Si compila il destinatario, si scelgono i corsi dal catalogo e per ognuno si indicano **quante persone** e **a che prezzo**. I prezzi sono due, come si è sempre scritto nei preventivi del Comitato: il **listino** e il **prezzo riservato** a quel cliente. Nel documento il listino compare solo dove è più alto, così la formula «euro 60 a discente, per Voi euro 55» resta leggibile senza diventare una colonna che ripete l'altra. Il numero di discenti può anche restare vuoto: in quel caso il corso compare col prezzo a persona e senza totale, che è come si quota quando l'azienda non sa ancora quanti manderà.

Il **catalogo dei corsi** si configura in Impostazioni: per ogni corso denominazione, durata, prezzo di listino, sigla (serve solo a proporre l'oggetto: «PREVENTIVO CORSI BLSD») e **attestazione rilasciata** — che cambia da corso a corso, l'attestato triennale del primo soccorso non è l'autorizzazione all'uso del DAE, e nel documento diventa un elenco sotto la tabella. Dentro il singolo preventivo tutto resta modificabile, e la modifica vale solo per quel preventivo: un preventivo già inviato continua a mostrare i corsi e i prezzi con cui è stato fatto anche se il catalogo cambia. C'è anche il pulsante per una riga **fuori catalogo**, per il corso chiesto una volta sola.

Tre cose si decidono preventivo per preventivo:

- il **numero di protocollo**, che si scrive a mano quando serve (la numerazione la tiene il registro del Comitato, non l'app) e allora compare come «Prot. n. …» sopra la data;
- la **sede**: presso di noi oppure presso il committente. Nel secondo caso si scrive l'indirizzo — che finisce nella frase del documento — e si può aggiungere una **maggiorazione per la trasferta**, che entra nel totale come riga a sé. La cifra proposta si imposta in Impostazioni, e nel preventivo si cambia o si azzera;
- l'**IVA**: nessuna indicazione (come i preventivi scritti finora), esente ai sensi dell'art. 10, oppure soggetta al 22% — e in quel caso il documento mostra imponibile, IVA e totale. Le due frasi si scrivono in Impostazioni.

Ci sono poi i due **sconti** sull'intero pacchetto, percentuale e valore assoluto, che funzionano come nelle assistenze (la percentuale sul totale, l'importo fisso su quello che resta) e sono un'altra cosa rispetto al prezzo riservato del singolo corso. L'IVA, quando c'è, si calcola dopo gli sconti.

L'editor è diviso in **cinque passi numerati** nell'ordine in cui si scrive: a chi va, quali corsi, dove, IVA e sconti, e infine il documento (oggetto, protocollo, data, stato, note) — l'oggetto sta in fondo perché lo propongono i corsi scelti. I corsi del catalogo sono **riquadri da cliccare**, con durata e prezzo in vista, e il segno ✓ dice quali sono già nel preventivo; ogni riga mostra in vista discenti, listino, prezzo riservato e totale, con durata e attestazione in un pannello sotto. Finché il prezzo riservato è uguale al listino, correggere il listino si porta dietro anche quello. A destra, sotto il totale, il riquadro **«Prima di inviarlo»** spunta quello che c'è e segnala quello che manca (committente, corsi, prezzi a zero, discenti da definire, indirizzo della sede). Accanto al titolo si vede se ci sono **modifiche non salvate**, e Ctrl+S salva.

Nell'elenco i quattro riquadri in testa sono anche **filtri**: bozze, inviati in attesa di risposta, confermati e **da ricontattare**. Un inviato mostra da quanti giorni aspetta risposta, e quando supera la validità dell'offerta — letta dalla frase in Impostazioni, «valido 60 giorni…» — è segnato come **offerta scaduta**. Si cambia stato con un clic, si cerca anche **per nome del corso** o per referente («chi ci ha chiesto il BLSD?») e si **duplica** un preventivo. Il duplicato nasce come bozza con la data di oggi e **senza protocollo**, che è il numero di quel documento e non va ereditato.

**Da ricontattare** sono i preventivi confermati il cui attestato sta per scadere: ogni corso del catalogo ha un campo **«Rinnovo ogni (anni)»** — 3 per il primo soccorso (D.M. 388/2003), vuoto per il BLSD finché non lo si imposta, perché la cadenza dipende dalla delibera regionale. L'azienda compare quattro mesi prima della scadenza, contata dalla data del preventivo, e resta in elenco fino a un anno dopo; sparisce appena ha un preventivo più recente. Il pulsante **«Prepara rinnovo»** duplica il preventivo tenendo l'oggetto com'era. Le regole sono in [`js/formazione/calc.js`](js/formazione/calc.js) (`daRicontattare`), fissate da [`test/preventivi.prove.mjs`](test/preventivi.prove.mjs). Non serve nessuna patch al database: la cadenza vive nel JSON del catalogo e delle righe.

I committenti si tengono in una **rubrica** (voce `Rubrica committenti`) che si riempie mentre si lavora, con `Salva in rubrica` dall'editor; per compilare il destinatario in un colpo solo basta iniziare a scrivere il nome dell'azienda — la rubrica viene suggerita — oppure usare `Scegli dalla rubrica`. Anche qui i dati restano copiati dentro il preventivo.

Il preventivo esce in **PDF** (stampa del browser) e in **Word (.docx)**, con lo stesso contenuto e la stessa impaginazione delle assistenze sanitarie: la carta intestata, la resa in Word e quella di stampa sono ora codice condiviso (`js/lib/carta.js`, `js/lib/docxBlocchi.js`, `js/lib/stampaBlocchi.js`), quindi sostituendo il `.dotx` cambiano insieme i documenti di tutte e due le sezioni.

### Il registro dei corsi effettuati

Un preventivo dice che cosa si è **proposto**; il registro (voce `Corsi`) dice che cosa si è **fatto**. Una riga è un'edizione di un corso: il corso, le date di inizio e fine, la sede, i docenti, i partecipanti e lo stato — *programmato*, *svolto* o *annullato*. Quindici discenti confermati possono diventare due edizioni con dodici presenti, ed è il secondo numero quello che conta per le statistiche e per i rinnovi.

- **Da un preventivo confermato** il pulsante `📅 Pianifica` (nell'elenco, nell'editor, o nell'avviso che compare appena si conferma) crea un corso *da fissare* per ogni riga, tutti in una richiesta sola. L'importo di ciascuno è la sua parte di quanto il cliente paga **IVA esclusa**: sconti e trasferta si ripartiscono in proporzione alle righe, e la somma torna al centesimo col preventivo. Se il preventivo ha già i suoi corsi, il pulsante porta a quelli invece di crearne altri.
- **Un corso si crea anche da solo** (`Nuovo corso`): quello aperto ai privati, senza committente, o quello da registrare a posteriori.
- **I partecipanti** sono facoltativi: senza elenco vale il numero di discenti scritto a mano. Si aggiungono uno per uno oppure **incollando un elenco** da Excel (colonne cognome, nome, codice fiscale) o da una mail («Rossi Mario RSSMRA80A01D969X»): il codice fiscale si riconosce dalla forma, le particelle dei cognomi («De Luca», «Della Valle») restano attaccate, e un codice fiscale già in elenco non si aggiunge due volte. Per ognuno si segna l'esito — idoneo, non idoneo, assente — e gli assenti non contano fra le persone formate. L'elenco si scarica in Excel.
- **Il foglio presenze** esce sulla carta intestata, con i dati del corso e una riga per persona con lo spazio per la firma (righe vuote se l'elenco non c'è).
- **L'elenco** mette in testa quello che chiede un'azione: i corsi **già passati ma ancora «programmati»** — tenuti, ma senza presenze né esito registrati, e quindi fuori dalle statistiche —, poi quelli **da fissare**, poi il calendario e l'archivio. Si cerca anche per docente o per nome di un partecipante.

Un corso segnato **svolto** fa partire il conto del **rinnovo** dalla sua data di fine, al posto della data del preventivo. Un corso non si può segnare svolto senza data: sparirebbe dalle statistiche di ogni anno.

### Le statistiche

La voce `Statistiche` conta i soli corsi **svolti**, per anno solare sulla data di inizio (o per tutti gli anni): corsi, persone formate, ore di formazione (ore × persone, più le ore d'aula), ricavi IVA esclusa e percentuale di idonei — calcolata solo sui corsi con l'elenco nominativo, dove l'esito è registrato. I primi numeri si confrontano con l'anno prima. Sotto: le persone formate mese per mese, il dettaglio **per tipo di corso**, **per committente** (con la quota dei ricavi), **per docente** (ore d'aula), dove si sono tenuti i corsi e l'andamento dei **preventivi** — inviati, confermati, annullati, in attesa, conversione e valore. La conversione si calcola sui preventivi che hanno avuto una risposta: quelli ancora in attesa non sono un no. In testa la pagina avvisa se qualche corso passato non è stato registrato come svolto, invece di mostrare numeri più bassi in silenzio. Il pulsante Excel scarica l'elenco dei corsi svolti del periodo.

I calcoli stanno in [`js/formazione/corsi.js`](js/formazione/corsi.js), fissati da [`test/corsi-formazione.prove.mjs`](test/corsi-formazione.prove.mjs).

**Richiede [`supabase/patch-2026-11-02-corsi-formazione.sql`](supabase/patch-2026-11-02-corsi-formazione.sql)**: crea la tabella `corsi_formazione` con le sue policy (lettura e scrittura per chi ha la sezione, cancellazione agli admin) e la aggancia al registro modifiche. Finché la patch non è eseguita, Corsi e Statistiche mostrano un avviso che lo dice, e i preventivi continuano a funzionare come prima.

La sezione ha il suo **tour guidato** (il pulsante 🎓): una venticinquina di passi che attraversano preventivi, editor, registro dei corsi, statistiche, rubrica e impostazioni: il copione sta in [`js/tour/formazione.js`](js/tour/formazione.js). Passa davvero dall'editor di un preventivo nuovo, ma non salva nulla.

Richiede [`supabase/patch-2026-09-06-formazione.sql`](supabase/patch-2026-09-06-formazione.sql). Il catalogo di partenza — i sei corsi del listino — lo crea l'app alla prima apertura delle Impostazioni, **con i prezzi a zero**: vanno impostati lì prima del primo preventivo, e finché un corso resta a zero l'editor lo segnala.

## Dati di fatturazione chiesti al cliente

Nei preventivi di **Formazione Esterna** e **Assistenze sanitarie** c'è un riquadro *Dati di fatturazione del cliente*. Con **🔗 Crea il link per il cliente** il portale genera un indirizzo da mandare al cliente (`…/dati-fatturazione.html#codice`), che apre un **modulo pubblico**, senza login: il cliente sceglie se è un'azienda, un ente pubblico o un privato e scrive da sé i dati per la fattura elettronica — denominazione, partita IVA e codice fiscale, sede legale, codice destinatario SDI o PEC; per la Pubblica Amministrazione codice univoco ufficio, CIG, CUP, split payment e riferimento della determina; email e referente dell'amministrazione. Il modulo parte da quello che il preventivo sa già, e controlla i dati mentre si compila (partita IVA e codice fiscale con la cifra di controllo, CAP, provincia, lunghezze di codice destinatario, CIG e CUP). Per inviare serve il consenso al trattamento dei dati.

- **Il link sta anche nel documento**: finché è valido, PDF e Word del preventivo — dall'editor come dall'elenco — riportano prima dei saluti la frase con l'indirizzo, così il cliente lo trova nel preventivo che riceve.
- **Quando il cliente risponde**, il riquadro mostra i dati ricevuti e l'elenco dei preventivi di formazione segna la riga con «📩 dati di fatturazione ricevuti». **⬆ Riporta nel destinatario** li copia in azienda, codice fiscale/P.IVA e indirizzo del preventivo (poi si salva). Se il cliente li corregge dopo, il riquadro lo dice.
- Il link vale **120 giorni** e il cliente può reinviare i dati per correggersi (vale l'ultimo invio, fino a 30 invii). **↻ Nuovo link** crea un codice nuovo e fa smettere di funzionare quello vecchio — se è finito alla persona sbagliata, o è scaduto.

**Sicurezza.** È l'unico punto del portale in cui scrive qualcuno che non ha un account, quindi è stretto apposta. Il codice è di 32 byte casuali e sta dopo il `#` dell'indirizzo: il browser non lo manda al server con la pagina, quindi non finisce nei log né nel Referer. L'endpoint [`/api/dati-fatturazione`](functions/api/dati-fatturazione.js) controlla la forma del codice prima di interrogare il database, risponde allo stesso modo a un codice inesistente, scaduto o revocato, mostra del preventivo solo servizio, oggetto, data e protocollo (non il totale né le righe), e scrive solo i dati di fatturazione della sua riga, dopo averli ricontrollati con le stesse regole del modulo ([`js/lib/datiFatturazione.mjs`](js/lib/datiFatturazione.mjs)). La tabella `dati_fatturazione` non ha policy per gli anonimi: la scrive il server con la service role key, e ogni invio finisce nel registro modifiche. Le prove sono in [`test/dati-fatturazione.prove.mjs`](test/dati-fatturazione.prove.mjs), con l'endpoint fatto girare su un database finto.

Richiede [`supabase/patch-2026-11-02-dati-fatturazione.sql`](supabase/patch-2026-11-02-dati-fatturazione.sql) e il secret `SUPABASE_SERVICE_ROLE_KEY` sul Worker (lo stesso di creazione utenti e bot Telegram). Senza la patch il riquadro dice che va eseguita, e i preventivi funzionano come prima. Il testo del consenso al trattamento è generico: va fatto rivedere a chi segue la privacy del Comitato.

## Sezione Patenti

Accompagna i volontari nella richiesta di emissione o rinnovo della **patente di servizio CRI**. La segreteria manda a tutti lo stesso link, `…/patenti.html` (pagina **🔗 Link per i volontari**), che apre un **modulo pubblico** senza login, a passaggi: ognuno è un cancello, e si va avanti solo dopo averlo superato. Sotto ogni passaggio ci sono **tutte le domande e risposte**, raggruppate e chiuse, con la ricerca che le filtra parola per parola ([`js/lib/faqPatenti.mjs`](js/lib/faqPatenti.mjs)).

1. nome e cognome;
2. **«Rinnova patente CRI»** oppure **«Ottieni nuova patente CRI»** (colonna `tipo`, [`patch-2026-11-07-patenti-tipo.sql`](supabase/patch-2026-11-07-patenti-tipo.sql));
3. la patente (1–8): per una nuova, con il percorso che ne segue — conversione diretta (1, 2, 3), con prova pratica (4, 6, 7, 8) o con esame (5); per il rinnovo, la visita medica di conferma;
4. una domanda per ciascun documento da caricare su Gaia (fototessera, patente civile e carta d'identità, fronte e retro; per il rinnovo la patente civile non si chiede) e, solo per il rinnovo, per la **foto della patente CRI in scadenza o scaduta** mandata a jacopo.ravaioli@liguria.cri.it (`FOTO_PATENTE_CRI`, salvata con gli altri in `documenti_gaia`), con due risposte: **«Sì»** oppure **«No, mi serve supporto»**. Si va avanti solo rispondendo a tutte e tre; con almeno un «No» la richiesta parte come **richiesta di supporto**, con i documenti mancanti. Per queste: un'email di avviso a `jacopo.ravaioli@liguria.cri.it` (cambiabile con il secret `PATENTI_EMAIL_SUPPORTO`; usa lo stesso servizio dei promemoria, `PROMEMORIA_MITTENTE` e `RESEND_API_KEY` o `BREVO_API_KEY`, e se non parte la richiesta resta salvata), un numero accanto a «Patenti» nel menu e un pallino di notifica sulla card Patenti in home finché qualcuno non le segna «In lavorazione», un filtro «Serve supporto» nelle Richieste. Nessuna colonna in più: è supporto una richiesta a cui manca un documento. Pallino, numero nel menu, riquadro e filtro «Serve supporto» contano le stesse righe, quelle ancora *Nuove* (`supportoDaGestire` in [`js/lib/patenti.mjs`](js/lib/patenti.mjs)): presa in mano, la richiesta esce da tutti e quattro e resta in «Da gestire» con il segno 🆘;
5. solo per le **patenti 5, 6, 7 e 8**, nuove o da rinnovare: il **test dei riflessi**, da prenotare chiamando il Comitato Regionale Liguria (010 256992), con un'immagine d'esempio ([`img/patenti/test-riflessi-esempio.webp`](img/patenti/test-riflessi-esempio.webp)) per leggere i risultati: idoneo se tutti gli otto valori cerchiati (Rapidità e Regolarità delle quattro prove) sono almeno 4, altrimenti si chiede di ripetere il test. È una schermata **da confermare**, prima della visita medica. Numero e soglia stanno in `TEST_RIFLESSI` di [`js/lib/patenti.mjs`](js/lib/patenti.mjs);
6. per tutti la **visita medica**: entrare nel gruppo WhatsApp (link in `VISITA_MEDICA` di [`js/lib/patenti.mjs`](js/lib/patenti.mjs)) e mandare un messaggio per prenotarla; il modulo ne propone uno già pronto da copiare. Per le patenti dalla 5 in su si chiede dopo aver fatto il test dei riflessi. È una schermata da confermare;
7. la **spiegazione di come prosegue la procedura**, da leggere prima dell'invio: la spunta «Ho letto» si sblocca dopo 10 secondi (`SECONDI_LETTURA` in [`js/pubblico/patenti.js`](js/pubblico/patenti.js)), e la richiesta parte da qui. Se il volontario torna indietro e cambia tipo di richiesta o patente, le conferme di test dei riflessi, visita e lettura si azzerano: riguardavano un'altra richiesta. La spiegazione dice dove trovare su Gaia il **foglio rosa** (solo nuove patenti dalla 4 in su, `serveFoglioRosa`) e poi la **patente CRI** (tutti), con le schermate di Gaia in [`img/patenti/`](img/patenti/), e che compariranno solo dopo la lavorazione della pratica: da controllare dopo 2-3 giorni lavorativi;
8. la conferma dell'invio, con il riepilogo.

La richiesta parte confermando il secondo passaggio e arriva in **📋 Richieste**, dove la segreteria la segna *Nuova*, *In lavorazione* o *Completata* e ci scrive le sue note; solo l'admin della sezione elimina. Dal portale non si possono cambiare i dati inviati dal volontario (lo impedisce anche il database: `grant update` solo su stato e note).

**Domande e risposte.** In fondo al modulo e nella pagina **❓ Domande e risposte** c'è una trentina di domande, con ricerca, su requisiti, visita medica, prova pratica, validità, rinnovo e patente digitale. Sono tratte dal *Testo Unico CRI norme per la circolazione dei veicoli* (rev. 2 del 22/10/2026) e dalle note CRI prot. 2025/63182 e 2025/63883 di giugno 2025; ogni risposta cita l'articolo o la nota da cui viene. Stanno in [`js/lib/faqPatenti.mjs`](js/lib/faqPatenti.mjs): quando il Testo Unico cambia, è l'unico file da aggiornare.

**Sicurezza.** Il link è uno per tutti, quindi [`/api/patenti`](functions/api/patenti.js) non legge mai niente, ricontrolla i dati con le stesse regole del modulo, scrive con la service role key e ha due tetti: 15 invii l'ora dallo stesso indirizzo (se ne salva solo un'impronta, mai l'IP; con 5 una serata in sede, tutti sulla stessa Wi-Fi, bloccava il sesto volontario) e 300 al giorno in tutto. Un campo nascosto ferma i programmi che compilano i moduli da soli: ha un nome e un'etichetta che l'autocompilazione dei browser e dei gestori di password non riconosce, perché una richiesta con la trappola piena viene scartata senza dirlo. Se il server rifiuta i dati, il modulo mostra campo per campo che cosa correggere. Chi ha modificato una richiesta (`updated_by`) lo scrive il database, non il browser ([`patch-2026-11-07-patenti-autore.sql`](supabase/patch-2026-11-07-patenti-autore.sql)).

Richiede [`supabase/patch-2026-11-06-patenti.sql`](supabase/patch-2026-11-06-patenti.sql), [`patch-2026-11-07-patenti-tipo.sql`](supabase/patch-2026-11-07-patenti-tipo.sql), [`patch-2026-11-07-patenti-autore.sql`](supabase/patch-2026-11-07-patenti-autore.sql) e il secret `SUPABASE_SERVICE_ROLE_KEY`. Se manca una delle prime due, la pagina Richieste dice quale eseguire.

## Sezione Direttore

Le cose da fare della direzione, tenute in ordine di **peso** invece che di arrivo. Ogni impegno porta tre informazioni, e sono tre cose diverse di proposito:

- l'**importanza** — quanto pesa il risultato, a prescindere da quando va fatto;
- l'**urgenza** — quanto preme il tempo;
- la **scadenza** — entro quando, e può restare vuota: «va fatto, ma non entro una data» è una risposta legittima.

Tenerle separate è tutto il punto della sezione: la riunione di domani preme molto e può contare poco, il bilancio conta molto mesi prima di premere. Confonderle in una sola "priorità" è il modo classico per passare le giornate a spegnere incendi e non fare mai le cose che contano.

**L'elenco si ordina da sé** e cambia da solo con il passare dei giorni: l'ordine nasce da importanza (che pesa il doppio), urgenza e giorni che mancano alla scadenza. Una cosa importante che scade domani sale sopra una urgente che scade fra un mese; una che è già scaduta sale in alto, ma non arriva a coprire ciò che è al massimo su entrambe le scale — se bastasse una scadenza dimenticata su una pratica marginale per finire in testa, l'elenco smetterebbe di dire quale sia il lavoro che conta. Le regole sono fissate da [`test/impegni.prove.mjs`](test/impegni.prove.mjs), caso per caso.

In testa alla pagina ci sono quattro numeri — da fare, scaduti, in scadenza entro sette giorni, senza scadenza — e i due di mezzo sono anche filtri: un clic e l'elenco mostra solo quelli. La **spunta si dà dall'elenco**, senza aprire niente: è il gesto che si fa più spesso, e farlo passare da una scheda sarebbe il modo per non tenere mai l'elenco aggiornato. Siccome segnare «fatto» fa sparire la riga dalla vista *Da fare*, per **cinque secondi** l'avviso in basso offre di annullare, col titolo sott'occhio: senza, chi ha cliccato sulla riga sbagliata non saprebbe più nemmeno quale era. Gli impegni fatti scendono in fondo con la data, i più recenti per primi: è un archivio, non una coda.

Nella scheda l'unica cosa obbligatoria è **che cosa c'è da fare** — un impegno che non si riesce ad annotare in dieci secondi non viene annotato affatto. Man mano che si scelgono i livelli, una riga in fondo dice in che parte dell'elenco comparirà, così non si deve indovinare l'effetto delle tre scelte.

### Il calendario

L'elenco risponde a «cosa faccio adesso»; il **Calendario** risponde all'altra domanda, quella che viene prima di prendere un impegno nuovo: «quella settimana com'è messa?». Sono due sguardi sugli stessi dati e nessuno dei due sostituisce l'altro — un elenco ordinato per peso non fa vedere dove le scadenze si accumulano.

Il mese è una griglia che comincia dal **lunedì**; ogni casella porta i titoli in scadenza quel giorno, colorati come nell'elenco (rosso pieno = già scaduto), e oltre tre righe riassume con «+n altri». Sotto c'è il **giorno scelto**, scritto per esteso: lì si legge tutto quello che scade, si dà la **spunta** senza perdere di vista la settimana e si annota un impegno con la scadenza già compilata (*Impegno in questa data*, che al salvataggio riporta al mese). Sul telefono, dove nella casella non ci starebbe un titolo, restano il numero e dei **pallini** colorati: dicono comunque dove le cose si ammassano, e il dettaglio si legge nel giorno scelto.

Gli impegni **fatti** non compaiono se non li si chiede (una spunta nella barra): il mese serve a vedere cosa viene. Quelli **senza scadenza** non hanno una casella in cui stare, e una riga in fondo lo dice — altrimenti un mese vuoto si leggerebbe come «non c'è niente da fare». Le frecce sfogliano i mesi senza cambiare pagina, ma l'indirizzo con il mese (`#/direttore/calendario/2026-10`) resta valido in entrata. Le regole della griglia — mesi che cominciano di domenica, cambi d'ora, anni bisestili, passaggi d'anno — sono fissate da [`test/calendario.prove.mjs`](test/calendario.prove.mjs).

Gli impegni sono **condivisi fra chi ha accesso alla sezione**, come i dati di tutte le altre: Direttore è la scrivania della direzione, non l'agenda privata di una persona.

La sezione ha il suo **tour guidato** (il pulsante 🎓): tredici passi fra elenco, calendario e scheda, il copione sta in [`js/tour/direttore.js`](js/tour/direttore.js).

Richiede [`supabase/patch-2026-09-11-direttore.sql`](supabase/patch-2026-09-11-direttore.sql) (la sezione nel portale) e [`supabase/patch-2026-09-11-impegni-direttore.sql`](supabase/patch-2026-09-11-impegni-direttore.sql) (la tabella degli impegni, con le sue policy).

### Le idee, anche da Telegram

La pagina **💡 Idee** raccoglie le idee annotate al volo: una riga scritta come viene, da sistemare dopo. Ogni idea ha uno stato (nuova, in valutazione, approvata, realizzata, scartata) e quelle buone diventano un **impegno** con un clic: titolo dalla prima riga, testo intero nei dettagli, e l'idea resta collegata all'impegno.

Le idee vengono quando si è in giro, quindi si possono mandare anche **scrivendo al bot Telegram del portale**. Ognuno collega il proprio Telegram dalla pagina Idee («Collega Telegram»): il portale genera un codice monouso valido 15 minuti e un link `t.me/<bot>?start=CODICE`; aperto dal telefono, il bot abbina quella chat alla persona. Da lì ogni messaggio al bot diventa un'idea a suo nome; `/idee` mostra le ultime, `/scollega` stacca il collegamento. Il bot accetta solo chat private, solo da chi ha (ancora) accesso alla sezione Direttore, e solo da Telegram (il webhook controlla un segreto nell'intestazione).

Per attivarlo, una volta sola:
1. su Telegram, con [@BotFather](https://t.me/BotFather): `/newbot`, un nome e uno username che finisce in `bot`; si ottiene il **token**;
2. nei secret del progetto Pages: `TELEGRAM_BOT_TOKEN` (il token) e `TELEGRAM_WEBHOOK_SECRET` (una stringa casuale di 16-256 caratteri fra lettere, cifre, `_` e `-`, per esempio l'output di `node -e "console.log(crypto.randomUUID().replaceAll('-',''))"`);
3. un super admin apre Direttore → Idee e preme **⚙️ Webhook**: il portale dice a Telegram dove mandare i messaggi e imposta il menu dei comandi. Va ripetuto solo se cambia il dominio.

Richiede [`supabase/patch-2026-10-19-idee-telegram.sql`](supabase/patch-2026-10-19-idee-telegram.sql). Il codice sta in [`js/direttore/views/idee.js`](js/direttore/views/idee.js), [`functions/api/telegram.js`](functions/api/telegram.js) e [`functions/_lib/telegram.js`](functions/_lib/telegram.js); le prove in [`test/telegram.prove.mjs`](test/telegram.prove.mjs) fanno girare il webhook su un database finto.

## Sezione Scadenze

Tutto quello che scade e non è una fattura né un impegno della direzione: polizze e bolli dei mezzi, revisioni, contratti e abbonamenti, certificazioni, corsi obbligatori da ripetere, adempimenti. La **categoria è libera** — si sceglie fra quelle già usate e alcune classiche, o se ne scrive una nuova — così si può segnare una scadenza di qualunque tipo senza aspettare che qualcuno aggiunga una voce a un elenco.

Ogni scadenza ha un **preavviso** in giorni: da lì in poi è «in preavviso», cambia colore e — per chi ha acceso i promemoria email — entra nell'email del mattino. Il preavviso è di ciascuna, perché per rinnovare un contratto servono settimane e per pagare un bollo un giorno. Le scadenze possono **ripetersi** (ogni mese, tre mesi, anno, due, cinque…): segnandone una fatta, nasce da sola la successiva, alla stessa data del periodo dopo — o all'ultimo giorno del mese, se quel giorno non c'è. Per cinque secondi l'avviso in basso permette di annullare, e la successiva sparisce.

Legge e scrive chi ha accesso alla sezione; elimina l'admin della sezione, o chi ha appena creato la scadenza (nei primi 15 minuti, per gli errori di battitura). Richiede [`supabase/patch-2026-10-19-scadenze.sql`](supabase/patch-2026-10-19-scadenze.sql); i calcoli (ricorrenze, preavviso) stanno in [`js/scadenze/calc.js`](js/scadenze/calc.js) e sono fissati da [`test/scadenze.prove.mjs`](test/scadenze.prove.mjs).

## Sezione Trasporti lunghi

Preventivi per i trasporti sanitari fuori Genova: si indica il mezzo, si scrivono le tappe (indirizzi cercati con OpenRouteService, che calcola anche i km del percorso reale) e l'app somma carburante, pedaggi esteri, pasti, pernottamenti e personale sanitario, confrontando la spesa viva con l'addebito al cliente.

Il documento da consegnare esce come nelle altre due sezioni: **PDF** e **Word (.docx)** sulla carta intestata ufficiale, generati dagli stessi moduli condivisi (`js/lib/carta.js`, `js/lib/docxBlocchi.js`, `js/lib/stampaBlocchi.js`). Riporta destinatario, itinerario, dati del servizio e importo richiesto, con la firma e i testi fissi configurati in Impostazioni. Prima aveva una stampa tutta sua, con un'intestazione disegnata in CSS che imitava il logo e nessuna versione Word.

**La spesa viva e il margine non compaiono nel documento.** Ci comparivano — due volte, di cui una in un riquadro accanto al totale — nel foglio consegnato al cliente, che poteva così ricavarsi in un attimo quanto ci guadagna il Comitato. Restano dove servono, nell'editor e nell'elenco dei preventivi.

Il destinatario si compila nella scheda **Destinatario e documento** dell'editor: cliente ed eventuale data del servizio finiscono nelle colonne omonime della tabella (c'erano da sempre e non le scriveva nessuno), mentre indirizzo, codice fiscale, referente, protocollo e data del documento stanno dentro `input`, insieme alla partenza e ai flag dell'interfaccia — così la sezione non ha richiesto nessuna modifica al database.

I prezzi del carburante si aggiornano da soli: la media italiana dai dati del MISE ad ogni apertura della sezione, quelli europei su richiesta dal bollettino settimanale della Commissione (pulsante in Impostazioni). Le impostazioni della sezione (parco mezzi, tariffe, prezzi) le modifica chiunque vi abbia accesso, operatori compresi, come nel gestionale da cui arriva.

Serve il secret `ORS_KEY` sul Worker (vedi il punto 5): senza, ricerca indirizzi e calcolo km rispondono con un errore chiaro e i km restano da inserire a mano.

## Sezione Assistenze sanitarie

Generatore di preventivi per le assistenze a manifestazioni ed eventi. Si compila il destinatario, si scelgono le voci del servizio e si inserisce il **calendario dell'assistenza**: una riga per turno, con data, orari e quante ambulanze, medici o altre voci servono in quel turno. Il totale esce da lì (ore × tariffa × quantità) e il calendario viene riportato nel documento consegnato al cliente.

Il **tariffario** si configura in Impostazioni: ogni voce è *a ore* (€/ora, moltiplicata per la durata del turno) oppure *a prezzo fisso* (€ per turno, per cose come il gazebo che non si pagano a tempo). Dentro il singolo preventivo i prezzi restano modificabili, e la modifica vale solo per quel preventivo: un preventivo già inviato continua a mostrare i prezzi con cui è stato fatto anche se il tariffario cambia. Sempre in Impostazioni stanno i testi fissi del documento (premessa, riferimenti bancari, clausole sui mezzi e sul trattamento dei dati, saluti) e la firma.

Nell'elenco si vede la data dell'assistenza (non quella del documento), si filtra per stato, si cambia stato con un clic e si **duplica** un preventivo esistente: le assistenze si ripetono, e ricopiare venti campi a mano non ha senso. Nell'editor il calendario si compila anche per **intervallo di date** (un turno per giornata, con gli stessi orari), le giornate si riordinano da sole, gli orari si scelgono su un **quadrante** — prima l'ora, poi i minuti a passi di dieci — e uscendo con modifiche non salvate l'app avvisa. Il pulsante **Anteprima** mostra il documento senza far partire la stampa.

I clienti si tengono in una **rubrica** (voce `Rubrica clienti` nel menu della sezione): una scheda per ente con codice fiscale, indirizzo, referente e note. Si riempie mentre si lavora — nell'editor del preventivo, `Salva in rubrica` apre la scheda già compilata con quello che hai scritto — e si riusa con `Scegli dalla rubrica`, che compila il destinatario in un colpo solo. I dati restano **copiati dentro il preventivo**, come i prezzi delle voci: correggere una scheda non cambia i documenti già mandati. Richiede `supabase/patch-2026-09-03-assistenze-rubrica.sql`.

Si possono applicare due **sconti**, anche insieme: uno in percentuale sul totale e uno in valore assoluto, che si toglie da quanto resta dopo la percentuale. Nel documento compaiono il totale pieno, una riga per ogni sconto applicato e il totale da corrispondere; la somma degli sconti non supera mai l'importo del servizio. Quello che viene salvato come totale del preventivo è sempre il netto, cioè quanto il cliente paga davvero.

Il preventivo esce in due formati, con lo stesso contenuto:
- **PDF**, tramite la stampa del browser, con la carta intestata ricostruita in HTML;
- **Word (.docx)**, generato a partire da [`assets/carta-intestata.dotx`](assets/carta-intestata.dotx) — il modello ufficiale del Comitato: il file resta quello, cambia solo il corpo, quindi il risultato è modificabile in Word come un documento scritto a mano.

Sostituendo quel .dotx cambiano insieme sia il Word sia il PDF: logo, indirizzo e dati del piè di pagina vengono letti da lì, non copiati nel codice. Tutto il documento usa un solo carattere, **Arial**, che è quello della carta intestata.

## Sezione Straordinari

Registro delle ore in più richieste ai dipendenti dalla centrale operativa. Sostituisce il foglio mensile *ELENCO DIPENDENTI-ORARI MESE*, dove lo straordinario era una riga "EXTRA" dentro il tabellone dei turni: scritta a mano, senza chi l'avesse chiesta né perché, con i recuperi come numeri negativi in mezzo agli altri e i totali da sommare a occhio.

Qui ogni straordinario è una riga con **dipendente, giorno, orari, ore, tipo e causale**. Il tipo (straordinario, cambio turno, recupero) decide il segno: le ore si scrivono sempre positive e il saldo — straordinari meno recuperi — lo calcola l'app. Non c'è nessuno stato da far avanzare: le righe si scrivono a fine turno, a cose fatte, e una riga sbagliata si corregge o si elimina.

Le pagine della sezione:

- **Registro** — un mese alla volta, con in testa ore in più, recuperi e saldo. Le righe sono raggruppate per giornata e si aprono con un clic. Export **Excel** (una riga per straordinario, con le ore come numeri sommabili) e **stampa** dell'elenco filtrato.
- **Registra ore** — scheda corta: dipendente, giorno e ore bastano. Gli orari si scelgono sul quadrante e le ore si calcolano da soli (restano correggibili: un rientro arrotondato, una frazione concordata a voce). Avvisa se per quel dipendente c'è già una riga in quel giorno. `Salva e nuova` tiene giorno e tipo, per registrare in fila la stessa serata.
- **Riepilogo mensile** — la griglia dipendenti × giorni, cioè la forma del vecchio foglio, ma con i totali calcolati e le celle che si aprono sul dettaglio della giornata. I dipendenti senza ore restano in elenco apposta: vedere gli zeri è il modo per accorgersi di come sono distribuite le ore. Da qui si stampa la griglia (A4 orizzontale, con le righe per le firme).
- **Dipendenti** — l’elenco da cui si sceglie chi ha fatto lo straordinario, col saldo del mese in corso accanto a ogni nome. Cognome, nome e un promemoria: non è una copia del personale dell’ente, e matricola, telefono e ore di contratto sono stati tolti perché non entravano in nessun calcolo. Chi va via si disattiva, non si cancella: lo storico è suo.
- **Impostazioni** — l'elenco delle causali proposte in fase di registrazione. Le modifica l'admin di sezione; gli altri le vedono in sola lettura. C'erano anche due soglie di attenzione, tolte perché gli avvisi che facevano comparire non cambiavano il lavoro di chi registra.

La sezione ha il suo **tour guidato** (il pulsante 🎓): diciotto passi che attraversano registro, scheda di registrazione, riepilogo, dipendenti e impostazioni — il copione sta in [`js/tour/straordinari.js`](js/tour/straordinari.js). Passa davvero dalla scheda di una registrazione nuova, ma non salva nulla.
Richiede `supabase/patch-2026-09-05-straordinari.sql` (tabelle, RLS e voce di menu della sezione) e, subito dopo, `supabase/patch-2026-09-05-dipendenti.sql`, che rinomina l'anagrafica da *autisti* a *dipendenti* — il registro serve per tutto il personale, non solo per chi guida — e carica l'elenco delle 19 persone in servizio al 05/09/2026. Poi `supabase/patch-2026-09-05-dipendenti-essenziali.sql`, che toglie dall'anagrafica matricola, telefono e ore di contratto.

## Sezione Analisi

Analisi tiene i **centri di costo**: «quell'attività quanto è costata e quanto ha reso?». Un *centro di costo* è un'attività — un corso, un'assistenza a un evento, un mezzo, un servizio — con le sue **entrate e uscite**.

**È staccata dallo scadenziario** (dal 11/11/2026). I movimenti di un centro si registrano dentro il centro stesso (tabella `movimenti_analisi`): data, fornitore o cliente, documento, descrizione, importo. Analisi non legge le fatture passive e attive e non scrive niente che le riguardi, e lo scadenziario non sa nulla dei centri di costo. Così un costo entra in un'attività anche quando non passa dallo scadenziario: il carburante pagato con le carte, un intervento già saldato, un ricavo da convenzione. Una prova in [`test/centri-costo.prove.mjs`](test/centri-costo.prove.mjs) controlla che nessun file di `js/analisi/` torni a importare lo store delle fatture.

- **Centri di costo** è il quadro d'insieme: una riga per attività con entrate, uscite e saldo nel periodo scelto, prima quelle in perdita.
- Cliccando un'attività si apre il suo **conto**: entrate e uscite in due colonne, movimento per movimento. Da lì si aggiungono, correggono ed eliminano i movimenti (**➕ Nuovo movimento**, o il ➕ in testa a ciascuna colonna).
- **Anno per anno**: in tutte e due le pagine una tabella confronta gli anni (entrate, uscite, saldo, variazione delle uscite sull'anno prima); un clic su un anno filtra la pagina su quell'anno. Con «Tutti gli anni» l'elenco dei movimenti è diviso per anno, ciascuno col suo totale.
- **Grafici** nel conto dell'attività: uscite (ed entrate, se ci sono) per anno, oppure mese per mese quando è scelto un anno, con il valore al passaggio del mouse; accanto, **le uscite per categoria** con importo e quota. Disegnati a mano in SVG ([`js/analisi/views/grafici.js`](js/analisi/views/grafici.js)): blu = entrate, arancio = uscite, sempre. Ogni movimento ha una **categoria** (testo libero con i suggerimenti di quelle già usate; maiuscole e spazi non contano), aggiunta da [`patch-2026-11-11-categorie-movimenti.sql`](supabase/patch-2026-11-11-categorie-movimenti.sql), da eseguire prima di pubblicare.
- **Dettaglio di ogni categoria** (dal 07/12/2026): premendo una riga delle categorie si aprono le **controparti** che la compongono (fornitori per le uscite), con importo e numero di movimenti. Una categoria può avere un **dettaglio dopo « / »** — `Manutenzione mezzi / CRI 613 AD (Fiat Ducato)` — e allora conta nella voce `Manutenzione mezzi`, che dentro mostra una riga per dettaglio (un mezzo), anche questa apribile sui propri fornitori. La barra va scritta con uno spazio per parte: `Luce/gas` resta una categoria sola. I conti stanno in `perCategoria()` di [`js/analisi/calc.js`](js/analisi/calc.js). Il centro **Generale** (caricato il 07/12/2026 dalle fatture passive XML del 2026) usa questo schema per la manutenzione dei mezzi: importi IVA compresa, note di credito scalate dalla fattura dello stesso fornitore (scritto nelle note del movimento; cinque note Europam su forniture 2025, 1.350 €, restano fuori perché nel 2026 non hanno una fattura da cui togliersi), cessioni gratuite del Comitato nazionale escluse perché non sono una spesa. Un centro che non ha nessuna entrata, come questo, mostra solo le uscite: niente riquadri Entrate e Saldo, e niente elenco dei movimenti — il riepilogo per categoria, che si apre sui fornitori, dice già tutto (vale nel portale e nel link condiviso; un movimento si aggiunge ancora con «Nuovo movimento»). In qualunque centro, con un anno solo non ci sono né il grafico né la tabella anno per anno: ripeterebbero il totale. Ogni categoria che tocca almeno due mesi ha anche un **Mese per mese** apribile: una riga per mese (dalla data del movimento) con il totale e, se la voce ha da 2 a 5 righe di dettaglio, una colonna per ciascuna — così il **Costo del personale** del centro Generale (stipendi netti, F24 e tirocini, dai pagamenti in banca fino al 26/11/2026) si legge mese di pagamento per mese di pagamento.
- **🔗 Condividi**: ogni centro può avere un **link di sola lettura** (`…/conto#automedica-Xk3pQ9aZb2`) da mandare a chi non ha il portale. Apre lo stesso conto — totali, anno per anno, grafici, elenco dei movimenti — senza nessun pulsante che modifica e **senza le note** dei movimenti. Il codice è il nome dell'attività più dieci caratteri casuali fra 62 (circa 60 bit, [`js/lib/linkCentri.mjs`](js/lib/linkCentri.mjs)), sta dopo il `#` (non arriva al server con la pagina e non finisce nei log) e la pagina lo manda a [`/api/centro-condiviso`](functions/api/centro-condiviso.js), che legge con la service role key solo i campi da mostrare. Crearlo, cambiarlo (il vecchio smette di funzionare) e disattivarlo è dell'admin della sezione. Servono [`patch-2026-11-11-link-centri.sql`](supabase/patch-2026-11-11-link-centri.sql) e [`patch-2026-11-11-link-brevi.sql`](supabase/patch-2026-11-11-link-brevi.sql), da eseguire prima di pubblicare.

Due cose da sapere per leggere bene questi numeri, scritte in testa a [`js/analisi/calc.js`](js/analisi/calc.js):
1. **Un movimento conta nella data del documento**, non in quella del pagamento.
2. **La somma delle righe non è il bilancio del Comitato**: è quello che si è deciso di seguire attività per attività.

L'importo di un movimento è sempre positivo: se è un costo o un ricavo lo dice il *tipo*. Un movimento deve avere almeno una descrizione, una controparte o un documento. Un movimento senza data resta dentro ogni periodo, in cima all'elenco, finché qualcuno non gliela mette.

L'anagrafica delle attività la tiene l'**admin della sezione**: è un piano dei conti — se il nome fosse libero, dopo un anno ci sarebbero «Fiera del Mare», «fiera del mare» e «Fiera Mare 2026», cioè tre conti al posto di uno. I movimenti li registra chiunque abbia la sezione. Un'attività conclusa si **chiude** invece di eliminarla: resta leggibile nei conti. Eliminare un'attività elimina anche i suoi movimenti, e la pagina dice quanti prima di farlo.

**Permessi.** Chi ha la sezione Analisi vede i centri di costo e i loro movimenti, e **non** le fatture dello scadenziario: `puo_leggere()` è tornata allo scadenziario soltanto.

Serve la patch [`supabase/patch-2026-11-11-analisi-autonoma.sql`](supabase/patch-2026-11-11-analisi-autonoma.sql), **da eseguire prima di pubblicare** questa versione: crea `movimenti_analisi`, toglie `imputazioni` e i trigger sulle fatture che le proteggevano (si ferma da sola se `imputazioni` contiene dati) e riporta `puo_leggere()` allo scadenziario.

La sezione ha il suo **tour guidato** (il pulsante 🎓): il copione sta in [`js/tour/analisi.js`](js/tour/analisi.js).

Richiede [`supabase/patch-2026-09-15-analisi.sql`](supabase/patch-2026-09-15-analisi.sql) (la sezione nel portale) e poi [`supabase/patch-2026-09-15-centri-di-costo.sql`](supabase/patch-2026-09-15-centri-di-costo.sql) (le due tabelle, il trigger e i permessi).

## 1. Crea il progetto Supabase

1. Vai su [supabase.com](https://supabase.com) → New project (regione **EU**, es. Frankfurt).
2. Apri **SQL Editor** → New query → copia tutto il contenuto di [`supabase/schema.sql`](supabase/schema.sql) → Run.
3. Vai su **Authentication → Sign In / Providers** e imposta **"Allow new users to sign up" = OFF**: senza questa modifica chiunque conosca l'indirizzo del sito può crearsi un account.
4. Crea il tuo account: **Authentication → Users → Add user**. I colleghi successivi puoi crearli direttamente dall'app (vedi sotto "Gestire gli utenti dall'app"), oppure allo stesso modo da qui.
5. Promuoviti a super admin del portale, in SQL Editor:
   ```sql
   update public.profili set ruolo='super_admin' where email='tua@email.it';
   ```
   Questo è l'unico passaggio da fare in SQL: da qui in avanti utenti e permessi si gestiscono dall'app, in **Utenti e autorizzazioni**. Ogni profilo nasce con ruolo `in_attesa`, che **non entra in nessuna sezione** (e non può nemmeno usare la lettura AI), finché non lo si abilita: è la rete di sicurezza nel caso in cui le iscrizioni pubbliche restino aperte. Dentro una sezione, il `lettore` (in app: «Sola visualizzazione») consulta tutto quello che vede un operatore ma non inserisce, non modifica e non cancella nulla; l'`operatore` inserisce/modifica/elimina i dati mentre l'`admin` vede anche impostazioni e registro modifiche di quella sezione; il `super_admin` è admin ovunque.
6. Vai su **Project Settings → API**: copia **Project URL**, **anon public key** e **service_role key** (quest'ultima serve solo per la creazione utenti dall'app, punto 3 sotto — è una chiave molto potente, mai da esporre lato client).

> Se il database è stato creato prima del 01/09/2026, esegui anche i patch in `supabase/patch-*.sql` nell'ordine della data nel nome del file. Su un database nuovo non serve: `schema.sql` li include già tutti — comprese le tabelle degli straordinari e la loro riga in `sezioni`, che fino al 05/09/2026 mancavano, e su un database ricostruito da zero facevano nascere un portale con la sezione nel menu e nessuna tabella sotto. Quando aggiungi una sezione, va aggiornato anche `schema.sql`: la pagina *Utenti e autorizzazioni* ora avvisa se una sezione del menu non esiste nel database, che è il sintomo di questa dimenticanza.
>
> **L'ultimo è [`patch-2026-09-01-portale.sql`](supabase/patch-2026-09-01-portale.sql)** ed è obbligatorio su un database già in uso: trasforma lo scadenziario nel portale multi-sezione. Crea le tabelle `sezioni` e `autorizzazioni`, sposta lì i ruoli che stavano in `profili.ruolo` (chi era admin/operatore resta admin/operatore **dello scadenziario** e di nient'altro) e nomina il super admin — nel file c'è un `update` con l'email da controllare prima di eseguirlo.
>
> **Per la sezione assistenze sanitarie** servono [`patch-2026-09-02-assistenze.sql`](supabase/patch-2026-09-02-assistenze.sql) (crea `preventivi_assistenze` e `impostazioni_assistenze`) e [`patch-2026-09-02-assistenze-sconto.sql`](supabase/patch-2026-09-02-assistenze-sconto.sql) (le colonne degli sconti).
>
> **Per la sezione formazione esterna** serve [`patch-2026-09-06-formazione.sql`](supabase/patch-2026-09-06-formazione.sql) (crea `preventivi_formazione`, `clienti_formazione` e `impostazioni_formazione` con le relative RLS). Nella stessa occasione è stata rimediata una dimenticanza di `schema.sql`, che non conteneva `clienti_assistenze`: su un database creato da zero la rubrica delle assistenze rispondeva con un errore, perché quella tabella arrivava solo dal patch del 3 settembre. Su un database già in uso non cambia nulla.
>
> **Per la sezione trasporti** servono in più [`patch-2026-09-01-trasporti.sql`](supabase/patch-2026-09-01-trasporti.sql) (crea `preventivi` e `impostazioni_trasferte`) e, per portarsi dietro i dati del vecchio gestionale, [`export-trasporti.sql`](supabase/export-trasporti.sql) — che però va lanciato sul **vecchio** progetto Supabase: stampa gli insert già pronti da incollare qui.
>
> **[`patch-2026-09-04-permessi-profili.sql`](supabase/patch-2026-09-04-permessi-profili.sql)** chiude due falle nei permessi sulla tabella `profili` e va eseguito su qualunque database già in uso: l'obbligo di cambiare la password provvisoria era aggirabile dal client (adesso il flag lo spegne un trigger che guarda la password vera), e un super admin poteva nominarne un altro nonostante quanto scritto qui sotto. Il sito funziona anche senza — l'app ha una rete di sicurezza per non chiedere la password ad ogni accesso su un database non aggiornato — ma finché non lo esegui quelle due strade restano aperte.

>
> **[`patch-2026-09-05-elimina-utente.sql`](supabase/patch-2026-09-05-elimina-utente.sql)** serve al pulsante *Elimina* in Utenti e autorizzazioni. Le colonne `created_by` (e simili) puntano ad `auth.users` senza regola di cancellazione: finché non la esegui, eliminare una persona che ha inserito anche una sola riga fallisce con un errore di chiave esterna. La patch le porta a `on delete set null` — nessun dato viene cancellato, perdono solo l'indicazione dell'autore. Senza, il resto dell'app funziona normalmente e l'app mostra un errore che rimanda a questo file.
>
> **[`patch-2026-09-05-dipendenti.sql`](supabase/patch-2026-09-05-dipendenti.sql)** riguarda la sola sezione Straordinari: rinomina l'anagrafica da `autisti_straordinari` a `dipendenti_straordinari` (con le colonne `autista_id`/`autista_nome`) e carica l'elenco del personale. Va eseguita **insieme al deploy**: fra i due passaggi la sezione Straordinari dà errore, perché l'app cerca i nomi nuovi. Le altre sezioni non ne risentono.
>
> **[`patch-2026-09-05-rimozione-reperibilita.sql`](supabase/patch-2026-09-05-rimozione-reperibilita.sql)** toglie il tipo *reperibilità* dagli straordinari, lasciando straordinario, cambio turno e recupero. Le righe già registrate come reperibilità diventano straordinari: il segno era lo stesso, quindi nessun totale cambia.
>
> **[`patch-2026-09-05-straordinari-senza-stato.sql`](supabase/patch-2026-09-05-straordinari-senza-stato.sql)** elimina le colonne `stato`, `richiesto_da` e `richiesto_da_nome`: il registro raccoglie ore già svolte, non pratiche da far avanzare. **Cancella dati**: le righe che erano in stato *annullato* vengono eliminate (senza lo stato conterebbero nei totali) e chi aveva chiesto lo straordinario non è più conservato. Se ti serve tenerne traccia, copia la tabella prima di eseguire — il comando è scritto nel file.
>
> **[`patch-2026-09-05-sospensione-e-quote.sql`](supabase/patch-2026-09-05-sospensione-e-quote.sql)** è una **correzione di sicurezza, da eseguire appena possibile**. Rende effettiva la sospensione: `ruolo_sezione()` ora risponde NULL a chi ha il profilo sospeso o non ne ha più uno, e siccome tutte le policy passano da quella funzione, l'accesso ai dati si chiude per tutte le sezioni insieme. Prima il blocco viveva solo nel browser, e un utente sospeso con una sessione aperta continuava a leggere e scrivere via API. La stessa patch aggiunge `consumi_api` e `consuma_quota()`, il tetto giornaliero per utente sugli endpoint che spendono le quote di Gemini e OpenRouteService.
>
> **[`patch-2026-09-11-direttore.sql`](supabase/patch-2026-09-11-direttore.sql)** aggiunge la sezione *Direttore* a `public.sezioni`. Senza, la card compare nella home ma il permesso non si può assegnare, perché quella tabella è la chiave esterna di `autorizzazioni` — ed è esattamente il caso che la pagina *Utenti e autorizzazioni* segnala da sé con un avviso.
>
> **[`patch-2026-09-11-impegni-direttore.sql`](supabase/patch-2026-09-11-impegni-direttore.sql)** crea `impegni_direttore`, la tabella della sezione Direttore, con le policy che la riservano a chi ha quella sezione. Va dopo la patch qui sopra, che crea la sezione stessa.
>
> **[`patch-2026-09-15-analisi.sql`](supabase/patch-2026-09-15-analisi.sql)** aggiunge la sezione *Analisi* a `public.sezioni`, come la patch del Direttore e per la stessa ragione: senza, la card compare nella home ma il permesso non si può assegnare.
>
> **[`patch-2026-09-15-centri-di-costo.sql`](supabase/patch-2026-09-15-centri-di-costo.sql)** crea `centri_costo` e `imputazioni`, il trigger che impedisce di attribuire più dell'importo di una fattura e le policy delle due tabelle. Va **dopo** la patch qui sopra, che crea la sezione. Estende anche `puo_leggere()`: da qui in avanti chi ha la sezione *Analisi* legge le fatture (solo in lettura). *Superata da [`patch-2026-11-11-analisi-autonoma.sql`](supabase/patch-2026-11-11-analisi-autonoma.sql), che toglie `imputazioni` e riporta `puo_leggere()` allo scadenziario: Analisi ha movimenti propri.*

## 2. Ottieni una chiave Gemini gratuita (per la lettura AI dei PDF)

1. Vai su [aistudio.google.com/apikey](https://aistudio.google.com/apikey) e crea una chiave API gratuita.
2. Il livello gratuito ha un limite di richieste giornaliere: più che sufficiente per l'uso previsto (poche fatture al giorno). Se un giorno superi la quota, l'app te lo segnala e puoi comunque inserire la fattura a mano o caricare l'XML (che non consuma quota, non usa l'AI).

## 3. Configura il progetto

- In [`js/config.js`](js/config.js): sostituisci `url` e `anonKey` con quelli del tuo progetto Supabase (punto 1.6).
- In [`functions/_lib/auth.js`](functions/_lib/auth.js): sostituisci `SUPABASE_URL` e `SUPABASE_ANON_KEY` con gli stessi valori (servono lato server per verificare che chi chiama l'AI/la creazione utenti sia loggato).
- La **service_role key** (punto 1.6) non va scritta nel codice: si configura solo come secret su Cloudflare (punto 5) e, per uso locale, in `.dev.vars`. Serve all'endpoint `/api/crea-utente` per creare account con l'Admin API di Supabase.

## 4. Prova in locale

```bash
npm run dev
```

Apri `http://localhost:4323`. Per testare anche la lettura AI dei PDF e la creazione utenti in locale, crea un file `.dev.vars` (non versionato) con:

```
GEMINI_API_KEY=la-tua-chiave
SUPABASE_SERVICE_ROLE_KEY=la-tua-service-role-key
ORS_KEY=la-tua-chiave-openrouteservice
```

Senza queste chiavi il resto dell'app funziona lo stesso: manca solo la funzione che dipende dalla chiave assente (lettura AI, creazione utenti, ricerca indirizzi e km dei preventivi).

Il server risponde solo da questo computer (`127.0.0.1`): in ascolto su tutta la rete, chiunque sulla stessa Wi-Fi poteva chiedergli i file di `backup/`. Per provarlo da un telefono, di proposito: `$env:HOST="0.0.0.0"; npm run dev`. Non serve mai quello che `.assetsignore` tiene fuori dal sito (backup, test, SQL, README…), a prescindere da maiuscole e minuscole.

### Le prove automatiche

```bash
npm test
```

Controlla in pochi secondi le parti che non si possono verificare a occhio ogni volta: gli importi in lettere, la lettura degli importi scritti a mano, i calcoli dei preventivi delle tre sezioni, le ore degli straordinari, il contenuto dei documenti (compreso il fatto che **la spesa viva non finisca nel preventivo consegnato al cliente**), la validità del file Word e il comportamento offline del service worker. Non serve né rete né database: le prove lavorano sulle funzioni, non sul sito acceso.

Le prove stanno in [`test/`](test/), un file per argomento (`*.prove.mjs`), e il motore è una cinquantina di righe senza librerie ([`test/aiuto.mjs`](test/aiuto.mjs), [`test/esegui.mjs`](test/esegui.mjs)). **Vale la pena lanciarle prima di ogni `git push`**: un `git commit` non le esegue da solo.

### Copia di sicurezza del database

```bash
npm run backup
```

Scarica tutte le tabelle in `backup/<data>/`, un file JSON per tabella più un `_riepilogo.json` con la data e il numero di righe. Richiede la `SUPABASE_SERVICE_ROLE_KEY` in `.dev.vars` (la stessa del punto 3): è la chiave che scavalca i permessi, quindi vede anche quello che l'utente collegato non vedrebbe.

Serve perché **il piano gratuito di Supabase non garantisce copie ripristinabili da soli**: le fatture del Comitato sono l'unica cosa di questo progetto che, se si perde, non si rimedia riscrivendo del codice. La cartella `backup/` è esclusa dal repository e dal sito: i file contengono dati personali e vanno trattati come si tratterebbe un raccoglitore di fatture — e vanno tenuti **anche fuori da questo computer**, altrimenti non sono una copia di sicurezza ma solo un secondo file nello stesso posto.

Non contiene gli account veri (`auth.users`): le password non sono esportabili per costruzione, e di ogni persona restano id, email, nome e ruolo in `profili`, che è quanto serve per ricrearli.

## 5. Deploy su Cloudflare (Workers con Git integration)

Il progetto Cloudflare collegato a questo repo è di tipo **Worker** (il nuovo flusso unificato "Workers & Pages": build command `npx wrangler deploy`), non la vecchia Pages classica. Per questo motivo il repo contiene già:
- [`wrangler.jsonc`](wrangler.jsonc): configurazione del deploy (nome, asset statici, entry point). Contiene `assets.run_worker_first: true`, ed è importante: senza, Cloudflare serve i file statici **prima** del Worker, che non viene nemmeno eseguito — e le intestazioni di sicurezza (CSP, `nosniff`, `X-Frame-Options`) arrivavano solo sulle risposte delle `/api/*`, mentre la pagina che esegue il codice e tiene la sessione usciva senza nessuna di esse. Dopo un deploy vale la pena ricontrollarlo: `curl -D - -o /dev/null https://<indirizzo>/js/app.js` deve mostrare `Content-Security-Policy`
- [`worker.js`](worker.js): instrada le `/api/*` (lettura AI delle fatture, creazione ed eliminazione utenti, geocoding/percorsi e prezzi carburante dei preventivi) alle function in `functions/api/`, il resto (index.html, css/, js/) viene servito come asset statico
- [`.assetsignore`](.assetsignore): esclude dagli asset statici i file che non fanno parte del sito (node_modules, supabase/, ecc. — senza questo file il deploy falliva per un asset da 146MB)

Passaggi:
1. Push su GitHub (già fatto): `git push`.
2. Nel progetto Cloudflare (Workers & Pages) → **Settings → Variables and Secrets**, aggiungi come **Secret** (non testo in chiaro):
   - `GEMINI_API_KEY` = la tua chiave Gemini
   - `SUPABASE_SERVICE_ROLE_KEY` = la service_role key di Supabase (punto 1.6) — senza, la creazione utenti dall'app risponde con un errore chiaro invece di funzionare a metà
   - `ORS_KEY` = la chiave OpenRouteService usata dalla sezione trasporti per cercare gli indirizzi e calcolare i km (è la stessa che aveva il progetto preventivo-trasporti)
   - (opzionale, se preferisci non hardcodarle nel codice) `SUPABASE_URL` e `SUPABASE_ANON_KEY`
3. Da qui in avanti, **ogni `git push` sul branch collegato aggiorna automaticamente il sito** — nessun altro passaggio richiesto.

### Nome del Worker e indirizzo del portale

Il campo `name` in [`wrangler.jsonc`](wrangler.jsonc) è anche il sottodominio pubblico: con `"name": "amministrazione"` il portale sta su `https://amministrazione.jacopo-ravaiolicri.workers.dev`. Cambiarlo **non rinomina** il Worker già esistente su Cloudflare: al primo deploy ne nasce uno nuovo e vuoto, mentre il vecchio resta online con i suoi secret. Quindi, dopo un cambio di nome:
1. ricrea sul nuovo Worker i secret del punto 2 (non vengono ereditati: senza, lettura AI, creazione utenti e km dei preventivi rispondono con un errore);
2. in Supabase → Authentication → URL Configuration aggiorna la **Site URL** e aggiungi il nuovo indirizzo ai **Redirect URLs** (`https://amministrazione.jacopo-ravaiolicri.workers.dev/**`), altrimenti il link di reset password non funziona;
3. verifica che il nuovo indirizzo funzioni e solo allora elimina il vecchio Worker dalla dashboard Cloudflare.

### Pubblicazione su Pages e dominio amministrazione.crigenova.it

Il portale deve stare su `https://amministrazione.crigenova.it`, ma il DNS di crigenova.it è gestito da Aruba e non da Cloudflare: un **Worker** accetta un dominio personalizzato solo se la zona è su Cloudflare, mentre un progetto **Pages** lo accetta anche con un semplice CNAME dal DNS esterno. Per questo lo stesso repo si pubblica anche come progetto Pages, **`amministrazione-crigenova`** (`https://amministrazione-crigenova.pages.dev` — `amministrazione.pages.dev` era già preso da altri). Il Worker resta attivo finché il dominio nuovo non funziona.

Cosa c'è nel repo per Pages:
- [`functions/_middleware.js`](functions/_middleware.js): su Pages fa il lavoro di `worker.js` — intestazioni di sicurezza e `no-cache` su ogni risposta, 405 sul metodo sbagliato, 404 in JSON sulle `/api/*` inesistenti (senza, Pages risponderebbe con index.html e stato 200). Le `/api/*` Pages le trova da solo dai file in `functions/api/`.
- [`functions/_lib/rotte.js`](functions/_lib/rotte.js) e [`functions/_lib/sicurezza.js`](functions/_lib/sicurezza.js): elenco delle route e intestazioni, usati sia da `worker.js` sia dal middleware, così le due pubblicazioni escono identiche. Un endpoint nuovo si aggiunge in `rotte.js`.
- [`tools/build-pages.mjs`](tools/build-pages.mjs): copia in `dist/` solo i file del sito, escludendo quello che elenca `.assetsignore` (lo stesso elenco del Worker). Pubblicando la radice del repo finirebbero scaricabili anche `supabase/`, `test/`, questo README.

Creazione del progetto (una volta sola, dalla dashboard Cloudflare → Workers & Pages → Create → **Pages** → Connect to Git):
1. repository `scadenziario-fatture-cri`, branch `main`, nome progetto **`amministrazione-crigenova`**;
2. Framework preset *None*, **Build command** `node tools/build-pages.mjs`, **Build output directory** `dist`, root directory vuota;
3. Settings → Variables and Secrets: gli stessi secret del Worker (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ORS_KEY`) — non si ereditano. In Settings → Runtime la compatibility date `2026-08-28`, come in `wrangler.jsonc`;
4. Custom domains → **Set up a custom domain** → `amministrazione.crigenova.it`, **prima** che il gestore del DNS aggiunga il record (col record ma senza questo passaggio il dominio risponde con errore 522);
5. al gestore di crigenova.it si chiede un solo record: `CNAME amministrazione → amministrazione-crigenova.pages.dev`;
6. quando il dominio risponde: in Supabase → Authentication → URL Configuration **Site URL** `https://amministrazione.crigenova.it` e nei **Redirect URLs** `https://amministrazione.crigenova.it/**` e `https://amministrazione-crigenova.pages.dev/**` (più quello del Worker finché resta acceso: il link dell'email torna all'indirizzo da cui è stato chiesto, e se non è nell'elenco Supabase ripiega sulla Site URL) (altrimenti il reset password porta al vecchio indirizzo). Controllo: `curl -D - -o /dev/null https://amministrazione.crigenova.it/js/app.js` deve mostrare `Content-Security-Policy`.

**Cache per versione (service worker).** La build di Pages scrive in `dist/sw.js` un'impronta del contenuto del sito e l'elenco dei file dell'avvio (`tools/versione-sw.mjs`). Ogni versione ha la sua cache e i file si servono da lì senza chiedere nulla alla rete: le visite successive non ricontrollano più i file uno per uno (misurato: da 33 richieste a zero). Dopo un deploy il browser trova il service worker nuovo e lo installa accanto al vecchio; se il portale è appena stato aperto e non c'è niente in sospeso si ricarica da solo sulla versione nuova, altrimenti compare l'avviso «È disponibile una versione nuova del portale» con il pulsante *Aggiorna*. In locale (`node server.js`) e sul Worker il segnaposto della versione resta tale e il service worker lavora come prima, sempre dalla rete.

Cambiando indirizzo cambia l'origine del sito: chi entra dal dominio nuovo deve rifare il login, e chi aveva installato l'app sul telefono deve reinstallarla da lì. Solo dopo che tutti usano il dominio nuovo si può eliminare il Worker (e con lui `worker.js` e `wrangler.jsonc`).

### Patch del 27/09/2026 (da eseguire nel SQL Editor)

- [`patch-2026-09-27-somme-periodo.sql`](supabase/patch-2026-09-27-somme-periodo.sql): i totali «Pagato/Incassato questo mese e quest'anno» delle dashboard li calcola il database (una riga invece di tutti i pagamenti del periodo). Senza la patch il sito funziona lo stesso, col calcolo di prima.
- [`patch-2026-09-27-sicurezza.sql`](supabase/patch-2026-09-27-sicurezza.sql): nessuno può cambiarsi da sé nome ed email (li usava il registro modifiche, che così diventava falsificabile) e il registro prende l'email dal login; la password provvisoria blocca l'accesso ai dati anche via API finché non viene cambiata; `consuma_quota` accetta solo i servizi veri; le funzioni interne non sono più chiamabili via RPC.

Entrambe sono idempotenti e `schema.sql` le contiene già.

### Patch del 18/10/2026 (da eseguire nel SQL Editor, PRIMA di pubblicare il codice)

- [`patch-2026-10-18-partita-iva.sql`](supabase/patch-2026-10-18-partita-iva.sql): la colonna `partita_iva` su fatture passive e attive. **Va eseguita prima del deploy**: il codice nuovo la scrive quando carica un XML, e senza la colonna il salvataggio delle fatture caricate fallirebbe.
- [`patch-2026-10-18-stato-e-autori.sql`](supabase/patch-2026-10-18-stato-e-autori.sql): lo stato di una fattura passiva lo calcola sempre il database da pagamenti e note di credito (un operatore non può più segnarla «pagata» da sé); una proposta di pagamento nasce solo «in attesa», e nome dell'autore e di chi decide li scrive il database; `created_by` non si può più falsificare.
- [`patch-2026-10-18-registro.sql`](supabase/patch-2026-10-18-registro.sql): il registro modifiche unico, vedi sotto.
- [`patch-2026-10-18-promemoria.sql`](supabase/patch-2026-10-18-promemoria.sql): le preferenze dei promemoria email, più (commentato in fondo) il timer giornaliero da attivare a mano.

Sono idempotenti e `schema.sql` le contiene già (tranne il timer, che dipende dal token).

### Patch del 19/10/2026 (da eseguire nel SQL Editor, PRIMA di pubblicare il codice)

- [`patch-2026-10-19-scadenze.sql`](supabase/patch-2026-10-19-scadenze.sql): la sezione Scadenze (riga in `sezioni`, tabella `scadenze`, policy) e la voce «Scadenze» nei promemoria email. Va eseguita **dopo** quelle del 18/10: aggancia il registro modifiche e l'autore forzato se ci sono.
- [`patch-2026-10-19-idee-telegram.sql`](supabase/patch-2026-10-19-idee-telegram.sql): le idee del Direttore e i collegamenti Telegram.

Dopo averle eseguite, la sezione Scadenze va assegnata alle persone dalla pagina Utenti e autorizzazioni, come le altre.

### Patch del 07/11/2026 (da eseguire nel SQL Editor, PRIMA di pubblicare il codice)

- [`patch-2026-11-07-f24-e-note-credito.sql`](supabase/patch-2026-11-07-f24-e-note-credito.sql): la colonna `tipo_documento` sulle fatture passive (`fattura` o `f24`) e la correzione di `note_credito`, che sul database in uso aveva ancora `fattura_id` e `importo` obbligatori della prima versione — per questo registrare una nota di credito passiva dall'app falliva sempre.

### Patch del 15/11/2026 (da eseguire nel SQL Editor, PRIMA di pubblicare il codice)

- [`patch-2026-11-15-revisione-esterna.sql`](supabase/patch-2026-11-15-revisione-esterna.sql), dalla revisione esterna dello stesso giorno:
  - **limite di tentativi per chi non ha fatto il login** (tabella `limiti_anonimi`, funzione `consuma_limite_anonimo`, chiamabile solo dal server): vale per l'accesso con nome e cognome e per i link dei centri di costo. Senza la patch i limiti non contano, ma niente si rompe;
  - **codice Telegram** da 10 caratteri invece di 8 esadecimali;
  - **messaggi Telegram doppi**: lo stesso aggiornamento rimandato da Telegram non salva l'idea due volte (`telegram_aggiornamenti`);
  - le due funzioni dei trigger su `auth.users` fissano il `search_path`;
  - **scadenza dei link dei centri di costo** (`link_scade_il`): si sceglie quando si crea il link (1, 3, 6 mesi, un anno o senza scadenza). I link creati prima restano senza scadenza.

È idempotente e `schema.sql` la contiene già.

### Patch del 18/11/2026 (da eseguire nel SQL Editor, PRIMA di pubblicare il codice)

- [`patch-2026-11-18-pagamenti-operatori.sql`](supabase/patch-2026-11-18-pagamenti-operatori.sql): **anche l'operatore registra e rimuove i pagamenti** delle fatture passive, dal chip di stato in tabella o dalla scheda della fattura, come già fa con note di credito e incassi. Ogni aggiunta e rimozione resta nel registro modifiche col nome di chi l'ha fatta. Le proposte di pagamento restano (confermarle o rifiutarle è dell'admin), così come il versamento delle ritenute. Un pagamento registrato a mano chiude l'unica proposta ancora in attesa sulla stessa fattura anche quando lo registra un operatore (funzione `chiudi_proposta_unica`): senza, la proposta restava aperta e confermarla dopo faceva un pagamento doppio. **Va eseguita prima del deploy**: senza, il pulsante compare ma il database rifiuta il pagamento dell'operatore.

È idempotente e `schema.sql` la contiene già.

**Accesso con nome e cognome.** Da questa versione l'endpoint `/api/email-accesso` non restituisce più l'email: il login con nome e password lo fa il server, che al browser rimanda solo la sessione, e il recupero della password per nome risponde sempre allo stesso modo. Da controllare una volta in Supabase → Authentication → Sign In / Providers che **«Allow new users to sign up»** sia spento: gli account li crea solo il super admin dal portale.

### Registro modifiche del portale

Ogni inserimento, modifica o cancellazione, in **tutte** le sezioni — preventivi, impegni, centri di costo, straordinari, permessi degli utenti, oltre alle fatture — finisce nella tabella `registro`, scritta da un trigger del database: chi, quando, su quale riga, e per le modifiche i campi cambiati con il valore di prima e di dopo. Lo legge solo il super admin, dalla voce **📜 Registro modifiche** del menu; nessuno lo può modificare o cancellare via API. Si conserva tre anni. I due registri storici dello scadenziario (Impostazioni → Registro) restano come sono.

### Promemoria email (facoltativi)

Ognuno li accende per sé dalla voce **🔔 Promemoria email** del menu (c'è per chi vede lo Scadenziario o il Direttore): ogni mattina o il lunedì, con quanti giorni d'anticipo, e su cosa — fatture passive in scadenza o scadute, fatture attive non incassate da oltre 90 giorni, impegni del Direttore. Si riceve solo quello che riguarda le sezioni a cui si ha accesso, e se non c'è niente da segnalare l'email non parte. Finché una persona non li accende, non riceve nulla.

Per farli funzionare servono tre cose, una volta sola:

1. **Un servizio di invio email.** [Resend](https://resend.com) o [Brevo](https://www.brevo.com), entrambi con un piano gratuito sufficiente. Il mittente va verificato presso il servizio: con Resend si verifica il dominio, con Brevo basta confermare un indirizzo.
2. **I secret del progetto Pages** (Settings → Variables and Secrets):
   - `RESEND_API_KEY`, oppure `BREVO_API_KEY`;
   - `PROMEMORIA_MITTENTE`, ad esempio `Amministrazione CRI Genova <amministrazione@crigenova.it>`;
   - `PROMEMORIA_TOKEN`, una stringa lunga e casuale (ad esempio l'output di `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`);
   - facoltativo: `PORTALE_URL`, se diverso da `https://amministrazione.crigenova.it`.
3. **Il timer giornaliero.** Pages non ha un cron suo, quindi è Supabase a chiamare `/api/promemoria` ogni mattina:
   - abilitare le estensioni `pg_cron` e `pg_net`;
   - eseguire il blocco commentato in fondo a `patch-2026-10-18-promemoria.sql`, con lo stesso `PROMEMORIA_TOKEN` al posto di `<TOKEN>`.

Dalla pagina dei promemoria il pulsante **Mandami una prova adesso** spedisce subito l'email a chi lo preme, anche quando non c'è niente in scadenza: è il modo per controllare che servizio e mittente siano configurati bene. Il limite è di dieci prove al giorno per persona.

### Controllo statico del codice

```bash
npm run lint
```

Lancia ESLint (scaricato al volo con `npx`, il progetto resta senza dipendenze; configurazione in [`eslint.config.mjs`](eslint.config.mjs)). Cerca soprattutto **variabili usate ma mai dichiarate**, l'errore che le prove non vedono quando nessuna carica quel file: il 18/10/2026 ne ha trovata una che bloccava la schermata per impostare la password. Gli errori vanno sempre corretti; gli avvisi (variabili inutilizzate) sono pulizia. Fra le prove di `npm test` ce n'è poi una, [`test/import.prove.mjs`](test/import.prove.mjs), che controlla che ogni nome importato esista davvero nel modulo da cui lo si prende.

## Gestire gli utenti dall'app

Tutto avviene in **Utenti e autorizzazioni** (voce in fondo alla barra laterale, visibile solo al super admin).

Da **Aggiungi un utente** si crea l'account con email, nome opzionale e già le sezioni che gli competono: l'app genera una password provvisoria mostrata una sola volta, da comunicare tu stesso al collega (telefono, di persona — non viene inviata via email). Al primo accesso l'app lo obbliga a impostarne una propria prima di poter entrare.

Sotto c'è l'elenco di tutti gli account: **un blocco per persona**, con nome, email e stato in testa e sotto una tendina **Nessuno / Sola visualizzazione / Operatore / Admin** per ogni sezione. Era una tabella con una colonna per sezione, e cresceva a ogni sezione nuova: alla settima usciva dalla pagina, e per assegnare un permesso bisognava scorrere di lato perdendo di vista la colonna dei nomi — cioè la sola cosa che dice *a chi* lo stai dando. Ora le tendine vanno a capo da sole e il nome resta sopra. Assegnare la prima sezione a un utente `in_attesa` lo attiva automaticamente. Il pulsante **Sospendi** blocca del tutto un accesso senza cancellarne i permessi, così riattivarlo non costringe a riassegnarli uno per uno. Due cose non si possono fare dall'app, di proposito: sospendere se stessi e creare un altro super admin (quel ruolo si assegna solo dal database, altrimenti chi gestisce gli utenti potrebbe auto-promuoversi).

**Sola visualizzazione.** Serve a chi deve consultare una sezione senza toccarla: un revisore, un consigliere, chi segue un progetto da fuori. Entra nella sezione, vede elenchi, schede, report e calendari come un operatore, può esportare e stampare, ma i comandi che inseriscono, modificano o cancellano non ci sono e le schede si aprono in consultazione; accanto al nome della sezione compare il segno *👁 Sola visualizzazione*. Si assegna sezione per sezione, quindi la stessa persona può essere operatore in una e lettore in un'altra. La regola sta in tre punti:

- **database** ([`patch-2026-11-27-sola-lettura.sql`](supabase/patch-2026-11-27-sola-lettura.sql), da eseguire **prima** di assegnare il primo lettore): `autorizzazioni.ruolo` accetta `lettore`; `ruolo_sezione()` lo restituisce così com'è, quindi le policy di lettura lo lasciano passare senza modifiche; ogni tabella di sezione ha tre policy *restrictive* (`sola_lettura_ins/upd/del`) che, in AND con quelle esistenti, gli negano insert, update e delete; `puo_scrivere()` e il codice per Telegram del Direttore passano dalla nuova `puo_modificare()`. È questa la protezione vera;
- **Worker**: lettura AI delle fatture e calcolo di indirizzi e percorsi dei trasporti rispondono 403 al lettore (non gli servono, e non spende la quota di tutti); il bot Telegram gli lascia leggere le idee con /idee ma non aggiungerne;
- **app**: il router mette la classe `sola-lettura` sul body e `ctx.solaLettura` alle viste; il CSS nasconde ogni controllo marcato `data-scrive`, e il client Supabase ([`js/lib/supabase.js`](js/lib/supabase.js)) ferma le scritture sulle tabelle della sezione con un messaggio chiaro — un UPDATE negato dalle RLS non dà errore, aggiorna zero righe, e la pagina direbbe «Salvato».

L'elenco delle tabelle protette è scritto due volte, nella patch (e in `schema.sql`) e nel client: [`test/sola-lettura.prove.mjs`](test/sola-lettura.prove.mjs) controlla che coincidano e che ogni tabella con policy di scrittura di sezione ci sia. **Quando si aggiunge una tabella di sezione va aggiunta a entrambi**, e i pulsanti nuovi che scrivono vanno marcati `data-scrive`.

Accanto a *Sospendi* c'è **Elimina**, che è un'altra cosa: cancella l'account per sempre da Supabase, con i suoi permessi, e non si può annullare. Per evitare un click di troppo su un elenco dove i blocchi si somigliano, la conferma chiede di **riscrivere l'email** della persona. Nella quasi totalità dei casi la scelta giusta è *Sospendi* — un collega che cambia servizio, qualcuno che non deve entrare per un po' —; *Elimina* ha senso per le registrazioni sbagliate, i doppioni e chi ha lasciato l'associazione.

Quello che l'eliminazione **non** porta via: le fatture, le assistenze, i trasporti e i preventivi che quella persona aveva inserito restano tutti, e perdono solo il collegamento al suo account (`created_by` diventa vuoto). Il registro modifiche continua a mostrare nome ed email di chi ha fatto ogni operazione, perché li salva come testo e non come riferimento all'account. Non si può eliminare se stessi né un altro super admin: in quel caso va prima tolto il ruolo dal database.

**Accesso con nome e cognome.** Quando più persone condividono una casella (per esempio genova.amministrazione@liguria.cri.it), Supabase vuole comunque un'email diversa per account: si usano gli alias «+» della casella (`genova.amministrazione+nayyab@…`), che Gmail recapita alla casella comune insieme ai link di recupero password. Per non dover ricordare l'alias, l'account può entrare scrivendo **nome e cognome** nel campo del login (maiuscole, accenti e ordine delle parole non contano). Il nome sta in `app_metadata.nome_accesso` dell'utente Supabase, che si scrive solo con la service role key (dalla dashboard: Authentication → utente → *Raw app metadata*); [`/api/email-accesso`](functions/api/email-accesso.js) riceve nome e password, fa il login al posto del browser e gli rimanda solo la sessione: l'email non esce mai, e nome sbagliato, password sbagliata o omonimi danno la stessa risposta (con un limite di tentativi per indirizzo e per nome). Gli account senza quel campo si trovano solo per email. Oggi lo hanno Duray Nayyab e Maria Rita Bassino (solo Scadenziario).

**Card nascoste.** In home il super admin vede sotto ogni card un interruttore, *👁 Visibile a tutti* / *🙈 Nascosta agli altri*. Una card nascosta sparisce dalla home di chi **non** è abilitato a quella sezione (niente card col lucchetto), mentre chi è abilitato continua a vederla; per il super admin resta, sbiadita e tratteggiata. È solo una scelta di cosa disegnare: la protezione dei dati resta quella delle autorizzazioni. Serve [`patch-2026-11-12-card-nascoste.sql`](supabase/patch-2026-11-12-card-nascoste.sql) (colonna `sezioni.nascosta`, modificabile solo dal super admin); senza, le card restano tutte visibili e l'interruttore dà errore.

Le **impostazioni di sezione** sono un'altra cosa: per lo scadenziario stanno in *Impostazioni scadenziario* (scadenza di default e registro modifiche) e le vede l'admin di quella sezione, non il super admin in quanto tale.

## Struttura del progetto

```
index.html                   pagina unica (SPA)
css/styles.css                stile
js/app.js                     router e shell del portale (home, sezioni, permessi)
js/sezioni.js                  elenco delle sezioni (icone, colori, rotte) e regole di accesso
js/sezioniIds.js               i soli id delle sezioni, letti anche dal Worker (creazione utenti)
js/config.js                   configurazione (URL/chiavi Supabase)
js/views/home.js                home del portale: la griglia da cui si sceglie la sezione
js/assistenze/                 sezione Assistenze sanitarie: preventivi per eventi
js/assistenze/calc.js           tariffario, calcolo dei turni e importo in lettere
js/assistenze/views/rubrica.js  la rubrica di questa sezione: il suo store e le sue parole
js/assistenze/views/sceltaCliente.js  il riquadro di scelta (rimanda a rubrica.js)
js/assistenze/lib/documento.js  il preventivo come blocchi, da cui derivano PDF e Word
js/formazione/                 sezione Formazione Esterna: preventivi per i corsi alle aziende
js/formazione/calc.js           catalogo dei corsi, listino/prezzo riservato, sconti e IVA
js/formazione/lib/documento.js  il preventivo dei corsi come blocchi (tabella, attestazioni, sede)
js/formazione/views/preventivo.js  editor: destinatario, corsi, sede, IVA e sconti
js/direttore/                  sezione Direttore: gli impegni della direzione
js/direttore/calc.js            livelli, scadenze, punteggio dell’elenco e griglia del mese
js/direttore/views/impegni.js   l’elenco, i quattro numeri in testa e la spunta rapida
js/direttore/views/impegno.js   la scheda: titolo, i due livelli, scadenza e dettagli
js/direttore/views/calendario.js  il mese delle scadenze e il dettaglio del giorno scelto
js/analisi/                    sezione Analisi: i centri di costo, con movimenti propri
js/analisi/calc.js              conti dei centri di costo (totali, periodi, ordine)
js/analisi/views/centri.js      il quadro d’insieme: una riga per attività
js/analisi/views/centro.js      il conto di una singola attività, movimento per movimento
js/analisi/views/movimento.js   la scheda di un movimento (entrata o uscita)
js/analisi/views/grafici.js     grafici SVG e tabella anno per anno
js/analisi/views/condividi.js   il link di sola lettura di un centro (crea, copia, cambia, disattiva)
js/pubblico/centroCondiviso.js  la pagina pubblica del link (conto.html)
js/lib/carta.js                 legge la carta intestata .dotx (immagini e testi)
js/lib/docxBlocchi.js           dai blocchi al .docx, sostituendo il corpo del modello
js/lib/stampaBlocchi.js         dai blocchi al foglio A4 per la stampa/PDF
js/lib/numeri.js                importo in lettere e arrotondamento ai centesimi
js/lib/importi.js               i campi con i decimali: la virgola si può scrivere e incollare
js/lib/rubrica.js               la rubrica (elenco, scheda, riquadro di scelta), una volta sola
js/lib/nomiClienti.js           quando due nomi sono lo stesso ente (usato da Clienti)
js/lib/zip.js                   zip minimale (scrittura e lettura): serve a .xlsx e .docx
js/vendor/supabase-js-*.js      il client Supabase, dentro il progetto e non su una CDN
test/                          le prove automatiche (npm test)
tools/backup.mjs               la copia di sicurezza del database (npm run backup)
tools/allinea-fatture-attive.mjs  allinea le fatture emesse al registro di fatturazione
assets/carta-intestata.dotx    modello Word ufficiale del Comitato
js/trasporti/                  sezione Trasporti lunghi: preventivi trasporti sanitari
js/trasporti/calc.js            il calcolo del preventivo (spesa reale, addebito, margine)
js/trasporti/lib/documento.js   il preventivo come blocchi: itinerario, dati del servizio, importo
js/trasporti/sezione.js         ingresso della sezione: carica impostazioni e smista alle viste
js/straordinari/               sezione Straordinari: registro delle ore chieste ai dipendenti
js/straordinari/calc.js         tipi, stati, calcolo delle ore e riepiloghi mensili
js/straordinari/views/registro.js   elenco del mese, filtri e ricerca
js/straordinari/views/riepilogo.js  griglia dipendenti × giorni, con chiusura del mese
js/straordinari/lib/export.js       Excel delle righe + stampa della griglia e dell'elenco
js/views/portaleUtenti.js       utenti e autorizzazioni di sezione (solo super admin)
js/views/sezioneVuota.js        segnaposto delle sezioni non ancora sviluppate / esterne
js/data/store.js               layer dati fatture PASSIVE: auth, fatture, pagamenti, log
js/data/storeAttive.js          layer dati fatture ATTIVE: fatture, incassi, log (tabelle indipendenti)
js/lib/                        helper: UI, client Supabase, parser XML (passive+attive), export
js/lib/documenti.js             helper condivisi fra i due editor (anteprima file, autocompletamento, id)
js/views/dashboard.js           dashboard fatture passive
js/views/fattura.js             editor fattura passiva
js/views/proposte.js            proposte di pagamento (operatore -> admin), solo passive
js/views/report.js              report/statistiche fatture passive (per fornitore + andamento mensile)
js/views/dashboardAttive.js     dashboard fatture attive
js/views/fatturaAttiva.js       editor fattura attiva (incl. sollecito di pagamento)
js/views/reportAttive.js        report/statistiche fatture attive (per cliente + andamento mensile)
js/views/clientiAttive.js       le grafie dei nomi cliente e la pagina che le unifica
js/views/registroModifiche.js   registro modifiche unificato (passive+attive), dentro Impostazioni
js/views/impostazioni.js        impostazioni dello scadenziario e registro modifiche (admin di sezione)
manifest.json                  manifest PWA (nome, icone, tema) — abilita "Aggiungi a schermata Home"
sw.js                          service worker: cache di riserva se la rete cade, sempre network-first
                               (il guscio dell'app è messo da parte all'installazione, così offline
                                si apre anche appena aggiunta alla schermata Home)
icons/                          icone PWA (192px, 512px)
functions/api/                 endpoint: proxy verso Gemini (passive+attive), creazione ed eliminazione utenti
functions/_lib/auth.js          verifica sessione/ruolo Supabase lato server
functions/_lib/gemini.mjs       nome del modello Gemini (condiviso con server.js)
supabase/schema.sql            schema database + RLS + trigger di audit log (passive+attive)
supabase/patch-...sql          correzioni da applicare a un database già esistente
worker.js                      entry point del Worker: instrada /api/* e serve gli asset statici
wrangler.jsonc                 configurazione del deploy Cloudflare
.assetsignore                  file esclusi dagli asset statici (node_modules, ecc.)
```

## Note sul funzionamento

- **Lettura automatica**: XML di fattura elettronica → letto localmente nel browser, gratuito e sempre accurato sui campi presenti nel tracciato. Sono accettati anche i file firmati `.xml.p7m` scaricati dal cassetto fiscale: l'XML viene estratto dalla busta di firma direttamente nel browser (la firma non viene verificata — il documento probante resta quello conservato a norma). PDF/immagini → inviati a Gemini (AI) tramite la function serverless, che tiene la chiave al sicuro lato server. Dalle rate di pagamento indicate nel documento si prende come scadenza la **prima data utile**, ignorando le rate che una data non ce l'hanno (nel tracciato è un campo facoltativo): ordinandole per stringa la data vuota finiva prima di quelle vere, il documento risultava senza scadenza e l'app gli applicava lo scadenzario di default — cioè una data che contraddiceva la fattura, senza dirlo.
- **F24**: nello scadenziario passivo una riga può essere una fattura o una rata di modello **F24** (imposte), scelta col campo *Tipo documento* in testa alla scheda. Per l'F24 le etichette diventano Descrizione, Rata / riferimento e Data documento e la lettura da file sparisce; scadenza, pagamenti e stato funzionano come per le fatture. In tabella la riga porta l'etichetta «F24», cercando `f24` si vedono solo quelle, e l'export Excel ha la colonna *Tipo*.
- **Duplicati**: al salvataggio l'app avvisa se esiste già una fattura con lo stesso numero dello stesso fornitore, e chiede conferma. Non è un blocco: reinserire volutamente un documento resta possibile.
- **Fornitore/cliente**: sono campi di testo libero (non c'è un'anagrafica), ma il campo suggerisce mentre si scrive i nomi già usati in archivio. Serve a non ritrovarsi "Enel SpA" ed "ENEL S.p.A." come due soggetti distinti nel Report, con il totale di quel fornitore spezzato in due. Il campo resta libero: un fornitore nuovo si scrive normalmente.
- **Ricerca, filtri ed export**: la tabella principale mostra le fatture dell'anno corrente più quelle ancora aperte di anni precedenti; le fatture chiuse più vecchie stanno nell'archivio in fondo alla pagina. Appena si cerca o si filtra qualcosa, però, **l'archivio viene incluso**: il pannello si popola coi risultati e il titolo dice quanti ne rientrano. Anche **Esporta Excel/PDF esportano sempre tutto ciò che rispetta i filtri**, archivio compreso.
- **Pagamenti/acconti**: ogni fattura può avere più pagamenti parziali; lo stato (da pagare / pagata parzialmente / pagata) si aggiorna automaticamente in base al totale pagato.
- **Fatture attive**: stesse funzionalità delle passive, tabelle e permessi indipendenti (vedi sopra). Gli **incassi** li registra direttamente anche l'operatore, come i pagamenti delle passive (dal 18/11/2026); qui però non esiste un flusso di "proposte". Il campo **sollecito** (data dell'ultimo sollecito di pagamento inviato al cliente) è puramente informativo: si aggiorna a mano dall'editor o con un click rapido dalla tabella, non invia nulla automaticamente. Le fatture attive non hanno una data di scadenza propria: il filtro temporale della dashboard e l'avviso "emesse da troppo tempo e non incassate" lavorano quindi sulla **data di emissione**, con la stessa soglia in giorni configurata in Impostazioni.
- **Registro modifiche**: ogni creazione, modifica, cancellazione di una fattura (e ogni pagamento aggiunto/rimosso) viene registrata automaticamente da un trigger del database — non è disattivabile dall'app, visibile in sola lettura solo agli admin.
- **Niente collegamento diretto al cassetto fiscale**: richiederebbe login SPID/CIE (non automatizzabile) o un accreditamento come intermediario SdI presso l'Agenzia delle Entrate (procedura complessa, sproporzionata per questo progetto). Il flusso previsto è: scarichi tu il PDF o l'XML dal cassetto fiscale, poi lo carichi qui.

## Note trasversali (valgono per tutte le sezioni)

- **Gli importi si scrivono all'italiana.** I campi con i decimali — importi delle fatture, pagamenti, prezzi, tariffe, km — accettano sia «55,50» sia «55.50», e capiscono anche «1.234,56». Non sono campi `type="number"`: quelli scartano in silenzio quello che non riconoscono, e **incollando** un importo con la virgola il campo restava vuoto. Succede anche su Chrome in italiano. Dove la lettura era `Number(v) || 0` si salvava **zero** senza un errore; nello scadenziario, che leggeva già con `parseEuro`, l'app rispondeva «indica un importo valido» su una cifra che era lì scritta. Adesso i campi sono di testo con `inputmode="decimal"` e si leggono tutti con `parseEuro` ([`js/lib/importi.js`](js/lib/importi.js)). I campi che contengono numeri interi (persone, notti, discenti, giorni) restano numerici: lì la virgola non c'entra, e una prova automatica controlla che l'elenco di quelli ammessi non cresca per distrazione.
- **Chi salva per secondo non cancella il lavoro del primo.** Tutte le sezioni salvano confrontando la versione da cui si era partiti (`updated_at`): se nel frattempo qualcun altro ha salvato lo stesso record, il salvataggio si ferma e l'app propone di ricaricare la versione aggiornata, invece di sovrascriverla.
- **Le impostazioni non ripiegano di nascosto sui valori di fabbrica.** Se la lettura delle impostazioni di una sezione fallisce (rete, permessi), la sezione mostra un errore: prima almeno una di esse restituiva i valori di default — tariffe e consumi di listino — come se fossero la configurazione vera del Comitato, e il preventivo usciva con numeri plausibili ma sbagliati.
- **Il client Supabase sta dentro il progetto** ([`js/vendor/`](js/vendor/)), non su una CDN. Prima veniva scaricato da `esm.sh` a ogni avvio: il portale non si apriva se quel sito era irraggiungibile, e chi lo avesse controllato avrebbe potuto eseguire codice proprio nella pagina che maneggia le credenziali. Di conseguenza la Content-Security-Policy non autorizza più nessun host esterno per gli script. Per aggiornarlo, le istruzioni sono in cima a [`js/lib/supabase.js`](js/lib/supabase.js).
- **La rubrica è una sola** ([`js/lib/rubrica.js`](js/lib/rubrica.js)): elenco, scheda e riquadro «Scegli dalla rubrica» sono lo stesso codice per assistenze e formazione, che gli passano soltanto il proprio store e le proprie parole (una sezione ha *clienti*, l'altra *committenti*: in italiano il genere si porta dietro articoli e participi, quindi le frasi sono parametri e non pezzi da incollare). **I dati restano separati**: due tabelle, due permessi — chi è abilitato solo alla formazione non vede i clienti delle assistenze. Unirle sarebbe un'altra cosa, con una migrazione e una decisione su chi può vedere cosa.
