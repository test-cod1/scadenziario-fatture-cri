import { fatture, pagamenti, noteCredito, impostazioni, proposte, svuotaCacheNomi } from '../data/store.js';
import { el, plurale, clear, esc, openModal, confirmDialog, toast, fmtEuro, fmtDate, todayISO, sommaGiorniISO, parseEuro, debounce } from '../lib/ui.js';
import { isFileFatturaElettronica, isXmlFatturaElettronica, leggiXmlFattura, parseFatturaXml, METODI } from '../lib/xmlFattura.js';
import { letturaAnticipata, renderAnteprimaFile, bannerErroreLettura, bannerAbbinamento, fileToBase64, metodoAmmesso, nuovoIdFattura, confermaSeSuperaResiduo, collegaAutocompletamento, aggiornaDopo } from '../lib/documenti.js';
import { CAMPO_DECIMALE, testoDecimale, testoDecimaleOVuoto } from '../lib/importi.js';
import { abbinaNotaCredito } from '../lib/soggetti.js';
import { CODICI_TRIBUTO, CODICE_TRIBUTO_DEFAULT } from '../lib/ritenute.js';
import { totaleSelezione, preparaPagamentoUnico, notaPagamentoUnico } from '../lib/selezioneFatture.js';

export { METODI };

// ------------------------------------------------------------
//  Sola visualizzazione (ruolo di sezione «lettore», ctx.solaLettura)
//  La scheda di una fattura esistente si apre in consultazione; le finestre
//  che servono solo a scrivere (nuova fattura, caricamento, pagamenti, note
//  di credito, proposte) non si aprono affatto. I pulsanti che le aprono
//  sono già nascosti (data-scrive): questo è il paracadute per una chiamata
//  arrivata da un'altra strada.
// ------------------------------------------------------------
function bloccaSolaLettura(ctx) {
  if (!ctx?.solaLettura) return false;
  toast('Hai accesso allo scadenziario in sola visualizzazione: non puoi inserire né modificare dati.', 'err');
  return true;
}

// ------------------------------------------------------------
//  Ritenuta d'acconto: casella + importo + codice tributo
//  Gli stessi campi nell'editor singolo e nel caricamento multiplo, cercati
//  per classe dentro il contenitore. L'importo della fattura resta il netto
//  da pagare: la ritenuta la versiamo noi con l'F24 (pagina «Ritenute»).
// ------------------------------------------------------------
function campiRitenutaHtml(rec = {}) {
  const on = Number(rec.ritenuta) > 0;
  const codice = rec.ritenuta_codice_tributo || CODICE_TRIBUTO_DEFAULT;
  return `<div class="ritenuta-zona">
    <label class="check-inline" style="display:flex;align-items:center;gap:8px;font-size:13.5px;margin:4px 0 8px;cursor:pointer">
      <input type="checkbox" class="r-on" ${on ? 'checked' : ''}> Con ritenuta d'acconto
    </label>
    <div class="form-row r-campi" ${on ? '' : 'style="display:none"'}>
      <div class="field"><label>Ritenuta d'acconto (€)</label><input ${CAMPO_DECIMALE} class="r-importo" value="${on ? testoDecimale(rec.ritenuta) : ''}">
        <div class="hint">La trattieni tu e la versi con l'F24 entro il 16 del mese dopo il pagamento. L'importo qui sopra resta il netto da pagare.</div></div>
      <div class="field"><label>Codice tributo</label><input type="text" class="r-codice" list="codici-tributo" value="${esc(codice)}" maxlength="6">
        <datalist id="codici-tributo">${CODICI_TRIBUTO.map(c => `<option value="${c.codice}">${esc(c.descrizione)}</option>`).join('')}</datalist></div>
    </div>
  </div>`;
}

function collegaCampiRitenuta(scope) {
  const on = scope.querySelector('.r-on');
  on.addEventListener('change', () => {
    scope.querySelector('.r-campi').style.display = on.checked ? '' : 'none';
    if (on.checked) scope.querySelector('.r-importo').focus();
  });
}

function compilaRitenuta(scope, estratti) {
  if (!(Number(estratti.ritenuta) > 0)) return;
  scope.querySelector('.r-on').checked = true;
  scope.querySelector('.r-campi').style.display = '';
  scope.querySelector('.r-importo').value = testoDecimale(estratti.ritenuta);
  scope.querySelector('.r-codice').value = estratti.ritenuta_codice_tributo || CODICE_TRIBUTO_DEFAULT;
}

// { ritenuta, ritenuta_codice_tributo } da salvare, oppure { errore }.
function leggiRitenuta(scope) {
  if (!scope.querySelector('.r-on').checked) return { ritenuta: null, ritenuta_codice_tributo: null };
  const importo = parseEuro(scope.querySelector('.r-importo').value);
  if (importo === null || importo <= 0) return { errore: "Indica l'importo della ritenuta d'acconto, o togli la spunta." };
  const codice = scope.querySelector('.r-codice').value.trim() || CODICE_TRIBUTO_DEFAULT;
  return { ritenuta: importo, ritenuta_codice_tributo: codice };
}

// Scorciatoie "30gg"/"60gg" accanto al campo Scadenza: calcolano la data a
// partire dalla data fattura invece di doverla sommare a mano ogni volta.
// Condivisa fra l'editor singolo (id) e il caricamento multiplo (classi,
// scoped al riquadro della fattura corrente): serve solo il container in cui
// cercare i due campi.
function impostaScadenzaOffset(scope, selettoreData, selettoreScadenza, giorni) {
  const dataInput = scope.querySelector(selettoreData).value;
  if (!dataInput) { toast('Indica prima la data fattura', 'err'); return; }
  scope.querySelector(selettoreScadenza).value = sommaGiorniISO(dataInput, giorni);
}

// ============================================================
//  Editor di una singola fattura (nuova o esistente)
// ============================================================
export async function apriEditor(id, ctx, onSaved) {
  // La lettura va protetta qui: l'editor viene aperto da un gestore di click
  // che non aspetta questa promise, quindi se il caricamento falliva (rete
  // giù, sessione scaduta) non succedeva NIENTE — niente finestra, niente
  // messaggio, solo un errore in console che l'utente non vede. Cliccare una
  // riga sembrava semplicemente non funzionare.
  if (!id && bloccaSolaLettura(ctx)) return;
  const lettore = !!ctx.solaLettura;
  let rec;
  try {
    rec = id ? await fatture.get(id) : {
      fornitore: '', numero_fattura: '', data_fattura: todayISO(), importo: '', scadenza: '',
      stato: 'da_pagare', metodo_pagamento: '', note: '', estratta_da_ai: false, tipo_documento: 'fattura',
    };
  } catch (e) {
    toast('Impossibile aprire la fattura: ' + e.message, 'err');
    return;
  }
  let viaAI = false; // il file non viene conservato: serve solo a sapere se i campi vengono dall'AI
  // P.IVA letta dal file: non ha un campo nel modulo, ma va salvata come fa il
  // caricamento multiplo, altrimenti report, doppioni e note di credito non
  // riconoscono il fornitore.
  let pivaLetta = null;
  // I pagamenti vengono scritti sul database subito, non al "Salva": se non
  // segnassimo la cosa, chiudendo con Annulla/✕ la dashboard resterebbe ferma
  // a stato e residuo precedenti.
  let datiModificati = false;
  let previewUrl = null; // anteprima del file appena scelto: solo in memoria, mai caricata da nessuna parte

  const body = el(`<div>
    <div id="upload-row" ${id ? 'style="display:none"' : ''}>
      <div class="field">
        <label>Compila automaticamente da file (opzionale)</label>
        <input type="file" id="file-in" accept=".pdf,.xml,.p7m,image/*">
        <div class="hint" id="upload-hint">PDF/immagine → letti con AI (Gemini). XML di fattura elettronica, anche firmato (.p7m) → letto direttamente, gratis e senza AI.</div>
        <div id="upload-status"></div>
      </div>
    </div>
    <div class="editor-2col">
      <div class="col">
        <div class="form-row">
          <div class="field"><label>Tipo documento</label><select id="f-tipo">
            <option value="fattura" ${rec.tipo_documento !== 'f24' ? 'selected' : ''}>Fattura</option>
            <option value="f24" ${rec.tipo_documento === 'f24' ? 'selected' : ''}>F24 (imposte)</option>
          </select></div>
        </div>
        <div class="form-row">
          <div class="field"><label id="l-fornitore">Fornitore *</label><input type="text" id="f-fornitore" value="${esc(rec.fornitore)}"></div>
          <div class="field"><label id="l-numero">Numero fattura</label><input type="text" id="f-numero" value="${esc(rec.numero_fattura || '')}"></div>
        </div>
        <div class="form-row three">
          <div class="field"><label id="l-data">Data fattura</label><input type="date" id="f-data" value="${esc(rec.data_fattura || '')}"></div>
          <div class="field"><label>Importo (€) *</label><input ${CAMPO_DECIMALE} id="f-importo" value="${testoDecimale(rec.importo)}"></div>
          <div class="field"><label>Scadenza</label><input type="date" id="f-scadenza" value="${esc(rec.scadenza || '')}">
            <div style="display:flex;gap:6px;margin-top:6px" data-scrive>
              <button type="button" class="btn ghost sm" id="f-scad-30" title="Calcola: data fattura + 30 giorni">30gg</button>
              <button type="button" class="btn ghost sm" id="f-scad-60" title="Calcola: data fattura + 60 giorni">60gg</button>
            </div>
          </div>
        </div>
        <div class="form-row">
          <div class="field"><label>Metodo di pagamento</label><select id="f-metodo">${METODI.map(m => `<option value="${esc(m)}" ${rec.metodo_pagamento === m ? 'selected' : ''}>${m || '—'}</option>`).join('')}</select></div>
        </div>
        <div id="f-ritenuta">${campiRitenutaHtml(rec)}</div>
        <div class="field"><label>Note</label><textarea id="f-note" rows="2">${esc(rec.note || '')}</textarea></div>
        <div id="pag-zone"></div>
        <div id="note-credito-zone"></div>
        <div id="err" style="color:var(--danger);font-size:13px"></div>
      </div>
      <div class="col" id="preview-col" style="display:none">
        <div class="file-preview" id="file-preview"></div>
      </div>
    </div>
  </div>`);

  // Pagamenti e note di credito concorrono entrambi a "quanto resta da
  // pagare": un cambiamento nell'uno deve aggiornare anche il riepilogo
  // mostrato nell'altro, non solo la propria lista. Il primo disegno (al
  // solo apertura dell'editor) NON deve segnare datiModificati: altrimenti
  // anche solo guardando una fattura, senza toccare nulla, la dashboard
  // sottostante verrebbe ricaricata inutilmente alla chiusura.
  function disegnaPagamentiENote() {
    renderPagamenti(body.querySelector('#pag-zone'), rec, ctx, refreshPagamentiENote);
    renderNoteCredito(body.querySelector('#note-credito-zone'), rec, ctx, refreshPagamentiENote);
  }
  function refreshPagamentiENote(fresh) {
    rec = fresh; datiModificati = true;
    disegnaPagamentiENote();
  }
  if (id) disegnaPagamentiENote();

  // F24: stessa scheda di una fattura (importo, scadenza, pagamenti), ma
  // le etichette parlano di rata invece che di fattura, e la lettura da
  // file non serve (l'F24 non è una fattura elettronica né un PDF di
  // fornitore da cui estrarre i campi).
  function aggiornaTipo() {
    const f24 = body.querySelector('#f-tipo').value === 'f24';
    body.querySelector('#l-fornitore').textContent = f24 ? 'Descrizione *' : 'Fornitore *';
    body.querySelector('#l-numero').textContent = f24 ? 'Rata / riferimento' : 'Numero fattura';
    body.querySelector('#l-data').textContent = f24 ? 'Data documento' : 'Data fattura';
    body.querySelector('#f-fornitore').placeholder = f24 ? 'es. F24 IMPOSTE' : '';
    body.querySelector('#f-numero').placeholder = f24 ? 'es. 2ª rata' : '';
    if (!id) body.querySelector('#upload-row').style.display = f24 ? 'none' : '';
    // Un F24 non ha ritenuta: semmai è l'F24 con cui la si versa.
    body.querySelector('#f-ritenuta').style.display = f24 ? 'none' : '';
  }
  body.querySelector('#f-tipo').addEventListener('change', aggiornaTipo);
  collegaCampiRitenuta(body.querySelector('#f-ritenuta'));
  aggiornaTipo();
  // In consultazione i campi restano leggibili ma non si toccano.
  if (lettore) body.querySelectorAll('.editor-2col input, .editor-2col select, .editor-2col textarea').forEach(i => { i.disabled = true; });

  // Suggerisce i fornitori già usati mentre si scrive, per non ritrovarsi
  // due grafie dello stesso soggetto (vedi collegaAutocompletamento).
  collegaAutocompletamento(body.querySelector('#f-fornitore'), () => fatture.fornitoriNoti());

  // Scorciatoie "30gg"/"60gg": calcolano la scadenza a partire dalla data
  // fattura invece di doverla sommare a mano ogni volta.
  body.querySelector('#f-scad-30').addEventListener('click', () => impostaScadenzaOffset(body, '#f-data', '#f-scadenza', 30));
  body.querySelector('#f-scad-60').addEventListener('click', () => impostaScadenzaOffset(body, '#f-data', '#f-scadenza', 60));

  body.querySelector('#file-in').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    // Il campo si svuota subito (il File resta in mano nostra): senza,
    // riscegliere lo stesso documento per rileggerlo dopo un errore non faceva
    // scattare "change".
    e.target.value = '';
    mostraAnteprima(file);
    const hint = body.querySelector('#upload-hint');
    const status = body.querySelector('#upload-status');
    clear(status);
    impostaNotaCredito(null);
    hint.textContent = 'Lettura in corso…';
    try {
      const estratti = await estraiCampiDaFile(file);
      // Un TD04/TD08 è uno storno, non un debito: come nel caricamento
      // multiplo (vedi mostraComeNotaCredito in apriUpload), qui non si
      // compila la fattura ma si propone la registrazione della nota.
      if (estratti.nota_credito) {
        hint.textContent = '';
        impostaNotaCredito(estratti);
        return;
      }
      if (estratti.fornitore) body.querySelector('#f-fornitore').value = estratti.fornitore;
      if (estratti.numero_fattura) body.querySelector('#f-numero').value = estratti.numero_fattura;
      if (estratti.data_fattura) body.querySelector('#f-data').value = estratti.data_fattura;
      if (estratti.importo !== null && estratti.importo !== undefined) body.querySelector('#f-importo').value = testoDecimale(estratti.importo);
      if (estratti.scadenza) body.querySelector('#f-scadenza').value = estratti.scadenza;
      if (estratti.metodo_pagamento) body.querySelector('#f-metodo').value = metodoAmmesso(estratti.metodo_pagamento);
      if (estratti.note) body.querySelector('#f-note').value = estratti.note;
      compilaRitenuta(body.querySelector('#f-ritenuta'), estratti);
      viaAI = !!estratti._viaAI;
      pivaLetta = estratti.partita_iva || null;
      hint.textContent = '✅ Campi compilati automaticamente — confronta con l\'anteprima qui a fianco e correggi se necessario prima di salvare.';
    } catch (err) {
      hint.textContent = '';
      status.appendChild(bannerErroreLettura(err.message));
    }
  });

  // Nota di credito letta dal file: il Salva come fattura si spegne e al suo
  // posto c'è il pulsante che apre la registrazione dello storno, già
  // compilata. `null` torna allo stato normale (si è scelto un altro file).
  let notaCreditoLetta = null;
  function impostaNotaCredito(estratti) {
    notaCreditoLetta = estratti;
    const salva = footer.querySelector('#save');
    salva.disabled = !!estratti;
    salva.title = estratti ? 'Una nota di credito non si registra come fattura' : '';
    if (!estratti) return;
    const banner = el(`<div class="banner warn" style="margin-top:10px"><div class="bi">↩️</div><div>
      <b>Questo documento è una nota di credito${estratti.tipo_documento ? ` (${esc(estratti.tipo_documento)})` : ''}</b>
      <div class="small">Non va registrato come fattura da pagare: si registra come storno della fattura a cui si riferisce${estratti.riferimento ? ` (n. ${esc(estratti.riferimento)})` : ''}.</div>
      <button type="button" class="btn primary sm" style="margin-top:8px">↩️ Registra come nota di credito</button>
    </div></div>`);
    banner.querySelector('button').addEventListener('click', () => {
      close();
      apriNuovaNotaCredito(ctx, onSaved, null, {
        numero: estratti.numero_fattura,
        data: estratti.data_fattura,
        note: [estratti.fornitore, estratti.importo != null ? `totale ${testoDecimale(estratti.importo)} €` : ''].filter(Boolean).join(' · '),
        cerca: estratti.riferimento || estratti.fornitore || '',
        collegate: estratti.collegate,
        partita_iva: estratti.partita_iva,
        nome: estratti.fornitore,
        importo: estratti.importo,
      });
    });
    body.querySelector('#upload-status').appendChild(banner);
  }

  // L'anteprima resta solo lato client (URL.createObjectURL): il file non
  // viene mai inviato altrove né conservato, serve solo per il confronto
  // visivo con i campi letti prima di salvare.
  function mostraAnteprima(file) {
    const col = body.querySelector('#preview-col');
    const box = body.querySelector('#file-preview');
    clear(box);
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    const { node, url } = renderAnteprimaFile(file);
    previewUrl = url;
    box.appendChild(node);
    col.style.display = '';
  }

  const footer = el(`<div style="display:flex;gap:10px;width:100%">
    ${id ? '<button class="btn danger" id="del" data-scrive>Elimina</button>' : ''}
    <div style="flex:1"></div>
    <button class="btn" id="cancel">${lettore ? 'Chiudi' : 'Annulla'}</button>
    <button class="btn primary" id="save" data-scrive>Salva</button>
  </div>`);

  const { close, modal } = openModal({
    title: lettore ? 'Fattura' : id ? 'Modifica fattura' : 'Nuova fattura', body, footer, wide: true,
    onClose: () => { if (previewUrl) URL.revokeObjectURL(previewUrl); if (datiModificati) onSaved(); },
  });
  modal.style.maxWidth = '1400px'; // largo abbastanza da rendere l'anteprima del documento leggibile

  footer.querySelector('#cancel').addEventListener('click', close);
  if (id) footer.querySelector('#del').addEventListener('click', async () => {
    if (!await confirmDialog(`Eliminare la fattura di ${rec.fornitore}? L'operazione è definitiva (resta traccia nel registro modifiche).`, { danger: true, okLabel: 'Elimina' })) return;
    try { await fatture.remove(id); toast('Fattura eliminata', 'ok'); datiModificati = true; close(); }
    catch (e) { toast('Errore: ' + e.message, 'err'); }
  });
  footer.querySelector('#save').addEventListener('click', async () => {
    if (notaCreditoLetta) return;
    const err = body.querySelector('#err'); err.textContent = '';
    const payload = {
      id: id || undefined,
      tipo_documento: body.querySelector('#f-tipo').value,
      fornitore: body.querySelector('#f-fornitore').value.trim(),
      numero_fattura: body.querySelector('#f-numero').value.trim() || null,
      data_fattura: body.querySelector('#f-data').value || null,
      importo: parseEuro(body.querySelector('#f-importo').value),
      scadenza: body.querySelector('#f-scadenza').value || null,
      metodo_pagamento: body.querySelector('#f-metodo').value || null,
      note: body.querySelector('#f-note').value.trim() || null,
    };
    if (pivaLetta) payload.partita_iva = pivaLetta;
    if (!payload.fornitore) { err.textContent = payload.tipo_documento === 'f24' ? 'La descrizione è obbligatoria.' : 'Il fornitore è obbligatorio.'; return; }
    if (payload.importo === null || payload.importo <= 0) { err.textContent = 'Indica un importo valido.'; return; }
    const rit = payload.tipo_documento === 'f24' ? { ritenuta: null, ritenuta_codice_tributo: null } : leggiRitenuta(body.querySelector('#f-ritenuta'));
    if (rit.errore) { err.textContent = rit.errore; return; }
    payload.ritenuta = rit.ritenuta;
    payload.ritenuta_codice_tributo = rit.ritenuta_codice_tributo;
    if (!await confermaSeDuplicato(payload, id)) return;
    const btn = footer.querySelector('#save'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Salvataggio…';
    try {
      await salvaFattura(payload, viaAI);
      toast(id ? 'Fattura aggiornata' : 'Fattura creata', 'ok');
      datiModificati = true;
      close();
    } catch (e) {
      err.textContent = 'Errore: ' + e.message;
      btn.disabled = false; btn.innerHTML = old;
    }
  });
}

// ============================================================
//  Pagamento rapido — popup minimale aperto cliccando sul chip di stato in
//  dashboard, per registrare un pagamento senza aprire l'intero editor.
//  Precompila l'importo con il residuo (saldo per intero con un click), ma
//  resta modificabile per registrare un acconto.
// ============================================================
export function apriPagamentoRapido(rec, ctx, onSaved) {
  if (bloccaSolaLettura(ctx)) return;
  const body = el(`<div>
    <p class="muted" style="margin:0 0 14px;font-size:14px">${esc(rec.fornitore)} ${rec.numero_fattura ? '· ' + esc(rec.numero_fattura) : ''} — residuo <b>${fmtEuro(rec._residuo)}</b></p>
    <div class="form-row three" style="align-items:end">
      <div class="field"><label>Data</label><input type="date" id="qp-data" value="${todayISO()}"></div>
      <div class="field"><label>Importo (€)</label><input ${CAMPO_DECIMALE} id="qp-importo" value="${testoDecimaleOVuoto(rec._residuo)}"></div>
      <div class="field"><label>Metodo</label><select id="qp-metodo">${METODI.map(m => `<option value="${esc(m)}" ${(rec.metodo_pagamento || 'bonifico') === m ? 'selected' : ''}>${m || '—'}</option>`).join('')}</select></div>
    </div>
    <div id="qp-err" style="color:var(--danger);font-size:13px"></div>
  </div>`);
  const footer = el(`<div style="display:flex;gap:10px;width:100%">
    <button class="btn ghost" id="qp-proponi">Proponi pagamento</button>
    <div style="flex:1"></div>
    <button class="btn" id="qp-cancel">Annulla</button>
    <button class="btn primary" id="qp-save">Registra pagamento</button>
  </div>`);
  const { close } = openModal({ title: 'Segna pagamento — ' + rec.fornitore, body, footer });
  footer.querySelector('#qp-cancel').addEventListener('click', close);
  const btnProponi = footer.querySelector('#qp-proponi');
  if (btnProponi) btnProponi.addEventListener('click', () => { close(); apriProponiPagamento(rec, ctx, onSaved); });
  footer.querySelector('#qp-save').addEventListener('click', async () => {
    const err = body.querySelector('#qp-err'); err.textContent = '';
    const importo = parseEuro(body.querySelector('#qp-importo').value);
    const data_pagamento = body.querySelector('#qp-data').value;
    if (!importo || importo <= 0) { err.textContent = 'Indica un importo valido.'; return; }
    if (!data_pagamento) { err.textContent = 'Indica la data del pagamento.'; return; }
    if (!await confermaSeSuperaResiduo(importo, rec._residuo, () => fatture.get(rec.id))) return;
    const btn = footer.querySelector('#qp-save'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Registrazione…';
    try {
      await pagamenti.add(rec.id, { importo, data_pagamento, metodo: body.querySelector('#qp-metodo').value || null }, ctx.user);
      toast('Pagamento registrato', 'ok');
      close();
      onSaved();
    } catch (e) {
      err.textContent = 'Errore: ' + e.message;
      btn.disabled = false; btn.innerHTML = old;
    }
  });
}

// ============================================================
//  Proposta di pagamento — per quando il pagamento lo esegue l'admin:
//  confermandola, lo registra lui (vedi proposte.confermare in
//  data/store.js). Dal 18/11/2026 anche l'operatore può registrare un
//  pagamento direttamente; la proposta resta per quando paga qualcun altro.
//  Stessa forma della finestra di pagamento rapido.
// ============================================================
export function apriProponiPagamento(rec, ctx, onSaved) {
  if (bloccaSolaLettura(ctx)) return;
  const body = el(`<div>
    <p class="muted" style="margin:0 0 14px;font-size:14px">${esc(rec.fornitore)} ${rec.numero_fattura ? '· ' + esc(rec.numero_fattura) : ''} — residuo <b>${fmtEuro(rec._residuo)}</b></p>
    <div class="form-row three" style="align-items:end">
      <div class="field"><label>Data prevista</label><input type="date" id="pp-data" value="${todayISO()}"></div>
      <div class="field"><label>Importo (€)</label><input ${CAMPO_DECIMALE} id="pp-importo" value="${testoDecimaleOVuoto(rec._residuo)}"></div>
      <div class="field"><label>Metodo</label><select id="pp-metodo">${METODI.map(m => `<option value="${esc(m)}" ${(rec.metodo_pagamento || 'bonifico') === m ? 'selected' : ''}>${m || '—'}</option>`).join('')}</select></div>
    </div>
    <div class="field"><label>Note per l'admin (opzionale)</label><textarea id="pp-note" rows="2"></textarea></div>
    <div id="pp-err" style="color:var(--danger);font-size:13px"></div>
  </div>`);
  const footer = el(`<div style="display:flex;gap:10px;width:100%">
    <div style="flex:1"></div>
    <button class="btn" id="pp-cancel">Annulla</button>
    <button class="btn primary" id="pp-save">Invia proposta</button>
  </div>`);
  const { close } = openModal({ title: 'Proponi pagamento — ' + rec.fornitore, body, footer });
  footer.querySelector('#pp-cancel').addEventListener('click', close);
  footer.querySelector('#pp-save').addEventListener('click', async () => {
    const err = body.querySelector('#pp-err'); err.textContent = '';
    const importo = parseEuro(body.querySelector('#pp-importo').value);
    const data_prevista = body.querySelector('#pp-data').value || null;
    if (!importo || importo <= 0) { err.textContent = 'Indica un importo valido.'; return; }
    try {
      const giaInAttesa = await proposte.contaInAttesaPerFattura(rec.id);
      if (giaInAttesa > 0 && !await confirmDialog(
        `Per questa fattura c'è già ${giaInAttesa === 1 ? 'una proposta' : giaInAttesa + ' proposte'} in attesa di conferma. Inviarne comunque un'altra?`,
        { danger: true, okLabel: 'Invia comunque' })) return;
    } catch { /* un intoppo nel controllo non deve impedire l'invio */ }
    const btn = footer.querySelector('#pp-save'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Invio…';
    try {
      await proposte.create(rec.id, {
        importo, data_prevista,
        metodo: body.querySelector('#pp-metodo').value || null,
        note: body.querySelector('#pp-note').value.trim() || null,
      }, ctx.user);
      toast('Proposta inviata all\'amministratore', 'ok');
      close();
      onSaved();
    } catch (e) {
      err.textContent = 'Errore: ' + e.message;
      btn.disabled = false; btn.innerHTML = old;
    }
  });
}

// ============================================================
//  Pagamento unico di più fatture — dalla barra del totale in dashboard
//  (caselle di selezione). Un solo bonifico paga il residuo di ciascuna
//  fattura scelta: si registra un pagamento per fattura, con la stessa data,
//  lo stesso metodo e una nota che dice che fanno parte di un pagamento unico.
//  Come il pagamento rapido, offre anche «Proponi pagamento» per quando
//  paga qualcun altro (una proposta per fattura).
// ============================================================
export function apriPagamentoMultiplo(scelte, ctx, onSaved, proposteInAttesa = new Map()) {
  if (bloccaSolaLettura(ctx)) return;
  const t = totaleSelezione(scelte);
  const conProposte = scelte.filter(f => (proposteInAttesa.get(f.id) || 0) > 0).length;
  const body = el(`<div>
    <p class="muted" style="margin:0 0 10px;font-size:14px">Si registra un pagamento per ogni fattura, pari al suo residuo, tutti con la stessa data e lo stesso metodo.</p>
    <div class="tbl-wrap"><table class="tbl" style="font-size:13.5px"><thead><tr><th>Fornitore</th><th>N. fattura</th><th>Scadenza</th><th class="money-col">Residuo</th></tr></thead><tbody>
      ${scelte.map(f => `<tr><td>${esc(f.fornitore)}${(proposteInAttesa.get(f.id) || 0) > 0 ? ' <span class="chip" title="Proposta di pagamento in attesa">📨</span>' : ''}</td><td>${esc(f.numero_fattura || '—')}</td><td>${fmtDate(f.scadenza)}</td><td class="money money-col">${fmtEuro(f._residuo)}</td></tr>`).join('')}
      <tr><td colspan="3"><b>Totale</b></td><td class="money money-col"><b>${fmtEuro(t.residuo)}</b></td></tr>
    </tbody></table></div>
    ${conProposte ? `<p class="muted" style="font-size:13px;margin:8px 0 0">📨 ${conProposte === 1 ? 'Una fattura ha' : conProposte + ' fatture hanno'} già una proposta di pagamento in attesa: registrando il pagamento, se è l'unica, si chiude da sola.</p>` : ''}
    <div class="form-row three" style="align-items:end;margin-top:14px">
      <div class="field"><label>Data</label><input type="date" id="pm-data" value="${todayISO()}"></div>
      <div class="field"><label>Metodo</label><select id="pm-metodo">${METODI.map(m => `<option value="${esc(m)}" ${m === 'bonifico' ? 'selected' : ''}>${m || '—'}</option>`).join('')}</select></div>
      <div class="field"><label>Nota (opzionale)</label><input type="text" id="pm-note" placeholder="es. CRO del bonifico"></div>
    </div>
    <div id="pm-err" style="color:var(--danger);font-size:13px"></div>
  </div>`);
  const footer = el(`<div style="display:flex;gap:10px;width:100%;flex-wrap:wrap">
    <button class="btn ghost" id="pm-proponi">Proponi pagamento</button>
    <div style="flex:1"></div>
    <button class="btn" id="pm-cancel">Annulla</button>
    <button class="btn primary" id="pm-save">${scelte.length === 1 ? 'Registra il pagamento' : `Registra ${scelte.length} pagamenti`}</button>
  </div>`);
  const { close } = openModal({ title: scelte.length === 1 ? 'Segna come pagata' : `Segna come pagate — ${scelte.length} fatture`, body, footer, wide: true });
  footer.querySelector('#pm-cancel').addEventListener('click', close);
  footer.querySelector('#pm-save').addEventListener('click', () => esegui('registra'));
  footer.querySelector('#pm-proponi').addEventListener('click', () => esegui('proponi'));

  let inCorso = false;
  async function esegui(modo) {
    if (inCorso) return;
    const err = body.querySelector('#pm-err'); err.textContent = '';
    const data = body.querySelector('#pm-data').value;
    const metodo = body.querySelector('#pm-metodo').value || null;
    const notaUtente = body.querySelector('#pm-note').value.trim();
    if (modo === 'registra' && !data) { err.textContent = 'Indica la data del pagamento.'; return; }
    const pulsanti = footer.querySelectorAll('button');
    const btn = footer.querySelector(modo === 'registra' ? '#pm-save' : '#pm-proponi');
    const old = btn.innerHTML;
    const blocca = (si, testo) => { inCorso = si; pulsanti.forEach(b => { b.disabled = si; }); btn.innerHTML = si ? `<span class="spinner sm"></span> ${testo}` : old; };
    blocca(true, 'Controllo…');

    // Rilettura: nel frattempo qualcuno può aver pagato o stornato.
    const fresche = new Map();
    await Promise.all(scelte.map(f => fatture.get(f.id).then(r => fresche.set(f.id, r)).catch(() => {})));
    const prep = preparaPagamentoUnico(scelte, fresche);
    if (!prep.daPagare.length) {
      blocca(false);
      err.textContent = 'Nel frattempo queste fatture risultano già saldate: non c\'è nulla da pagare.';
      onSaved();
      return;
    }
    if (prep.cambiate.length || prep.saldate.length) {
      const righe = [
        ...prep.saldate.map(f => `${f.fornitore} ${f.numero_fattura || ''}: già saldata, si esclude`),
        ...prep.cambiate.map(c => `${c.fattura.fornitore} ${c.fattura.numero_fattura || ''}: residuo passato da ${fmtEuro(c.prima)} a ${fmtEuro(c.ora)}`),
      ];
      const ok = await confirmDialog(`Nel frattempo alcune fatture sono cambiate. ${righe.join('; ')}. Il nuovo totale è ${fmtEuro(prep.totale)}. Procedere?`, { okLabel: 'Procedi' });
      if (!ok) { blocca(false); return; }
    }

    const n = prep.daPagare.length;
    const note = n > 1 ? notaPagamentoUnico(n, prep.totale, notaUtente) : (notaUtente || null);
    // Uno alla volta: se la rete cade a metà si sa esattamente quali sono
    // andati a buon fine, e quelli restano registrati.
    const riusciti = [], falliti = [];
    for (const [i, r] of prep.daPagare.entries()) {
      blocca(true, `${modo === 'registra' ? 'Registrazione' : 'Invio'} ${i + 1}/${n}…`);
      try {
        if (modo === 'registra') await pagamenti.add(r.fattura.id, { importo: r.importo, data_pagamento: data, metodo, note }, ctx.user);
        else await proposte.create(r.fattura.id, { importo: r.importo, data_prevista: data || null, metodo, note }, ctx.user);
        riusciti.push(r);
      } catch (e) { falliti.push({ ...r, errore: e.message }); }
    }
    close();
    onSaved();
    const cosa = modo === 'registra' ? (riusciti.length === 1 ? 'pagamento registrato' : 'pagamenti registrati') : (riusciti.length === 1 ? 'proposta inviata' : 'proposte inviate');
    if (!falliti.length) { toast(`${riusciti.length} ${cosa} — totale ${fmtEuro(prep.totale)}`, 'ok'); return; }
    // Esito parziale: non deve passare inosservato, quindi una finestra e
    // non un avviso che sparisce. Le fatture non riuscite restano spuntate.
    const totRiusciti = totaleSelezione(riusciti.map(r => ({ _residuo: r.importo, importo: r.importo }))).residuo;
    const corpo = el(`<div style="font-size:14px">
      <p style="margin:0 0 10px"><b>${riusciti.length} su ${n}</b> ${cosa} (${fmtEuro(totRiusciti)}). ${falliti.length === 1 ? 'Non è andata a buon fine questa, che resta selezionata' : 'Non sono andate a buon fine queste, che restano selezionate'} per riprovare:</p>
      <ul style="margin:0;padding-left:18px">${falliti.map(r => `<li>${esc(r.fattura.fornitore)} ${esc(r.fattura.numero_fattura || '')} — ${fmtEuro(r.importo)}: ${esc(r.errore)}</li>`).join('')}</ul>
    </div>`);
    const piede = el('<div><button class="btn primary">Ho capito</button></div>');
    const esito = openModal({ title: 'Pagamento non completo', body: corpo, footer: piede });
    piede.querySelector('button').addEventListener('click', esito.close);
  }
}

// Registrare e rimuovere pagamenti è di chi ha accesso allo scadenziario,
// operatore o admin (patch-2026-11-18-pagamenti-operatori.sql). Ogni
// aggiunta e rimozione resta nel registro modifiche col nome di chi l'ha
// fatta.
function renderPagamenti(node, rec, ctx, onChange) {
  clear(node);
  const wrap = el(`<div class="card" style="margin-top:6px"><div class="card-h">Pagamenti / acconti</div><div class="card-b">
    <div class="pag-list"></div>
    <div class="residuo-box"><span>Pagato: <b>${fmtEuro(rec._pagato)}</b></span>${rec._stornato > 0 ? `<span>Stornato: <b>${fmtEuro(rec._stornato)}</b></span>` : ''}<span>Residuo: <b>${fmtEuro(rec._residuo)}</b></span></div>
    <button class="btn sm" style="margin-top:10px" id="add-pag" data-scrive>+ Aggiungi pagamento</button><div id="add-pag-form" style="display:none;margin-top:10px"></div>
    ${rec._residuo > 0 ? '<button class="btn ghost sm" style="margin-top:10px" id="proponi-pag" data-scrive>+ Proponi pagamento</button>' : ''}
  </div></div>`);
  const list = wrap.querySelector('.pag-list');
  for (const p of (rec.pagamenti || []).slice().sort((a, b) => (a.data_pagamento || '').localeCompare(b.data_pagamento || ''))) {
    const row = el(`<div class="pag-row"><span>${fmtDate(p.data_pagamento)} · ${fmtEuro(p.importo)} ${p.metodo ? '· ' + esc(p.metodo) : ''} ${p.note ? '· ' + esc(p.note) : ''}</span><button class="rm" data-id="${p.id}" data-scrive>✕</button></div>`);
    row.querySelector('.rm').addEventListener('click', async () => {
      if (!await confirmDialog('Rimuovere questo pagamento?', { danger: true, okLabel: 'Rimuovi' })) return;
      try {
        await pagamenti.remove(p.id);
        onChange(await fatture.get(rec.id));
        toast('Pagamento rimosso', 'ok');
      } catch (e) { toast('Errore: ' + e.message, 'err'); }
    });
    list.appendChild(row);
  }
  if (!(rec.pagamenti || []).length) list.appendChild(el('<div class="muted" style="font-size:13px">Nessun pagamento registrato.</div>'));

  wrap.querySelector('#add-pag').addEventListener('click', () => {
    const formZone = wrap.querySelector('#add-pag-form');
    formZone.style.display = 'block';
    clear(formZone);
    const f = el(`<div class="form-row three" style="align-items:end">
      <div class="field"><label>Data</label><input type="date" id="p-data" value="${todayISO()}"></div>
      <div class="field"><label>Importo (€)</label><input ${CAMPO_DECIMALE} id="p-importo" value="${testoDecimaleOVuoto(rec._residuo)}"></div>
      <div class="field"><label>Metodo</label><select id="p-metodo">${METODI.map(m => `<option value="${esc(m)}" ${(rec.metodo_pagamento || 'bonifico') === m ? 'selected' : ''}>${m || '—'}</option>`).join('')}</select></div>
    </div><button class="btn primary sm" id="p-save">Registra pagamento</button>`);
    formZone.appendChild(f);
    // Il pulsante va disabilitato durante la scrittura come in tutti gli
    // altri form del progetto: senza, un doppio click registrava due
    // pagamenti identici sulla stessa fattura.
    f.querySelector('#p-save').addEventListener('click', async () => {
      const importo = parseEuro(f.querySelector('#p-importo').value);
      const data_pagamento = f.querySelector('#p-data').value;
      if (!importo || importo <= 0 || !data_pagamento) { toast('Inserisci data e importo validi', 'err'); return; }
      if (!await confermaSeSuperaResiduo(importo, rec._residuo, () => fatture.get(rec.id))) return;
      const btn = f.querySelector('#p-save'); const old = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Registrazione…';
      try {
        await pagamenti.add(rec.id, { importo, data_pagamento, metodo: f.querySelector('#p-metodo').value || null }, ctx.user);
        toast('Pagamento registrato', 'ok');
        onChange(await fatture.get(rec.id));   // ridisegna tutto: il pulsante qui sopra non esiste più
      } catch (e) {
        toast('Errore: ' + e.message, 'err');
        btn.disabled = false; btn.innerHTML = old;
      }
    });
  });
  const btnProponi = wrap.querySelector('#proponi-pag');
  if (btnProponi) btnProponi.addEventListener('click', () => apriProponiPagamento(rec, ctx, aggiornaDopo(() => fatture.get(rec.id), onChange)));
  node.appendChild(wrap);
}

// ============================================================
//  Note di credito — documenti ricevuti dai fornitori: come i pagamenti,
//  anche l'operatore può registrarle e rimuoverle.
// ============================================================
function renderNoteCredito(node, rec, ctx, onChange) {
  clear(node);
  const righe = rec.note_credito_righe || [];
  const wrap = el(`<div class="card" style="margin-top:14px"><div class="card-h">Note di credito</div><div class="card-b">
    <div class="nc-list"></div>
    <button class="btn sm" style="margin-top:10px" id="add-nc" data-scrive>+ Aggiungi nota di credito</button>
  </div></div>`);
  const list = wrap.querySelector('.nc-list');
  for (const n of righe.slice().sort((a, b) => (a.note_credito?.data || '').localeCompare(b.note_credito?.data || ''))) {
    const nc = n.note_credito || {};
    const row = el(`<div class="pag-row"><span>${fmtDate(nc.data)} · ${fmtEuro(n.importo)} ${nc.numero ? '· n. ' + esc(nc.numero) : ''} ${nc.note ? '· ' + esc(nc.note) : ''}</span><button class="rm" data-id="${n.id}" data-scrive>✕</button></div>`);
    row.querySelector('.rm').addEventListener('click', async () => {
      if (!await confirmDialog('Rimuovere il collegamento di questa nota di credito a questa fattura?', { danger: true, okLabel: 'Rimuovi' })) return;
      try {
        const esito = await noteCredito.removeRiga(n.id);
        onChange(await fatture.get(rec.id));
        toast(esito?.testataRimasta
          ? 'Nota di credito tolta dalla fattura, ma il documento non è stato eliminato: avvisa chi amministra il portale'
          : 'Nota di credito rimossa', esito?.testataRimasta ? 'err' : 'ok');
      } catch (e) { toast('Errore: ' + e.message, 'err'); }
    });
    list.appendChild(row);
  }
  if (!righe.length) list.appendChild(el('<div class="muted" style="font-size:13px">Nessuna nota di credito registrata.</div>'));

  wrap.querySelector('#add-nc').addEventListener('click', () => apriNuovaNotaCredito(ctx, aggiornaDopo(() => fatture.get(rec.id), onChange), rec));
  node.appendChild(wrap);
}

// ============================================================
//  Nuova nota di credito — può stornare più fatture insieme, ciascuna per
//  una quota diversa: capita spesso nella pratica che un unico documento
//  copra più fatture dello stesso fornitore. Aperta sia da qui (con la
//  fattura corrente già preselezionata) sia dalla dashboard come inserimento
//  manuale a sé stante (nessuna fattura preselezionata).
// ============================================================
// `iniziali` (facoltativo): campi già letti da un XML di nota di credito —
// numero, data, note, il testo con cui partire nella ricerca e, per
// l'abbinamento automatico, le fatture collegate con importo, partita IVA e
// nome del fornitore (vedi apriUpload e abbinaNotaCredito).
export function apriNuovaNotaCredito(ctx, onSaved, fatturaPreselezionata, iniziali = {}) {
  if (bloccaSolaLettura(ctx)) return;
  const body = el(`<div>
    <div class="form-row three">
      <div class="field"><label>Numero</label><input type="text" id="nc-numero" value="${esc(iniziali.numero || '')}"></div>
      <div class="field"><label>Data</label><input type="date" id="nc-data" value="${esc(iniziali.data || todayISO())}"></div>
      <div class="field"><label>Note</label><input type="text" id="nc-note" value="${esc(iniziali.note || '')}"></div>
    </div>
    <div id="nc-abbinamento"></div>
    <div id="nc-pinned"></div>
    <div class="field"><label>Altre fatture stornate da questa nota</label>
      <input type="text" id="nc-cerca" placeholder="Cerca fornitore o numero fattura…" value="${esc(iniziali.cerca || '')}">
    </div>
    <div id="nc-elenco" style="max-height:320px;overflow-y:auto;margin-top:8px"><div class="spinner sm"></div></div>
    <div class="residuo-box" style="margin-top:10px"><span>Fatture selezionate: <b id="nc-n-selezionate">0</b></span><span>Totale storno: <b id="nc-tot-selezionato">€ 0,00</b></span></div>
    <div id="nc-err" style="color:var(--danger);font-size:13px;margin-top:8px"></div>
  </div>`);
  const footer = el(`<div style="display:flex;gap:10px;width:100%">
    <div style="flex:1"></div>
    <button class="btn" id="nc-cancel">Annulla</button>
    <button class="btn primary" id="nc-save">Registra nota di credito</button>
  </div>`);
  const { close } = openModal({ title: 'Nuova nota di credito', body, footer, wide: true });
  footer.querySelector('#nc-cancel').addEventListener('click', close);

  const selezionate = new Map(); // fattura_id -> importo
  // Residuo di ogni fattura, per avvisare se lo storno lo supera: senza
  // avviso l'eccedenza spariva (il residuo si ferma a zero) e un errore di
  // battitura (1.500 invece di 150) chiudeva la fattura come stornata.
  const residui = new Map();
  if (fatturaPreselezionata) residui.set(fatturaPreselezionata.id, fatturaPreselezionata._residuo);

  function aggiornaRiepilogo() {
    const tot = [...selezionate.values()].reduce((s, v) => s + v, 0);
    body.querySelector('#nc-n-selezionate').textContent = selezionate.size;
    body.querySelector('#nc-tot-selezionato').textContent = fmtEuro(tot);
  }

  // Riga selezionabile per una fattura: usata sia per l'elenco cercabile sia
  // per la fattura preselezionata "appuntata" in cima, così restano sempre
  // coerenti fra loro. Il default è il residuo VERO (anche se 0): meglio
  // costringere a scrivere un importo a mano che proporre per sbaglio
  // l'intero valore di una fattura già saldata.
  function creaRigaFattura(f, preselezionata) {
    const checked = preselezionata || selezionate.has(f.id);
    if (checked && !selezionate.has(f.id)) selezionate.set(f.id, f._residuo);
    const row = el(`<div class="pag-row" style="align-items:center">
      <label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer">
        <input type="checkbox" ${checked ? 'checked' : ''}>
        <span>${esc(f.fornitore)} ${f.numero_fattura ? '· n. ' + esc(f.numero_fattura) : ''} · residuo ${fmtEuro(f._residuo)}</span>
      </label>
      <input ${CAMPO_DECIMALE} style="width:110px" placeholder="Importo €" value="${checked ? testoDecimale(selezionate.get(f.id)) : ''}" ${checked ? '' : 'disabled'}>
    </div>`);
    const checkbox = row.querySelector('input[type=checkbox]');
    const importoInput = row.querySelector('input[inputmode=decimal]');
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        selezionate.set(f.id, f._residuo);
        importoInput.value = testoDecimale(f._residuo);
        importoInput.disabled = false;
      } else {
        selezionate.delete(f.id);
        importoInput.value = '';
        importoInput.disabled = true;
      }
      aggiornaRiepilogo();
    });
    // Anche un valore vuoto o non valido va riportato nella mappa (come 0):
    // ignorandolo, restava memorizzato l'importo precedente e il salvataggio
    // usava una cifra DIVERSA da quella scritta a schermo, senza che il
    // controllo "ogni fattura deve avere un importo valido" se ne accorgesse.
    importoInput.addEventListener('input', () => {
      const v = parseEuro(importoInput.value);
      selezionate.set(f.id, v && v > 0 ? v : 0);
      aggiornaRiepilogo();
    });
    return row;
  }

  fatture.list().then(tutte => {
    for (const f of tutte) residui.set(f.id, f._residuo);
    // La fattura preselezionata ha una riga fissa, sempre visibile, separata
    // dall'elenco cercabile qui sotto: così resta sempre sotto controllo,
    // anche se ce ne sono più di 200 (il limite di visualizzazione
    // dell'elenco cercabile) o se non compare nella pagina corrente.
    if (fatturaPreselezionata) {
      body.querySelector('#nc-pinned').appendChild(creaRigaFattura(fatturaPreselezionata, true));
      aggiornaRiepilogo();
    }
    // Nota letta da XML: le fatture che dichiara di stornare si spuntano da
    // sole, con l'importo della nota (vedi abbinaNotaCredito).
    const abbinate = new Set();
    if (iniziali.collegate?.length) {
      const esito = abbinaNotaCredito({ fatture: tutte, collegate: iniziali.collegate, partita_iva: iniziali.partita_iva, nome: iniziali.nome, campoNome: 'fornitore', importo: iniziali.importo });
      for (const a of esito.abbinate) {
        selezionate.set(a.fattura.id, a.importo);
        abbinate.add(a.fattura.id);
        body.querySelector('#nc-pinned').appendChild(creaRigaFattura(a.fattura, true));
      }
      body.querySelector('#nc-abbinamento').appendChild(bannerAbbinamento(esito));
      if (esito.abbinate.length) body.querySelector('#nc-cerca').value = '';
      aggiornaRiepilogo();
    }
    const apribili = tutte.filter(f => f.stato !== 'stornata' && f.id !== fatturaPreselezionata?.id && !abbinate.has(f.id));

    function disegnaElenco(filtro) {
      const elenco = body.querySelector('#nc-elenco');
      clear(elenco);
      const q = (filtro || '').trim().toLowerCase();
      const righeMostrate = apribili.filter(f => !q || (f.fornitore || '').toLowerCase().includes(q) || (f.numero_fattura || '').toLowerCase().includes(q));
      if (!righeMostrate.length) { elenco.appendChild(el('<div class="muted" style="font-size:13px">Nessuna fattura trovata.</div>')); return; }
      for (const f of righeMostrate.slice(0, 200)) elenco.appendChild(creaRigaFattura(f, false)); // limite di visualizzazione: la ricerca restringe, non serve mostrarle tutte
    }

    disegnaElenco(body.querySelector('#nc-cerca').value);
    aggiornaRiepilogo();
    body.querySelector('#nc-cerca').addEventListener('input', debounce(e => disegnaElenco(e.target.value), 200));
  }).catch(e => {
    const elenco = body.querySelector('#nc-elenco');
    clear(elenco);
    elenco.appendChild(el(`<div style="color:var(--danger);font-size:13px">Elenco delle fatture non caricato: ${esc(e.message)}</div>`));
  });

  footer.querySelector('#nc-save').addEventListener('click', async () => {
    const err = body.querySelector('#nc-err'); err.textContent = '';
    const data = body.querySelector('#nc-data').value;
    if (!data) { err.textContent = 'Indica la data della nota di credito.'; return; }
    if (!selezionate.size) { err.textContent = 'Seleziona almeno una fattura da stornare.'; return; }
    const righe = [...selezionate.entries()].map(([fattura_id, importo]) => ({ fattura_id, importo }));
    if (righe.some(r => !r.importo || r.importo <= 0)) { err.textContent = 'Ogni fattura selezionata deve avere un importo valido.'; return; }
    const oltre = righe.filter(r => residui.has(r.fattura_id) && r.importo - (residui.get(r.fattura_id) || 0) > 0.005);
    if (oltre.length && !await confirmDialog(
      `Lo storno supera quanto resta da pagare su ${oltre.length === 1 ? '1 fattura' : oltre.length + ' fatture'} (${oltre.map(r => `${fmtEuro(r.importo)} su un residuo di ${fmtEuro(residui.get(r.fattura_id))}`).join('; ')}). L'eccedenza non comparirà da nessuna parte. Registrare lo stesso?`,
      { okLabel: 'Registra lo stesso' })) return;
    const btn = footer.querySelector('#nc-save'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Registrazione…';
    try {
      await noteCredito.create({
        numero: body.querySelector('#nc-numero').value.trim() || null,
        data,
        note: body.querySelector('#nc-note').value.trim() || null,
      }, righe);
      toast(`Nota di credito registrata su ${plurale(righe.length, 'fattura', 'fatture')}`, 'ok');
      close();
      onSaved();
    } catch (e) {
      err.textContent = 'Errore: ' + e.message;
      btn.disabled = false; btn.innerHTML = old;
    }
  });
}

// ============================================================
//  Caricamento multiplo (dashboard → "Carica PDF/XML", o drag&drop sulla
//  dashboard: in quel caso i file arrivano già in `fileIniziali`).
// ------------------------------------------------------------
//  Le fatture si elaborano una alla volta, a grandezza piena (stessa
//  anteprima dell'editor singolo): con più file mostrati assieme
//  l'anteprima di ciascuno era troppo piccola per essere leggibile. Salvando
//  o scartando la fattura corrente si passa automaticamente alla successiva
//  in coda; si possono comunque trascinare altri file mentre si lavora.
// ============================================================
export function apriUpload(ctx, onSaved, fileIniziali) {
  if (bloccaSolaLettura(ctx)) return;
  const body = el(`<div>
    <div class="dropzone" id="dz">
      <div class="big">📎</div>
      <div><b>Trascina qui i file</b> oppure clicca per selezionarli</div>
      <div class="hint">PDF/immagini (letti con AI Gemini) o XML di fattura elettronica, anche firmati .p7m (letti gratis, senza AI). Si elaborano una alla volta.</div>
      <input type="file" id="dz-input" multiple accept=".pdf,.xml,.p7m,image/*" style="display:none">
    </div>
    <div class="upload-progress" id="up-progress" style="display:none"></div>
    <div id="up-corrente"></div>
  </div>`);
  const footer = el(`<div style="display:flex;justify-content:flex-end;width:100%"><button class="btn" id="chiudi">Chiudi</button></div>`);
  // Le fatture si salvano una alla volta: la dashboard va ricaricata a
  // prescindere da come si chiude la finestra (pulsante Chiudi, ✕, Esc, sfondo).
  let salvateAlmenoUna = false;
  const previewUrls = []; // anteprime create per i file di questa sessione: revocate tutte alla chiusura
  const { close, modal } = openModal({
    title: 'Carica fatture (PDF / XML)', body, footer, wide: true,
    onClose: () => { previewUrls.forEach(u => URL.revokeObjectURL(u)); if (salvateAlmenoUna) onSaved(); },
  });
  modal.style.maxWidth = '1500px'; // largo abbastanza da rendere l'anteprima del documento leggibile
  footer.querySelector('#chiudi').addEventListener('click', () => close());

  const dz = body.querySelector('#dz');
  const input = body.querySelector('#dz-input');
  dz.addEventListener('click', () => input.click());
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag'); handleFiles(e.dataTransfer.files); });
  // Il campo si svuota dopo aver preso i file: senza, riselezionare lo STESSO
  // file (tipico dopo un errore di lettura, per riprovare) non faceva scattare
  // "change" e sembrava che il pulsante non funzionasse.
  input.addEventListener('change', () => { handleFiles(input.files); input.value = ''; });

  const coda = [];
  let totale = 0;       // file arrivati in totale in questa sessione
  let completate = 0;   // salvate o scartate
  let corrente = null;  // file mostrato adesso, o null se la coda è libera
  const lettore = letturaAnticipata(estraiCampiDaFile);

  if (fileIniziali && fileIniziali.length) handleFiles(fileIniziali);

  function handleFiles(fileList) {
    for (const file of fileList) { coda.push(file); totale++; }
    aggiornaProgresso();
    avanza();
    lettore.anticipa(coda);   // file aggiunti mentre se ne sta verificando un altro
  }

  function aggiornaProgresso() {
    const prog = body.querySelector('#up-progress');
    if (!totale) { prog.style.display = 'none'; return; }
    prog.style.display = '';
    prog.textContent = `Fattura ${Math.min(completate + 1, totale)} di ${totale}`;
  }

  function avanza() {
    if (corrente) return; // una fattura è già in visualizzazione: si aspetta salva/scarta
    const zona = body.querySelector('#up-corrente');
    if (!coda.length) {
      clear(zona);
      if (totale) zona.appendChild(el(`<div class="empty-state"><div class="big">✅</div><p>Tutti i file caricati sono stati elaborati.</p></div>`));
      return;
    }
    corrente = coda.shift();
    aggiornaProgresso();
    mostraCorrente(corrente);
    lettore.anticipa(coda);
  }

  function completaCorrente() {
    corrente = null;
    completate++;
    avanza();
  }

  function mostraCorrente(file) {
    const zona = body.querySelector('#up-corrente');
    clear(zona);
    const box = el(`<div class="upload-item">
      <div class="u-head"><span>📄 ${esc(file.name)}</span><span class="u-status">Lettura in corso…</span></div>
      <div class="u-errore-zona"></div>
      <div class="editor-2col">
        <div class="col">
          <div class="u-fields">
            <div class="field"><label>Fornitore</label><input type="text" class="i-fornitore"></div>
            <div class="field"><label>N. fattura</label><input type="text" class="i-numero"></div>
            <div class="field"><label>Data</label><input type="date" class="i-data"></div>
            <div class="field"><label>Importo €</label><input ${CAMPO_DECIMALE} class="i-importo"></div>
          </div>
          <div class="u-fields" style="margin-top:8px">
            <div class="field"><label>Scadenza</label><input type="date" class="i-scadenza">
              <div style="display:flex;gap:6px;margin-top:6px">
                <button type="button" class="btn ghost sm i-scad-30" title="Calcola: data fattura + 30 giorni">30gg</button>
                <button type="button" class="btn ghost sm i-scad-60" title="Calcola: data fattura + 60 giorni">60gg</button>
              </div>
            </div>
            <div class="field"><label>Metodo</label><select class="i-metodo">${METODI.map(m => `<option value="${esc(m)}">${m || '—'}</option>`).join('')}</select></div>
            <div class="field" style="grid-column:span 2"><label>Note</label><input type="text" class="i-note"></div>
          </div>
          <div style="margin-top:8px">${campiRitenutaHtml()}</div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn primary i-save">💾 Salva fattura</button>
            <button class="btn ghost i-skip">Scarta</button>
          </div>
          <div class="i-err" style="color:var(--danger);font-size:13px;margin-top:8px"></div>
        </div>
        <div class="col" id="preview-col"><div class="file-preview" id="file-preview"></div></div>
      </div>
    </div>`);
    zona.appendChild(box);
    collegaAutocompletamento(box.querySelector('.i-fornitore'), () => fatture.fornitoriNoti());
    collegaCampiRitenuta(box);

    box.querySelector('.i-scad-30').addEventListener('click', () => impostaScadenzaOffset(box, '.i-data', '.i-scadenza', 30));
    box.querySelector('.i-scad-60').addEventListener('click', () => impostaScadenzaOffset(box, '.i-data', '.i-scadenza', 60));

    const { node, url } = renderAnteprimaFile(file);
    if (url) previewUrls.push(url);
    box.querySelector('#file-preview').appendChild(node);

    const status = box.querySelector('.u-status');
    let estrattiCorrenti = {};
    lettore.leggi(file).then(estratti => {
      estrattiCorrenti = estratti;
      status.textContent = estratti._viaAI ? 'Letto con AI — verifica prima di salvare' : 'Letto da XML — verifica prima di salvare';
      if (estratti.fornitore) box.querySelector('.i-fornitore').value = estratti.fornitore;
      if (estratti.numero_fattura) box.querySelector('.i-numero').value = estratti.numero_fattura;
      if (estratti.data_fattura) box.querySelector('.i-data').value = estratti.data_fattura;
      if (estratti.importo !== null && estratti.importo !== undefined) box.querySelector('.i-importo').value = testoDecimale(estratti.importo);
      if (estratti.scadenza) box.querySelector('.i-scadenza').value = estratti.scadenza;
      if (estratti.metodo_pagamento) box.querySelector('.i-metodo').value = metodoAmmesso(estratti.metodo_pagamento);
      if (estratti.note) box.querySelector('.i-note').value = estratti.note;
      compilaRitenuta(box, estratti);
      if (estratti.nota_credito) mostraComeNotaCredito(estratti);
    }).catch(err => {
      status.textContent = '⚠️ errore di lettura';
      box.querySelector('.u-errore-zona').appendChild(bannerErroreLettura(err.message));
    });

    // Un TD04/TD08 è uno storno, non un debito: salvato come fattura finiva
    // fra i "Da pagare" con importo positivo. Il salvataggio come fattura si
    // spegne, e al suo posto si apre la registrazione della nota di credito,
    // già compilata, con la ricerca puntata sulla fattura che il documento
    // dichiara di stornare.
    function mostraComeNotaCredito(estratti) {
      status.textContent = 'Nota di credito — da registrare come storno';
      const salva = box.querySelector('.i-save');
      salva.disabled = true;
      salva.title = 'Una nota di credito non si registra come fattura';
      const banner = el(`<div class="banner warn" style="margin-bottom:10px"><div class="bi">↩️</div><div>
        <b>Questo documento è una nota di credito${estratti.tipo_documento ? ` (${esc(estratti.tipo_documento)})` : ''}</b>
        <div class="small">Non va registrato come fattura da pagare: si registra come storno della fattura a cui si riferisce${estratti.riferimento ? ` (n. ${esc(estratti.riferimento)})` : ''}.</div>
        <button type="button" class="btn primary sm" style="margin-top:8px">↩️ Registra come nota di credito</button>
      </div></div>`);
      banner.querySelector('button').addEventListener('click', () => {
        apriNuovaNotaCredito(ctx, () => { salvateAlmenoUna = true; completaCorrente(); }, null, {
          numero: estratti.numero_fattura,
          data: estratti.data_fattura,
          note: [estratti.fornitore, estratti.importo != null ? `totale ${testoDecimale(estratti.importo)} €` : ''].filter(Boolean).join(' · '),
          cerca: estratti.riferimento || estratti.fornitore || '',
          collegate: estratti.collegate,
          partita_iva: estratti.partita_iva,
          nome: estratti.fornitore,
          importo: estratti.importo,
        });
      });
      box.querySelector('.u-errore-zona').appendChild(banner);
    }

    box.querySelector('.i-skip').addEventListener('click', () => completaCorrente());
    box.querySelector('.i-save').addEventListener('click', async () => {
      if (estrattiCorrenti.nota_credito) return;
      const payload = {
        fornitore: box.querySelector('.i-fornitore').value.trim(),
        numero_fattura: box.querySelector('.i-numero').value.trim() || null,
        data_fattura: box.querySelector('.i-data').value || null,
        importo: parseEuro(box.querySelector('.i-importo').value),
        scadenza: box.querySelector('.i-scadenza').value || null,
        metodo_pagamento: box.querySelector('.i-metodo').value || null,
        note: box.querySelector('.i-note').value.trim() || null,
        partita_iva: estrattiCorrenti.partita_iva || null,
      };
      const err = box.querySelector('.i-err'); err.textContent = '';
      if (!payload.fornitore || !payload.importo || payload.importo <= 0) { err.textContent = 'Compila almeno fornitore e importo.'; return; }
      const rit = leggiRitenuta(box);
      if (rit.errore) { err.textContent = rit.errore; return; }
      payload.ritenuta = rit.ritenuta;
      payload.ritenuta_codice_tributo = rit.ritenuta_codice_tributo;
      if (!await confermaSeDuplicato(payload, null)) return;
      const btn = box.querySelector('.i-save'); btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Salvataggio…';
      try {
        await salvaFattura(payload, estrattiCorrenti._viaAI);
        salvateAlmenoUna = true;
        toast('Fattura salvata', 'ok');
        completaCorrente();
      } catch (e) {
        err.textContent = 'Errore: ' + e.message;
        btn.disabled = false; btn.innerHTML = '💾 Salva fattura';
      }
    });
  }
}

// ============================================================
//  Controllo duplicati
// ------------------------------------------------------------
//  Non esiste un vincolo di unicità nel database: fornitori diversi possono
//  usare la stessa numerazione, e reinserire volutamente un documento deve
//  restare possibile. Qui ci si limita ad avvisare quando esiste già una
//  fattura con lo stesso numero dello stesso fornitore, chiedendo conferma:
//  prima il doppione veniva creato in silenzio e finiva nei totali due volte.
//  Ritorna true se si può procedere.
// ============================================================
async function confermaSeDuplicato(payload, escludiId) {
  let doppia = null;
  try { doppia = await fatture.trovaDuplicato(payload, escludiId); }
  catch { return true; }   // un intoppo nella verifica non deve impedire il salvataggio
  if (!doppia) return true;
  return confirmDialog(
    "Esiste già una fattura di " + doppia.fornitore + " con numero " + doppia.numero_fattura +
    " (del " + fmtDate(doppia.data_fattura) + ", " + fmtEuro(doppia.importo) + "). Salvare comunque?",
    { danger: true, okLabel: "Salva comunque" });
}

// ============================================================
//  Salvataggio di una fattura
// ------------------------------------------------------------
//  Il file caricato serve solo per estrarre i campi (AI o parsing XML): non
//  viene conservato da nessuna parte, quindi qui si salva solo il record.
//  Se manca la scadenza di una fattura NUOVA (senza data indicata, letta o
//  inserita a mano) si applica lo scadenzario di default configurato in
//  Impostazioni. Solo alla creazione, non in modifica: altrimenti svuotare
//  deliberatamente la scadenza di una fattura già esistente non aveva alcun
//  effetto, perché veniva ricalcolata da capo ad ogni salvataggio.
// ============================================================
async function salvaFattura(payload, viaAI) {
  // I nomi già usati sono in cache per tutta la sessione (vedi nomiNoti): un
  // fornitore appena inserito deve comparire fra i suggerimenti della fattura
  // successiva, non solo dopo aver ricaricato la pagina.
  svuotaCacheNomi();
  if (payload.id) return fatture.save(payload);
  if (!payload.scadenza) payload.scadenza = await scadenzaDefault(payload.data_fattura);
  const id = nuovoIdFattura();
  return fatture.save({ ...payload, id, estratta_da_ai: !!viaAI }, { nuovo: true });
}

async function scadenzaDefault(dataFattura) {
  if (!dataFattura) return null;   // niente da cui calcolare un'offset
  let giorni = 60;
  try {
    const s = await impostazioni.get();
    if (Number.isFinite(s?.giorni_scadenza_default)) giorni = s.giorni_scadenza_default;
  } catch { /* un intoppo nella lettura non deve impedire il salvataggio: si usa il default */ }
  return sommaGiorniISO(dataFattura, giorni);
}

// ============================================================
//  Estrazione campi: XML fattura elettronica (locale) o PDF/immagine (AI)
// ============================================================
async function estraiCampiDaFile(file) {
  const isXml = isFileFatturaElettronica(file.name);
  if (isXml) {
    const text = await leggiXmlFattura(file);   // sbusta anche i .p7m firmati
    if (!isXmlFatturaElettronica(file.name, text)) throw new Error('Il file XML non sembra una Fattura Elettronica nel formato standard.');
    const estratti = parseFatturaXml(text);
    return { ...estratti, _viaAI: false };
  }
  const { getAccessToken } = await import('../lib/supabase.js');
  const { CONFIG } = await import('../config.js');
  const token = await getAccessToken();
  if (!token) throw new Error('Sessione non valida: ricarica la pagina e riaccedi.');
  const dataBase64 = await fileToBase64(file);
  const res = await fetch(CONFIG.api.estraiFattura, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ filename: file.name, mimeType: file.type || 'application/pdf', dataBase64 }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Estrazione non riuscita (${res.status}).`);
  return { ...data.estratti, _viaAI: true };
}

