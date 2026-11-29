import { preventivi } from '../data/store.js';
import { calcola, inLettere, oreTurno, nonNegativo } from '../calc.js';
import { fmtOre, etichettaSconto } from '../lib/documento.js';
import { el, clear, esc, toast, confirmDialog, fmtEuro, todayISO, sommaGiorniISO } from '../../lib/ui.js';
import { collegaOrologio } from '../../lib/orologio.js';
import { sorvegliaUscita, armaGuardiaIndietro } from '../../lib/uscita.js';
import { INIZIO_ANNO, dataAmmessa, MSG_DATA } from '../date.js';
import { CAMPO_DECIMALE, testoDecimale, leggiDecimale, leggiDecimaleO0 } from '../../lib/importi.js';
// Import statico, non import() al clic: la stampa apre una finestra, e Safari
// la blocca come popup se prima del window.open c'è un'attesa (27/09/2026).
import { anteprimaPreventivo, stampaPreventivo } from '../lib/stampa.js';
import { cardDatiFatturazione, perDestinatario } from '../../lib/linkFatturazione.js';

// ============================================================
//  EDITOR DEL PREVENTIVO DI ASSISTENZA
//  Tre blocchi in fila: a chi va il preventivo, quali voci del tariffario si
//  usano, e il calendario dei turni — che è anche il calcolo, perché il
//  totale esce da lì. A destra il riepilogo si aggiorna a ogni modifica.
// ============================================================

const avvisaData = () => toast(MSG_DATA, 'err');

export async function renderPreventivo(view, id, ctx) {
  const imp = ctx.imp;
  // Sola visualizzazione (ruolo 'lettore'): un preventivo esistente si apre in
  // consultazione — campi spenti, niente Salva, niente rubrica — mentre
  // anteprima, stampa e Word restano. Uno nuovo non si può creare: al posto
  // del modulo, un avviso.
  const solaLettura = !!ctx.solaLettura;
  if (!id && solaLettura) {
    view.appendChild(el(`<div class="empty-state"><div class="big">👁</div>
      <p>Hai accesso alle assistenze in sola visualizzazione: non puoi creare nuovi preventivi.<br>
      <a href="#/assistenze/preventivi">Vai all'elenco dei preventivi</a></p></div>`));
    return;
  }
  let prev;
  if (id) {
    try { prev = await preventivi.get(id); }
    catch (e) { view.appendChild(el(`<div class="empty-state"><div class="big">⚠️</div><p>Preventivo non trovato: ${esc(e.message)}</p></div>`)); return; }
    prev.voci = prev.voci || [];
    prev.calendario = prev.calendario || [];
  } else {
    prev = nuovoPreventivo(imp);
  }

  const head = el(`<div class="page-head">
    <div>
      <h1>${solaLettura ? 'Preventivo' : id ? 'Modifica preventivo' : 'Nuovo preventivo'} <span class="chip" id="salvataggio" hidden></span></h1>
      <p>Assistenza sanitaria a manifestazioni ed eventi${solaLettura ? ' · in sola visualizzazione' : ''}</p>
    </div>
    <div class="inline">
      <a class="btn" href="#/assistenze/preventivi">← Elenco</a>
      <button class="btn" id="btn-anteprima">👁 Anteprima</button>
      <button class="btn" id="btn-word">📄 Word</button>
      <button class="btn" id="btn-pdf">🖨️ Stampa / PDF</button>
      <button class="btn primary" id="btn-save" title="Salva (Ctrl+S)" data-scrive>💾 Salva</button>
    </div>
  </div>`);
  view.appendChild(head);

  // Diventa true alla prima modifica e torna false quando si salva: da qui
  // dipendono l'avviso in uscita e l'etichetta accanto al titolo (come nella
  // formazione), che dice se quello che si vede è già registrato.
  let sporco = false;
  const etichetta = head.querySelector('#salvataggio');
  function mostraSalvataggio() {
    etichetta.hidden = !sporco && !prev.id;
    etichetta.className = 'chip ' + (sporco ? 'warn' : 'ok');
    etichetta.textContent = sporco ? '● Modifiche non salvate' : '✓ Salvato';
  }
  const modificato = () => { sporco = true; armaGuardiaIndietro(); mostraSalvataggio(); };
  mostraSalvataggio();

  const editor = el(`<div class="editor"><div class="col-main"></div><div class="summary"></div></div>`);
  view.appendChild(editor);
  const main = editor.querySelector('.col-main');
  const summary = editor.querySelector('.summary');

  // ---------- destinatario ----------
  const cDest = card('Destinatario', `
    <div class="rubrica-azioni" data-scrive>
      <button class="btn sm" id="btn-rubrica" type="button">📇 Scegli dalla rubrica</button>
      <button class="btn sm" id="btn-salva-cliente" type="button">➕ Salva in rubrica</button>
      <span class="mini">i clienti si riusano da un preventivo all'altro</span>
    </div>
    <div class="form-row">
      <div class="field"><label>Cliente / ente</label>
        <input type="text" id="cliente" value="${esc(prev.cliente || '')}"></div>
      <div class="field"><label>Codice fiscale / P.IVA</label><input type="text" id="cliente_cf" value="${esc(prev.cliente_cf || '')}"></div>
    </div>
    <div class="field"><label>Indirizzo</label><input type="text" id="cliente_indirizzo" value="${esc(prev.cliente_indirizzo || '')}"></div>
    <div class="form-row three">
      <div class="field"><label>Referente</label><input type="text" id="referente" value="${esc(prev.referente || '')}"></div>
      <div class="field"><label>Email</label><input type="text" id="referente_email" value="${esc(prev.referente_email || '')}"></div>
      <div class="field"><label>Telefono</label><input type="text" id="referente_telefono" value="${esc(prev.referente_telefono || '')}"></div>
    </div>`);
  main.appendChild(cDest);

  // ---------- evento ----------
  main.appendChild(card('Servizio', `
    <div class="field"><label>Oggetto — di quale evento si tratta</label>
      <input type="text" id="oggetto" placeholder="es. Torneo giovanile di pallavolo del 12 aprile 2026" value="${esc(prev.oggetto || '')}">
      <div class="hint">Finisce nella riga «Oggetto:» del documento, dopo la formula fissa.</div></div>
    <div class="field"><label>Luogo</label><input type="text" id="luogo" placeholder="es. Palasport di Genova, via …" value="${esc(prev.luogo || '')}"></div>
    <div class="form-row">
      <div class="field"><label>Data del documento</label><input type="date" id="data_documento" min="${INIZIO_ANNO}" value="${esc(prev.data_documento || todayISO())}"></div>
      <div class="field"><label>Stato</label><select id="stato">
        ${['bozza', 'inviato', 'confermato', 'annullato'].map(s => `<option value="${s}" ${prev.stato === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
      </select></div>
    </div>`));

  // ---------- voci ----------
  const cVoci = card('Voci del preventivo', `
    <p class="hint" style="margin:0 0 12px">Scegli cosa serve per questo servizio. I prezzi arrivano dal tariffario (Impostazioni) e qui restano modificabili: la modifica vale solo per questo preventivo.</p>
    <div id="voci"></div>`);
  main.appendChild(cVoci);

  // ---------- calendario ----------
  const cCal = card('Calendario dell\'assistenza', `
    <p class="hint" style="margin:0 0 12px">Una riga per turno. Le ore si calcolano dagli orari (un turno che scavalca la mezzanotte è gestito), e il totale è ore × tariffa × quantità. Il calendario viene riportato anche nel preventivo.<br>Il campo sotto al nome di ogni voce riempie quella colonna su <b>tutti</b> i turni in una volta sola.</p>
    <div class="tbl-wrap"><table class="tbl cal-tbl"><thead></thead><tbody></tbody></table></div>
    <div class="cal-azioni" data-scrive>
      <button class="btn sm" id="add-turno" type="button">➕ Aggiungi turno</button>
      <span class="mini">oppure tutti i giorni</span>
      <input type="date" id="da-data" min="${INIZIO_ANNO}" aria-label="dal giorno">
      <span class="mini">→</span>
      <input type="date" id="a-data" min="${INIZIO_ANNO}" aria-label="al giorno">
      <button class="btn sm" id="add-intervallo" type="button">Aggiungi</button>
    </div>
    <div class="hint" id="cal-avvisi"></div>`);
  main.appendChild(cCal);

  // ---------- sconto ----------
  main.appendChild(card('Sconto', `
    <p class="hint" style="margin:0 0 12px">Facoltativi, e utilizzabili anche insieme: la percentuale si calcola sul totale, l'importo fisso si toglie da quello che resta. Nel documento compaiono il totale pieno, gli sconti applicati e il totale da corrispondere.</p>
    <div class="form-row">
      <div class="field"><label>Sconto in percentuale (%)</label>
        <input ${CAMPO_DECIMALE} id="sconto_percentuale" value="${testoDecimale(prev.sconto_percentuale)}" placeholder="0"></div>
      <div class="field"><label>Sconto in valore (€)</label>
        <input ${CAMPO_DECIMALE} id="sconto_valore" value="${testoDecimale(prev.sconto_valore)}" placeholder="0,00"></div>
    </div>
    <div class="hint" id="sconto-hint"></div>`));

  // ---------- note ----------
  main.appendChild(card('Note', `<textarea id="note" rows="3" placeholder="Testo libero, compare nel preventivo prima dei saluti…">${esc(prev.note || '')}</textarea>`));

  // ---------- dati di fatturazione dal cliente ----------
  // Il link da mandare al cliente, che compila da sé i dati per la fattura;
  // finisce anche nel documento (vedi js/lib/linkFatturazione.js). I dati
  // ricevuti si riportano nel destinatario con un clic.
  const { card: cFatt } = cardDatiFatturazione({
    sezione: 'assistenze', prev,
    onLink: (url) => { prev._linkFatturazione = url; },
    onUsa: (d) => {
      for (const [campo, valore] of Object.entries(perDestinatario(d))) if (valore) scrivi(campo, valore);
      aggiorna();
      toast('Destinatario aggiornato con i dati del cliente: ricordati di salvare', 'ok');
      cDest.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  });
  main.appendChild(cFatt);

  // ------------------------------------------------------------------
  //  Aggancio dei campi semplici: scrivono direttamente sull'oggetto
  // ------------------------------------------------------------------
  for (const campo of ['cliente', 'cliente_cf', 'cliente_indirizzo', 'referente', 'referente_email',
    'referente_telefono', 'oggetto', 'luogo', 'stato', 'note']) {
    const input = view.querySelector('#' + campo);
    input.addEventListener('input', () => { prev[campo] = input.value; aggiorna(); });
    input.addEventListener('change', () => { prev[campo] = input.value; aggiorna(); });
  }
  prev.data_documento = prev.data_documento || todayISO();

  // ------------------------------------------------------------------
  //  RUBRICA
  //  Scegliere un cliente riempie il destinatario; "Salva in rubrica" fa il
  //  contrario, e mette in rubrica quello che si è appena scritto. I dati
  //  restano comunque copiati dentro il preventivo: correggere una scheda in
  //  rubrica non tocca i documenti già mandati.
  // ------------------------------------------------------------------
  function scrivi(campo, valore) {
    const input = view.querySelector('#' + campo);
    if (!input) return;
    input.value = valore || '';
    prev[campo] = input.value;
  }

  cDest.querySelector('#btn-rubrica').addEventListener('click', async () => {
    const { scegliCliente } = await import('./sceltaCliente.js');
    const c = await scegliCliente();
    if (!c) return;
    scrivi('cliente', c.nome);
    scrivi('cliente_cf', c.cf);
    scrivi('cliente_indirizzo', c.indirizzo);
    // Il referente è la persona di contatto per QUESTO evento: si prende
    // dalla rubrica solo se non l'hai già scritto tu.
    if (!prev.referente) {
      scrivi('referente', c.referente);
      scrivi('referente_email', c.referente_email);
      scrivi('referente_telefono', c.referente_telefono);
    }
    aggiorna();
    toast(`Destinatario compilato da «${c.nome}»`, 'ok');
  });

  cDest.querySelector('#btn-salva-cliente').addEventListener('click', async () => {
    if (!prev.cliente) { toast('Scrivi prima il nome del cliente', 'err'); return; }
    const { schedaCliente } = await import('./rubrica.js');
    // La scheda si apre già compilata con quello che c'è nel preventivo: si
    // controlla, si aggiunge quello che manca e si salva.
    schedaCliente({
      nome: prev.cliente,
      cf: prev.cliente_cf,
      indirizzo: prev.cliente_indirizzo,
      referente: prev.referente,
      referente_email: prev.referente_email,
      referente_telefono: prev.referente_telefono,
    });
  });

  // La data del documento sta fuori dal ciclo qui sopra perché una data
  // troppo indietro va rifiutata: il campo torna al valore di prima invece di
  // registrare l'anno sbagliato.
  const campoData = view.querySelector('#data_documento');
  campoData.addEventListener('change', () => {
    if (!dataAmmessa(campoData.value)) { avvisaData(); campoData.value = prev.data_documento || ''; return; }
    prev.data_documento = campoData.value;
    aggiorna();
  });

  // I due sconti sono campi numerici indipendenti: vuoto significa "nessuno
  // sconto di questo tipo", e si salva come null invece che come zero.
  for (const campo of ['sconto_percentuale', 'sconto_valore']) {
    const input = view.querySelector('#' + campo);
    input.addEventListener('input', () => {
      prev[campo] = leggiDecimale(input.value);
      aggiorna();
    });
  }

  function disegnaVoci() {
    const zona = cVoci.querySelector('#voci');
    clear(zona);
    // Alle voci del tariffario si aggiungono quelle usate in questo preventivo
    // che nel frattempo dal tariffario sono state tolte: continuavano a
    // contare nel totale e a comparire nel documento, ma dall'editor erano
    // invisibili — non si potevano né correggere né rimuovere.
    const fuoriTariffario = prev.voci.filter(v => !imp.tariffe.some(t => t.id === v.id));
    for (const t of [...imp.tariffe, ...fuoriTariffario]) {
      const orfana = fuoriTariffario.includes(t);
      const attiva = prev.voci.find(v => v.id === t.id);
      // La voce attiva a prezzo zero si segnala anche qui, accanto al campo da
      // correggere: il banner nel riepilogo dice che il problema c'è, questo
      // dice dove mettere le mani.
      const aZero = !!attiva && !Number(attiva.prezzo);
      const riga = el(`<div class="voce-row${aZero ? ' senza-prezzo' : ''}">
        <label class="chk"><input type="checkbox" ${attiva ? 'checked' : ''}> <b>${esc(t.nome)}</b></label>
        <span class="mini">${t.tipo === 'fissa' ? 'prezzo fisso' : 'a ore'}${orfana ? ' · non più in tariffario' : ''}</span>
        <div class="field" style="margin:0;max-width:150px">
          <input ${CAMPO_DECIMALE} value="${testoDecimale(attiva ? attiva.prezzo : t.prezzo)}" ${attiva ? '' : 'disabled'}
            title="${aZero ? 'Questa voce è a 0 €: non incide sul totale' : ''}">
        </div>
        <span class="mini">${t.tipo === 'fissa' ? '€ cad.' : '€/ora'}</span>
        <span class="mini avviso-zero" ${aZero ? '' : 'hidden'}>manca il prezzo</span>
      </div>`);
      const [chk, prezzo] = [riga.querySelector('input[type=checkbox]'), riga.querySelector('input[inputmode=decimal]')];
      chk.addEventListener('change', () => {
        if (chk.checked) prev.voci.push({ ...t, prezzo: nonNegativo(leggiDecimaleO0(prezzo.value)) });
        else prev.voci = prev.voci.filter(v => v.id !== t.id);
        disegnaVoci(); disegnaCalendario(); aggiorna();
      });
      prezzo.addEventListener('input', () => {
        const v = prev.voci.find(x => x.id === t.id);
        if (!v) return;
        v.prezzo = nonNegativo(leggiDecimaleO0(prezzo.value));
        // Si aggiorna il segno sulla riga senza ridisegnarla: mentre si
        // scrive il prezzo, il campo deve restare sotto le dita.
        const manca = !v.prezzo;
        riga.classList.toggle('senza-prezzo', manca);
        riga.querySelector('.avviso-zero').hidden = !manca;
        aggiorna();
      });
      zona.appendChild(riga);
    }
    if (!imp.tariffe.length) {
      zona.appendChild(el('<div class="banner warn"><div class="bi">⚠️</div><div>Il tariffario è vuoto: aggiungi le voci in <b>Impostazioni</b>.</div></div>'));
    }
  }

  function disegnaCalendario() {
    const thead = cCal.querySelector('thead');
    const tbody = cCal.querySelector('tbody');
    clear(thead); clear(tbody);
    const intestazione = el(`<tr>
      <th style="min-width:140px">Data</th><th>Dalle</th><th>Alle</th><th>Ore</th>
      ${prev.voci.map(v => `<th style="text-align:center">${esc(v.nome)}
        <div class="tutti-turni"><input type="number" min="0" step="1" data-tutti="${esc(v.id)}"
          value="${valoreComune(v.id)}" placeholder="tutti"
          aria-label="Quantità di ${esc(v.nome)} su tutti i turni"
          title="Applica questa quantità a tutti i turni"></div></th>`).join('')}
      <th>Note</th><th></th>
    </tr>`);
    thead.appendChild(intestazione);

    // Riempimento in blocco della colonna: una manifestazione ha quasi sempre
    // la stessa dotazione in ogni turno (un'ambulanza, due soccorritori), e
    // ribatterla riga per riga era il lavoro più noioso di questa pagina.
    intestazione.querySelectorAll('[data-tutti]').forEach(campo => {
      campo.addEventListener('input', () => {
        if (campo.value === '') return;   // campo svuotato: non si tocca nulla
        // Senza turni non c'è niente da riempire: dirlo, invece di lasciar
        // scrivere un numero che non finisce da nessuna parte.
        if (!prev.calendario.length) {
          campo.value = '';
          toast('Aggiungi prima un turno: il numero si applica ai turni in calendario', 'warn');
          return;
        }
        const idVoce = campo.dataset.tutti;
        const q = Math.max(0, Number(campo.value) || 0);
        for (const r of prev.calendario) { r.qta = r.qta || {}; r.qta[idVoce] = q; }
        // Si riscrivono le celle già in pagina invece di ridisegnare la
        // tabella: ridisegnandola il campo perderebbe il fuoco a ogni cifra.
        tbody.querySelectorAll('[data-voce]').forEach(cella => {
          if (cella.dataset.voce === idVoce) cella.value = q;
        });
        aggiorna();
      });
    });

    prev.calendario.forEach((r, i) => {
      const tr = el(`<tr>
        <td><input type="date" min="${INIZIO_ANNO}" value="${esc(r.data || '')}"></td>
        <td><input type="text" class="ora" value="${esc(r.dalle || '')}" style="width:86px" aria-label="dalle"></td>
        <td><input type="text" class="ora" value="${esc(r.alle || '')}" style="width:86px" aria-label="alle"></td>
        <td class="ore money">${fmtOre(oreTurno(r))}</td>
        ${prev.voci.map(v => `<td style="text-align:center"><input type="number" min="0" step="1" style="width:70px" data-voce="${esc(v.id)}" value="${esc(r.qta?.[v.id] ?? '')}"></td>`).join('')}
        <td><input type="text" class="nota" value="${esc(r.note || '')}" placeholder="—"></td>
        <td style="text-align:right"><button class="btn ghost sm" title="Rimuovi turno" aria-label="Rimuovi turno" data-scrive>✕</button></td>
      </tr>`);

      const data = tr.querySelector('input[type=date]');
      data.addEventListener('change', () => {
        if (!dataAmmessa(data.value)) { avvisaData(); data.value = r.data || ''; return; }
        r.data = data.value;
        // Riordina solo quando la data è stata scelta: farlo mentre si scrive
        // sposterebbe la riga sotto le dita.
        ordinaCalendario();
        disegnaCalendario();
        aggiorna();
      });

      // Orari col quadrante: si scelgono ora e poi minuti, a passi di dieci.
      const [dalle, alle] = tr.querySelectorAll('input.ora');
      for (const [campo, input] of [['dalle', dalle], ['alle', alle]]) {
        collegaOrologio(input, {
          onCambio: (valore) => {
            r[campo] = valore;
            tr.querySelector('.ore').textContent = fmtOre(oreTurno(r));
            aggiorna();
          },
        });
      }

      tr.querySelectorAll('[data-voce]').forEach(input => {
        input.addEventListener('input', () => {
          r.qta = r.qta || {};
          r.qta[input.dataset.voce] = nonNegativo(input.value);
          aggiorna();
        });
      });
      tr.querySelector('input.nota').addEventListener('input', (e) => { r.note = e.target.value; modificato(); });

      tr.querySelector('button').addEventListener('click', async () => {
        // Conferma solo se nella riga c'è qualcosa da perdere: su un turno
        // appena aggiunto e ancora vuoto sarebbe solo un clic in più.
        const pieno = r.data || r.dalle || r.alle || r.note || Object.values(r.qta || {}).some(q => q);
        if (pieno && !await confirmDialog(
          `Rimuovere il turno${r.data ? ' del ' + r.data.split('-').reverse().join('/') : ''}?`,
          { danger: true, okLabel: 'Rimuovi' })) return;
        prev.calendario.splice(i, 1);
        disegnaCalendario(); aggiorna();
      });
      tbody.appendChild(tr);
    });

    if (!prev.calendario.length) {
      tbody.appendChild(el(`<tr><td colspan="${6 + prev.voci.length}" class="muted" style="text-align:center;padding:22px">
        Nessun turno: aggiungine uno per calcolare il preventivo.</td></tr>`));
    }
  }

  // Quantità mostrata nel campo «tutti»: solo se ogni turno ha già lo stesso
  // valore, altrimenti resta vuoto per non far credere che valga ovunque.
  function valoreComune(idVoce) {
    if (!prev.calendario.length) return '';
    const primo = prev.calendario[0].qta?.[idVoce] ?? '';
    return prev.calendario.every(r => (r.qta?.[idVoce] ?? '') === primo) ? primo : '';
  }

  // Il turno nuovo eredita orari e quantità dal precedente: un servizio su
  // più giornate ha quasi sempre la stessa struttura, cambia solo la data.
  function turnoComeUltimo(data = '') {
    const ultimo = prev.calendario[prev.calendario.length - 1];
    return {
      data, dalle: ultimo?.dalle || '', alle: ultimo?.alle || '',
      qta: { ...(ultimo?.qta || {}) }, note: '',
    };
  }

  cCal.querySelector('#add-turno').addEventListener('click', () => {
    prev.calendario.push(turnoComeUltimo());
    disegnaCalendario(); aggiorna();
  });

  // Manifestazioni di più giorni: si scrivono le due date e l'app crea un
  // turno per ogni giornata, con gli stessi orari e le stesse quantità. Prima
  // erano cinque righe da compilare a mano per un servizio di cinque giorni.
  cCal.querySelector('#add-intervallo').addEventListener('click', () => {
    const da = cCal.querySelector('#da-data').value;
    const a = cCal.querySelector('#a-data').value || da;
    if (!da) { toast('Indica almeno il primo giorno', 'err'); return; }
    if (a < da) { toast('Il secondo giorno viene prima del primo', 'err'); return; }
    if (!dataAmmessa(da) || !dataAmmessa(a)) { avvisaData(); return; }
    // Le date si scorrono con sommaGiorniISO (che lavora in UTC su una data
    // già "senza ora"): passando da new Date(...).toISOString() il fuso
    // italiano riportava indietro di un giorno, e chiedendo dal 16 al 18 si
    // ottenevano 15, 16 e 17.
    const giorni = [];
    for (let g = da; g <= a; g = sommaGiorniISO(g, 1)) giorni.push(g);
    if (giorni.length > 60) { toast('Intervallo troppo lungo (oltre 60 giorni)', 'err'); return; }
    const esistenti = new Set(prev.calendario.map(r => r.data));
    let aggiunti = 0;
    for (const g of giorni) {
      if (esistenti.has(g)) continue;   // un giorno già in calendario non si duplica
      prev.calendario.push(turnoComeUltimo(g));
      aggiunti++;
    }
    ordinaCalendario();
    cCal.querySelector('#da-data').value = '';
    cCal.querySelector('#a-data').value = '';
    disegnaCalendario(); aggiorna();
    toast(aggiunti ? `${aggiunti} ${aggiunti === 1 ? 'turno aggiunto' : 'turni aggiunti'}` : 'Quei giorni sono già in calendario',
      aggiunti ? 'ok' : 'warn');
  });

  // Il calendario finisce nel documento consegnato al cliente: le giornate
  // vanno in ordine, anche se un turno dimenticato viene aggiunto dopo. I
  // turni senza data restano in fondo, dove non danno fastidio mentre si
  // compilano.
  function ordinaCalendario() {
    prev.calendario.sort((x, y) => {
      if (!x.data) return 1;
      if (!y.data) return -1;
      return (x.data + (x.dalle || '')).localeCompare(y.data + (y.dalle || ''));
    });
  }

  function aggiorna({ dallUtente = true } = {}) {
    if (dallUtente) modificato();
    const r = calcola(prev);
    prev.totale = r.totale;
    const hint = view.querySelector('#sconto-hint');
    if (hint) {
      const limitato = r.sconti.find(s => s.ridotto);
      hint.textContent = r.sconto > 0
        ? `Sconto totale: ${fmtEuro(r.sconto)} su ${fmtEuro(r.totaleLordo)}` +
          (r.sconti.length > 1 ? ` (${r.sconti.map(s => fmtEuro(s.importo)).join(' + ')})` : '') +
          (limitato ? ` — ⚠️ lo sconto di ${fmtEuro(limitato.richiesto)} supera quello che resta da scontare: nel documento vale ${fmtEuro(limitato.importo)}.` : '')
        : '';
      hint.classList.toggle('avviso', !!limitato);
    }
    // Un turno senza data o di durata zero finirebbe nel documento così com'è:
    // meglio dirlo mentre si compila che scoprirlo dal cliente.
    const avvisi = view.querySelector('#cal-avvisi');
    if (avvisi) {
      const senzaData = r.righe.filter(x => !x.data).length;
      const senzaOre = r.righe.filter(x => x.data && !x.ore).length;
      const pezzi = [];
      if (senzaData) pezzi.push(`${senzaData} ${senzaData === 1 ? 'turno senza data' : 'turni senza data'}`);
      if (senzaOre) pezzi.push(`${senzaOre} ${senzaOre === 1 ? 'turno di durata zero' : 'turni di durata zero'}`);
      avvisi.textContent = pezzi.length ? '⚠️ ' + pezzi.join(' e ') + ': nel preventivo compaiono così.' : '';
      avvisi.classList.toggle('avviso', pezzi.length > 0);
    }

    clear(summary);
    const box = el(`<div class="tot-box">
      <div class="card-b breakdown">
        ${r.riepilogo.length
          ? r.riepilogo.map(v => `<div class="b-row"><span class="lbl">${esc(v.nome)}${v.tipo === 'fissa' ? ` × ${v.quantita}` : ` · ${fmtOre(v.ore)}`}</span><span class="money">${fmtEuro(v.importo)}</span></div>`).join('')
          : `<div class="b-row"><span class="lbl">${prev.voci.length
              ? 'Quantità da indicare nel calendario'
              : 'Nessuna voce selezionata'}</span><span class="money">—</span></div>`}
        ${r.sconto > 0 ? `<div class="b-row strong"><span class="lbl">Totale</span><span class="money">${fmtEuro(r.totaleLordo)}</span></div>
          ${r.sconti.map(s => `<div class="b-row"><span class="lbl">${esc(etichettaSconto(s))}</span><span class="money">− ${fmtEuro(s.importo)}</span></div>`).join('')}` : ''}
      </div>
      <div class="row addebito">
        <div><div class="k">Totale preventivo</div><div class="mini">${r.totale ? 'euro ' + inLettere(r.totale) : 'da compilare'}</div></div>
        <div class="v money">${fmtEuro(r.totale)}</div>
      </div>
    </div>`);
    summary.appendChild(box);
    // Salva anche sotto il riepilogo, come nella formazione: chi controlla il
    // totale non deve risalire in cima alla pagina.
    if (!solaLettura) {
      const salvaQui = el('<button class="btn primary salva-riepilogo" type="button" data-scrive>💾 Salva il preventivo</button>');
      salvaQui.addEventListener('click', salva);
      summary.appendChild(salvaQui);
    }
    // Basta UNA voce attiva senza prezzo per far uscire un preventivo che
    // regala qualcosa. Prima l'avviso arrivava solo se anche il tariffario
    // era tutto a zero — cioè quasi mai, mentre il caso vero è la voce
    // aggiunta di fretta e lasciata a zero fra altre con il prezzo giusto.
    const senzaPrezzo = prev.voci.filter(v => !Number(v.prezzo));
    if (senzaPrezzo.length) {
      const una = senzaPrezzo.length === 1;
      summary.appendChild(el(`<div class="banner warn" style="margin-top:12px"><div class="bi">⚠️</div><div>
        <b>${una ? 'Una voce senza prezzo' : `${senzaPrezzo.length} voci senza prezzo`}</b>
        <div class="small">${esc(senzaPrezzo.map(v => v.nome).join(', '))}: ${una ? 'è a 0 € e non incide' : 'sono a 0 € e non incidono'}
        sul totale. Correggi il prezzo fra le voci del preventivo, oppure nel tariffario (Impostazioni) se vale per tutti.</div>
      </div></div>`));
    }
  }

  // Il primo disegno non è una modifica dell utente: senza dallUtente:false
  // il preventivo nasceva già sporco e chiedeva conferma in uscita anche a chi
  // lo aveva soltanto aperto.
  disegnaVoci(); disegnaCalendario(); aggiorna({ dallUtente: false });
  // In consultazione si spengono tutti i campi dopo il primo disegno: voci e
  // calendario si ridisegnano solo da modifiche che così non possono
  // partire, e il quadrante degli orari non si apre su un campo spento.
  if (solaLettura) main.querySelectorAll('input, select, textarea').forEach(c => { c.disabled = true; });

  // ------------------------------------------------------------------
  //  Azioni
  // ------------------------------------------------------------------
  let salvataggioInCorso = false;
  async function salva() {
    // Anche Ctrl+S passa di qui: in sola visualizzazione non fa nulla, e un
    // secondo Ctrl+S mentre il primo salvataggio è in corso non parte.
    if (salvataggioInCorso || solaLettura) return null;
    if (!prev.cliente) { toast('Manca il cliente', 'err'); return null; }
    salvataggioInCorso = true;
    const btn = view.querySelector('#btn-save'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Salvo…';
    try {
      const salvato = await preventivi.save({
        id: prev.id, cliente: prev.cliente, cliente_indirizzo: prev.cliente_indirizzo, cliente_cf: prev.cliente_cf,
        referente: prev.referente, referente_email: prev.referente_email, referente_telefono: prev.referente_telefono,
        oggetto: prev.oggetto, luogo: prev.luogo, data_documento: prev.data_documento || null,
        stato: prev.stato || 'bozza', voci: prev.voci, calendario: prev.calendario,
        sconto_percentuale: prev.sconto_percentuale ?? null, sconto_valore: prev.sconto_valore ?? null,
        note: prev.note, totale: prev.totale,
        // Versione da cui si è partiti: se nel frattempo qualcun altro ha
        // salvato lo stesso preventivo, il salvataggio si ferma invece di
        // cancellargli il lavoro (vedi store.js).
        updated_at: prev.updated_at,
      });
      toast('Preventivo salvato', 'ok');
      sporco = false;
      prev.updated_at = salvato.updated_at;
      if (!prev.id) { prev.id = salvato.id; ctx.go(`#/assistenze/preventivo/${salvato.id}`); }
      mostraSalvataggio();
      return salvato;
    } catch (e) {
      if (e.conflitto) {
        const ricarica = await confirmDialog(
          'Qualcun altro ha modificato questo preventivo mentre lo stavi aprendo. ' +
          'Puoi ricaricare la versione aggiornata (perdendo le tue modifiche) oppure restare qui e ricopiartele.',
          { danger: true, okLabel: 'Ricarica la versione aggiornata' });
        // Si ricarica la pagina invece di ridisegnare la vista qui dentro:
        // riparte tutto dalla versione nel database, senza rischiare di
        // tenersi in memoria pezzi di quella vecchia.
        if (ricarica) { sporco = false; location.reload(); }
        return null;
      }
      toast('Errore nel salvataggio: ' + e.message, 'err');
      return null;
    } finally { btn.disabled = false; btn.innerHTML = old; salvataggioInCorso = false; }
  }

  view.querySelector('#btn-save').addEventListener('click', salva);

  // Ctrl+S (Cmd+S sul Mac) salva invece di aprire il "Salva pagina con nome"
  // del browser, come nella formazione. Il listener sta sul documento e si
  // toglie da solo la prima volta che scatta dopo che l'editor è uscito.
  const scorciatoia = (e) => {
    if (!editor.isConnected) { document.removeEventListener('keydown', scorciatoia); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      salva();
    }
  };
  document.addEventListener('keydown', scorciatoia);

  view.querySelector('#btn-pdf').addEventListener('click', async () => {
    try {
      await stampaPreventivo(prev, imp);
    } catch (e) { toast('Stampa non riuscita: ' + e.message, 'err'); }
  });

  view.querySelector('#btn-word').addEventListener('click', async () => {
    const btn = view.querySelector('#btn-word'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Genero…';
    try {
      const { scaricaDocx } = await import('../lib/docx.js');
      await scaricaDocx(prev, imp);
    } catch (e) { toast('Generazione Word non riuscita: ' + e.message, 'err'); }
    finally { btn.disabled = false; btn.innerHTML = old; }
  });

  view.querySelector('#btn-anteprima').addEventListener('click', async () => {
    try {
      await anteprimaPreventivo(prev, imp);
    } catch (e) { toast('Anteprima non riuscita: ' + e.message, 'err'); }
  });

  // Si sorveglia il nodo dell'editor, non il contenitore della pagina: uscito
  // di qui, la sorveglianza si spegne da sola.
  sorvegliaUscita(editor, () => sporco);
}

function nuovoPreventivo(imp) {
  return {
    cliente: '', cliente_indirizzo: '', cliente_cf: '',
    referente: '', referente_email: '', referente_telefono: '',
    oggetto: '', luogo: '', data_documento: todayISO(), stato: 'bozza',
    // Si parte con la prima voce a ore del tariffario già attiva: è quella che
    // serve quasi sempre (l'ambulanza), e toglierla è un clic. Prima si
    // cercava l'id 'ambulanza': rifacendo il tariffario da capo non veniva
    // preselezionato più nulla.
    voci: imp.tariffe.filter(t => t.tipo !== 'fissa').slice(0, 1).map(t => ({ ...t })),
    calendario: [], sconto_percentuale: null, sconto_valore: null, note: '',
  };
}

function card(titolo, corpo) {
  return el(`<div class="card" style="margin-bottom:18px">
    <div class="card-h">${esc(titolo)}</div><div class="card-b">${corpo}</div></div>`);
}
