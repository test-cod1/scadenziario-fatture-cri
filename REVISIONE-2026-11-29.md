# Revisione del portale Amministrazione — 29/11/2026

Controllo del codice di tutte le sezioni e prova del portale nel browser, su computer (1440 px) e su telefono (375 px), con un utente amministratore.
> **Aggiornamento del 29/11/2026, sera.** Sono state applicate tutte le correzioni di priorità alta (A1–A8) e queste di priorità media: M1, M2, M7, M12 (preset, ✕ e ↺), M15, M19, M21, M22. Per M15 resta da eseguire su Supabase `supabase/patch-2026-11-29-trasporti-cancellazione.sql`. Gli altri punti sono ancora da fare.

La revisione non ha modificato nessun dato. Oltre alle correzioni elencate nell'aggiornamento qui sopra, sono stati cambiati i tutorial (vedi in fondo).

Legenda: ✅ verificato a mano nel browser · 🔎 verificato leggendo il codice.

---

## 1. Priorità alta

| # | Dove | Problema | Correzione |
|---|---|---|---|
| A1 | Scadenziario, telefono (`css/styles.css:73`) ✅ | Su telefono **tutte le pagine dello Scadenziario escono dallo schermo a destra** (contenuto largo 616–880 px su 375). Restano tagliati sottotitolo, avvisi, card e interruttore «Biscione». Succede perché `.main` è un elemento di griglia con `min-width:auto` e la tabella lo allarga. | Aggiungere `min-width:0` a `.main`. Provato nel browser: la pagina torna larga 343 px e la tabella scorre dentro il suo riquadro. |
| A2 | Barra in basso dello Scadenziario, telefono ✅ | Il selettore «Fatture Passive / Fatture Attive» copre le icone del menu in basso: il selettore occupa 723–758 px, le icone 740–768. | Mettere il selettore sopra la barra senza sovrapporli, ad esempio aggiungendo all'altezza della barra quella del selettore. |
| A3 | Telefono, tutto il portale (`styles.css:349`) 🔎 | Sotto gli 820 px piede e menu secondario sono nascosti: **manca il pulsante «Esci»**. Non si raggiungono nemmeno Utenti e autorizzazioni, i Registri, Promemoria e Impostazioni. | Aggiungere alla barra in basso una voce «Altro» con Esci e le pagine del portale. |
| A4 | Importi in tutto il portale ✅ | Gli importi tra 1.000 e 9.999 escono **senza il punto delle migliaia** («1737,52 €»), quelli più grandi col punto («17.150,00 €»), anche nella stessa colonna. Dipende da una regola del formato italiano del browser (`toLocaleString('it-IT')`). | In `fmtEuro` e negli export usare `useGrouping: 'always'`, oppure aggiungere il separatore a mano. |
| A5 | Trasporti, pernottamento (`trasporti/calc.js:114`) 🔎 | Il campo «€ a persona / notte» dice di essere «alternativo alle camere», ma il calcolo somma i due importi. Con 2 notti, 2 camere a 80 € e 4 persone a 40 €, il preventivo porta 640 € invece di 320. | Usare la tariffa a persona solo quando quella a camera è vuota, oppure cambiare il testo. |
| A6 | Straordinari, registrazione (`registrazione.js:250`) 🔎 | Nessuna protezione contro il doppio clic: «Salva e nuova» premuto due volte crea due righe uguali e raddoppia le ore. | Disabilitare i pulsanti mentre il salvataggio è in corso. |
| A7 | Report Fatture Attive → clic su un cliente (`reportAttive.js:217`) 🔎 | Il report raggruppa i clienti per P.IVA, ma il clic passa solo il nome come ricerca libera. Le fatture scritte con un'altra grafia non compaiono, e compaiono invece fatture di altri clienti che citano quel nome nelle note. Nelle passive questo problema è già stato corretto. | Usare lo stesso filtro per soggetto (P.IVA) delle passive, con la fascia «Solo le fatture di…». |
| A8 | Editor singolo di una fattura, passive e attive (`fattura.js:227`, `fatturaAttiva.js:117`) 🔎 | Con «Compila da file» la P.IVA viene letta dall'XML o dall'AI e poi **non viene salvata**. Il caricamento multiplo invece la salva. Senza P.IVA la fattura finisce in un gruppo a parte nei report, e falliscono il controllo dei doppioni e l'abbinamento delle note di credito. | Mettere `partita_iva` nel salvataggio, come nel caricamento multiplo. |

## 2. Priorità media

**Scadenziario**
- **M1** 🔎 Una nota di credito inserita a mano può superare il residuo senza nessun avviso. La fattura diventa «stornata» e l'eccedenza sparisce (`fattura.js:766`, `fatturaAttiva.js:535`). Serve la stessa conferma che c'è per i pagamenti.
- **M2** 🔎 Nello storico delle Proposte, la data «Quando» è in UTC: una decisione presa alle 00:40 risulta del giorno prima (`proposte.js:159`).
- **M3** 🔎 Il Registro modifiche «Tutte» unisce le ultime 300 righe delle passive e le ultime 300 delle attive. Il risultato sembra completo, ma può mancare un intero periodo di una delle due (`registroModifiche.js:102`).
- **M4** 🔎 «Esporta PDF» apre la finestra solo dopo aver scaricato l'archivio. Con la rete lenta il browser la blocca come popup (`dashboard.js:491`, `export.js:50`).
- **M5** 🔎 Il «Testo per il presidente» dell'operatore contiene solo le sue proposte, ma sembra il totale di tutte (`proposte.js:59`).
- **M6** 🔎 Nella pagina Clienti, per chi non è admin, le colonne delle varianti sono sfalsate: la griglia ha 5 colonne ma gli elementi sono 4 (`styles.css:1148`).

**Portale e utenti**
- **M7** 🔎 Un utente **sospeso viene riattivato in silenzio** se l'admin gli cambia un qualsiasi permesso (`portaleUtenti.js:224`). Il codice va corretto: deve riattivare solo gli account mai attivati, oppure chiederlo.
- **M8** 🔎 Se la lettura del profilo fallisce (rete, token), un utente attivo vede «Account non ancora abilitato» (`data/store.js:25`). Meglio mostrare «Impossibile verificare l'account, riprova».
- **M9** 🔎 Il Registro accessi al portale non riconosce le tabelle `richieste_patenti`, `ritenute_versamenti`, `corsi_formazione` e `dati_fatturazione`: compaiono con sezione «—» e non si possono filtrare (`registroPortale.js:14`).
- **M10** 🔎 La barra in basso della home, su telefono, ha 12 voci in 375 px, comprese quelle col lucchetto: risultano illeggibili.
- **M11** 🔎 La PWA installata su iPhone usa `viewport-fit=cover` ma non gestisce `safe-area-inset`, quindi il contenuto finisce sotto la barra di stato e sotto l'indicatore home.

**Trasporti**
- **M12** 🔎 I preset di tariffa (1,15 / 1,20 / 1,30), la «✕» su tappe e materiali e «↺» non segnano la modifica: si può uscire senza avviso e perdere la modifica.
- **M13** 🔎 Stampa e Word dall'elenco non applicano la compatibilità per i preventivi vecchi: escono senza pasti, pernottamento e materiale, mentre l'editor li mostra.
- **M14** 🔎 Le impostazioni (tariffa €/km…) non si rileggono mai durante la sessione. Le altre sezioni le rileggono ogni 5 minuti.
- **M15** 🔎 Il 🗑️ Elimina preventivo è visibile a ogni operatore. In Formazione e Assistenze è solo per l'admin.
- **M16** 🔎 Ricerca indirizzi: `boundary.country` esclude Malta, Cipro, Liechtenstein e i Paesi extra-UE, anche se il commento dice il contrario.

**Assistenze, Straordinari, Scadenze, Direttore, Analisi**
- **M17** 🔎 Assistenze: con l'oggetto vuoto il documento stampa «…di assistenza sanitaria — .» (`assistenze/lib/documento.js:62`).
- **M18** 🔎 Straordinari: svuotando le causali e salvando ricompaiono le 8 di partenza, anche se la pagina promette «il campo resterà libero».
- **M19** 🔎 Scadenze ricorrenti mensili dal 31: diventano il 28/02 e poi restano al 28 per sempre (`scadenze/calc.js:69`).
- **M20** 🔎 Scadenze, «Annulla» dopo «fatto»: può cancellare una scadenza successiva che esisteva già. Se c'è un errore lo schermo non si aggiorna (`elenco.js:154`).
- **M21** 🔎 Direttore: l'editor dell'impegno non protegge il tasto «indietro» del browser o del telefono, quindi il testo si perde senza nessuna domanda (`impegno.js:331`).
- **M22** 🔎 Analisi: il saldo negativo usa la classe `stat danger`, che non esiste nel CSS: la card di un'attività in perdita non diventa rossa, né nel portale né nel link pubblico.

## 3. Priorità bassa e coerenza fra sezioni

**Coerenza Passive / Attive**
- 🔎 «Pagato quest'anno» filtra la tabella, «Incassato quest'anno» no.
- 🔎 Per chi ha la sola visualizzazione, nelle passive la matita diventa 👁 «Apri la fattura», nelle attive sparisce (`dashboardAttive.js:431`).
- 🔎 Metodo di pagamento preimpostato: in alcuni moduli c'è il bonifico, in altri nessun metodo (aggiungi pagamento delle passive, caricamento multiplo, nuova fattura attiva).
- ✅ Ordinamento per data: a parità di data le fatture non sono ordinate per numero (327, 326, 325, 328).
- 🔎 L'impostazione «Scadenza di default» regola anche l'avviso «emesse da oltre N giorni» delle attive, ma la pagina non lo dice.
- 🔎 Il PDF delle passive somma le rate F24 ai totali, il Report le tiene a parte.

**Testi**
- ✅ «70 fattura/e scadute», «1 fatture», «1 fatture in ritardo»: serve un aiuto per il plurale (`dashboard.js`, `dashboardAttive.js`, `report*.js`, `fattura*.js`).
- 🔎 Pagina Proposte: il testo dice «cliccando sullo stato», e conta le proposte chiamandole «fatture».
- 🔎 Promemoria email: «scaduta il …» anche per impegni e fatture (`functions/_lib/promemoria.js:86`).
- 🔎 La descrizione del `manifest.json` elenca 5 sezioni su 11.

**Grafica**
- ✅ Due rossi: card Scadenziario e favicon `#e30613`, mentre `--cri-red`, `theme-color` e pagina offline usano `#EE0000`. Il manuale ne vuole uno solo.
- 🔎 Chip «Pagata parz.» rosso e «Da pagare» ambra: il parziale sembra più grave del non pagato.
- 🔎 Direttore e Scadenze: le card «Scaduti» sono ambra e quelle «Questa settimana» rosse. Va invertito.
- 🔎 Trasporti: il preset di tariffa scelto non si evidenzia (`.active` non viene assegnata), e la freccia `.chev` delle schede richiudibili non ruota.
- 🔎 Toast e avviso «versione nuova» coprono la barra in basso su telefono.
- 🔎 Patenti su telefono: il numerino delle richieste di supporto non si vede dentro la sezione.
- 🔎 Stampa: la firma con `margin-left:100mm` esce dallo schermo nell'anteprima da telefono. Word giustifica i paragrafi, il PDF no.
- 🔎 Straordinari, elenco stampato: `colspan` 8 su 6 colonne. Assistenze, riga «Nessun turno»: un `colspan` in meno.
- 🔎 Pagina Clienti: `<p class="hint">` resta senza stile.

**Calcoli minori**
- 🔎 Trasporti: la durata può risultare «1h 60m». L'etichetta «Medico (Xh × tariffa)» resta anche con il totale scritto a mano. La nota «+ rimborsi» compare su una riga che i rimborsi non li contiene.
- 🔎 Formazione: con tutti i corsi «da definire» lo sconto si applica alla sola trasferta, e il totale salvato non coincide con il documento.
- 🔎 Straordinari: con lo stesso orario di inizio e fine si contano 24 ore; «7:75» viene accettato come 8,25.
- 🔎 Analisi: la tendina degli anni non si aggiorna dopo il primo movimento di un anno nuovo. Il link pubblico con più di 1000 movimenti può duplicare o saltare righe.
- 🔎 Procedure: due spunte nello stesso istante possono perdersi; due passaggi con lo stesso testo si spuntano insieme; un URL seguito da un apostrofo si rompe.

**Robustezza e accessibilità**
- 🔎 `.single()` su una riga cancellata mostra l'errore tecnico «Cannot coerce…» invece di «non trovato» (Direttore, Scadenze, Procedure, Trasporti).
- 🔎 Analisi: il salvataggio non controlla le modifiche simultanee (`updated_at`), come fanno le altre sezioni.
- 🔎 Note di credito: se la cancellazione della testata fallisce, resta una nota invisibile e nessuno viene avvisato.
- 🔎 Pagine pubbliche: un link troncato (`%` spezzato) lascia lo spinner per sempre. `conto.html` non carica `telefono.js`.
- 🔎 Etichette dei moduli senza `for` (login, fatture, utenti). Pulsanti ✏️/🗑️ senza `aria-label`. Righe degli elenchi cliccabili solo col mouse. Ordinamento del Report non usabile da tastiera. L'interruttore Biscione sta dentro una card cliccabile.
- 🔎 Commenti sbagliati nel codice: `fatturaAttiva.js:393`, `prezzo-eu.js:41`, `pubblico/patenti.js:566`, «Cinque passi», «sono quattro».

---

## 4. Tutorial: cosa è stato aggiornato

**Scadenziario: ora ci sono due tutorial.** Il pulsante 🎓 avvia quello della parte in cui ti trovi:
- **Fatture Passive** (14 passi per l'admin): avvisi; le quattro card, tutte cliccabili, con l'interruttore Biscione; caricamento da PDF/XML con la ritenuta e trascinamento dei file; filtri; elenco con il segno RA; caselle per sommare più fatture con «Copia importo» e «Segna come pagate»; archivio; Proposte; Ritenute; Report; Impostazioni.
- **Fatture Attive** (12 passi per l'admin): avviso degli incassi in ritardo oltre i 60 giorni; card; caricamento; filtri per data fattura; incasso (bonifico proposto), sollecito e note dalla riga; archivio; Report clienti; Clienti; Impostazioni.

Nel tutorial vecchio c'erano tre errori, ora corretti:
- diceva che l'elenco contiene «solo le fatture ancora aperte»;
- diceva che solo «le prime tre card» sono cliccabili;
- a chi ha la sola visualizzazione diceva che le Proposte erano vuote, mentre le vede tutte.

**Altre sezioni:**
- **Analisi**: riscritto. Aggiunti la data di ultima modifica sulle card, la condivisione spiegata per ruolo e i pulsanti dell'admin.
- **Formazione**: per chi ha la sola visualizzazione non si parla più di pulsanti che non vede. Il filtro dei corsi è descritto come filtro per stato e anno. Aggiunti nuovo committente, aggiungi corso e salva impostazioni.
- **Assistenze**: corretto il riquadro dei numeri, che conta solo i preventivi inviati e confermati. Aggiunte la copia, la rubrica e il tariffario.
- **Trasporti**: aggiunti mezzi, prezzi del carburante e salvataggio delle impostazioni.
- **Procedure**: aggiunti card e sottocard, barra di avanzamento, documenti e stampa.
- **Patenti, Scadenze, Direttore, Sturline**: aggiunti i pulsanti mancanti (🗑️, «Scadenza in questa data», barra delle Idee) e i nomi esatti delle pagine.
- **Straordinari**: già allineato.

Le prove automatiche passano (397 su 397), comprese due prove nuove sui due tutorial dello Scadenziario.
