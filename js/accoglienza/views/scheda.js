// ============================================================
//  LA SCHEDA DI UNA PRENOTAZIONE — nuova o già esistente.
//  Obbligatori solo la famiglia e il giorno di arrivo. Senza stanza la
//  prenotazione resta in lista d'attesa; senza partenza resta aperta
//  «fino a nuovo avviso», come capita spesso con un ricovero.
//  Mentre si scrivono le date, la scheda dice quali stanze sono libere
//  (e con abbastanza letti) e se la stanza scelta è già occupata.
// ============================================================
import { stanze as storeStanze, prenotazioni as storePren } from '../data/store.js';
import { STATI, conflitti, stanzeLibere, perVilla, fase, FASI, notti } from '../calc.js';
import { el, esc, toast, confirmDialog, fmtDate, fmtDateTime, todayISO, plurale, puoEliminare } from '../../lib/ui.js';
import { sorvegliaUscita, armaGuardiaIndietro } from '../../lib/uscita.js';

const BOZZA = {
  stanza_id: '', famiglia: '', telefono: '', persone: 2, paziente: '', reparto: '',
  arrivo: '', partenza: '', stato: 'confermata', note: '',
};

export async function renderScheda(view, id, ctx, preimpostato) {
  const nuova = !id;
  if (nuova && ctx.solaLettura) {
    view.appendChild(el(`<div class="empty-state"><div class="big">👁</div>
      <p><b>Sola visualizzazione</b></p>
      <p>Puoi consultare le prenotazioni ma non aggiungerne. <a href="#/accoglienza/tabellone">Torna al tabellone</a>.</p></div>`));
    return;
  }
  const [stanze, tutte, trovata] = await Promise.all([
    storeStanze.list(), storePren.list(), nuova ? null : storePren.get(id),
  ]);
  if (!nuova && !trovata) {
    view.appendChild(el(`<div class="empty-state"><div class="big">🔎</div>
      <p><b>Prenotazione non trovata</b></p>
      <p>Può essere stata eliminata da un collega. <a href="#/accoglienza/prenotazioni">Torna all’elenco</a>.</p></div>`));
    return;
  }
  // Dal tabellone arrivano stanza e giorno: «1A_2026-12-09».
  const m = /^([A-Z0-9]{1,8})_(\d{4}-\d{2}-\d{2})$/.exec(String(preimpostato || ''));
  const daTabellone = nuova && m && stanze.some(s => s.id === m[1] && !s.ferma) && !Number.isNaN(Date.parse(m[2]));
  const bozza = daTabellone ? { ...BOZZA, stanza_id: m[1], arrivo: m[2] } : { ...BOZZA };
  const ritorno = daTabellone ? `#/accoglienza/tabellone/${m[2]}` : '#/accoglienza/prenotazioni';
  let rec = nuova ? bozza : trovata;
  const oggi = todayISO();
  let sporco = false;

  const opzioniStanze = perVilla(stanze).map(({ villa, stanze: el2 }) => `<optgroup label="${esc(villa)}">${el2.map(s =>
    `<option value="${esc(s.id)}" ${s.ferma && s.id !== rec.stanza_id ? 'disabled' : ''}>${esc(s.nome)} — ${s.ferma ? 'ferma' : s.letti != null ? plurale(s.letti, 'letto', 'letti') : 'letti non indicati'}</option>`).join('')}</optgroup>`).join('');

  const editor = el(`<div class="dir-editor">
    <div class="page-head">
      <div><h1>${nuova ? 'Nuova prenotazione' : esc(rec.famiglia)}</h1>
        <p data-sottotitolo>${nuova ? 'Chi arriva e quando: il resto si può completare dopo.' : ''}</p></div>
      <div class="actions">
        <a class="btn" href="${esc(ritorno)}">${daTabellone ? '← Tabellone' : '← Elenco'}</a>
        <button class="btn" data-partenza data-scrive hidden title="Segna che la famiglia è partita oggi: la stanza si libera">🧳 Partiti oggi</button>
        <button class="btn primary" data-salva data-scrive>💾 Salva</button>
      </div>
    </div>

    <div class="card"><div class="card-b">
      <h3 class="acc-sotto-titolo">La famiglia</h3>
      <div class="form-row">
        <div class="field"><label for="f-famiglia">Famiglia / referente *</label>
          <input type="text" id="f-famiglia" placeholder="es. Famiglia Rossi (Maria)" autocomplete="off"></div>
        <div class="field"><label for="f-telefono">Telefono</label>
          <input type="text" inputmode="tel" id="f-telefono" autocomplete="off"></div>
      </div>
      <div class="form-row three">
        <div class="field"><label for="f-persone">Persone</label>
          <input type="number" id="f-persone" min="1" max="20" step="1"><div class="hint" data-letti></div></div>
        <div class="field"><label for="f-paziente">Paziente</label>
          <input type="text" id="f-paziente" placeholder="nome del bambino, facoltativo" autocomplete="off"></div>
        <div class="field"><label for="f-reparto">Reparto / riferimento Gaslini</label>
          <input type="text" id="f-reparto" placeholder="facoltativo" autocomplete="off"></div>
      </div>

      <h3 class="acc-sotto-titolo">Il soggiorno</h3>
      <div class="form-row three">
        <div class="field"><label for="f-arrivo">Arrivo *</label><input type="date" id="f-arrivo"></div>
        <div class="field"><label for="f-partenza">Partenza</label><input type="date" id="f-partenza">
          <div class="hint" data-notti>Vuota = fino a nuovo avviso.</div></div>
        <div class="field"><label for="f-stato">Stato</label>
          <select id="f-stato">${STATI.map(s => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="f-stanza">Stanza</label>
        <select id="f-stanza"><option value="">— Nessuna: lista d’attesa —</option>${opzioniStanze}</select>
        <div class="acc-avviso" data-conflitto hidden></div>
        <div class="hint" data-libere></div></div>
      <div class="field"><label for="f-note">Note</label>
        <textarea id="f-note" rows="3" placeholder="Esigenze particolari, chi ha segnalato la famiglia, chiavi consegnate…"></textarea></div>
    </div></div>

    ${nuova ? '' : `<div class="str-elimina">
      ${puoEliminare(ctx, rec) ? '<button class="btn danger ghost" data-elimina>🗑️ Elimina questa prenotazione</button>' : ''}
      <span class="muted small" data-meta></span></div>`}
  </div>`);
  view.appendChild(editor);

  const $ = (s) => editor.querySelector(s);
  const campi = {
    famiglia: $('#f-famiglia'), telefono: $('#f-telefono'), persone: $('#f-persone'), paziente: $('#f-paziente'),
    reparto: $('#f-reparto'), arrivo: $('#f-arrivo'), partenza: $('#f-partenza'), stato: $('#f-stato'),
    stanza: $('#f-stanza'), note: $('#f-note'),
  };

  function raccogli() {
    return {
      ...rec,
      famiglia: campi.famiglia.value.trim(), telefono: campi.telefono.value, persone: campi.persone.value,
      paziente: campi.paziente.value, reparto: campi.reparto.value,
      arrivo: campi.arrivo.value || null, partenza: campi.partenza.value || null,
      stato: campi.stato.value, stanza_id: campi.stanza.value || null, note: campi.note.value,
    };
  }

  function aggiorna() {
    const d = raccogli();
    const persone = Number(d.persone) || 0;
    const st = stanze.find(s => s.id === d.stanza_id);
    // Letti
    $('[data-letti]').textContent = st && st.letti != null && persone > st.letti
      ? `⚠ La stanza ${st.nome} ha ${plurale(st.letti, 'letto', 'letti')}.` : '';
    // Notti
    $('[data-notti]').textContent = d.arrivo && d.partenza && d.partenza > d.arrivo
      ? plurale(notti(d, oggi), 'notte', 'notti') : d.partenza && d.arrivo ? '⚠ La partenza deve essere dopo l’arrivo.' : 'Vuota = fino a nuovo avviso.';
    // Sovrapposizioni
    const conf = d.stato === 'annullata' || !d.arrivo ? [] : conflitti(d, tutte);
    const avviso = $('[data-conflitto]');
    avviso.hidden = !conf.length;
    avviso.innerHTML = conf.length ? `⚠ La stanza ${esc(st?.nome || '')} è già occupata: ${conf.map(c =>
      `<a href="#/accoglienza/prenotazione/${esc(c.id)}">${esc(c.famiglia)}</a> (dal ${esc(fmtDate(c.arrivo))}${c.partenza ? ' al ' + esc(fmtDate(c.partenza)) : ', partenza da definire'})`).join('; ')}` : '';
    // Stanze libere per queste date
    const libere = d.arrivo && d.stato !== 'annullata' && !ctx.solaLettura
      ? stanzeLibere(stanze, tutte, { arrivo: d.arrivo, partenza: d.partenza, persone, esclusa: rec.id }) : [];
    const box = $('[data-libere]');
    box.innerHTML = !d.arrivo || ctx.solaLettura ? ''
      : libere.length ? 'Libere in queste date: ' + libere.map(s =>
        `<button type="button" class="chip acc-scegli ${s.id === d.stanza_id ? 'ok' : ''}" data-stanza="${esc(s.id)}">${esc(s.nome)}${s.letti != null ? ` · ${s.letti}` : ''}</button>`).join(' ')
        : 'Nessuna stanza libera con abbastanza letti in queste date: si può lasciare in lista d’attesa.';
    box.querySelectorAll('[data-stanza]').forEach(b => b.addEventListener('click', () => {
      campi.stanza.value = b.dataset.stanza; modificato(); aggiorna();
    }));
    // Partiti oggi: solo se sono in casa e la partenza non è già passata
    const f = nuova ? null : fase(rec, oggi);
    $('[data-partenza]').hidden = nuova || ctx.solaLettura || f !== 'in_corso';
    if (!nuova) {
      $('[data-sottotitolo]').innerHTML = `<span class="chip ${FASI[f].classe}">${esc(FASI[f].label)}</span>`
        + (st ? ` ${esc(st.villa)} · stanza ${esc(st.nome)}` : '');
    }
  }

  function riempi() {
    campi.famiglia.value = rec.famiglia || '';
    campi.telefono.value = rec.telefono || '';
    campi.persone.value = rec.persone ?? 1;
    campi.paziente.value = rec.paziente || '';
    campi.reparto.value = rec.reparto || '';
    campi.arrivo.value = rec.arrivo || '';
    campi.partenza.value = rec.partenza || '';
    campi.stato.value = rec.stato || 'confermata';
    campi.stanza.value = rec.stanza_id || '';
    campi.note.value = rec.note || '';
    if (!nuova) $('[data-meta]').textContent = `Inserita il ${fmtDateTime(rec.created_at)}` + (rec.updated_at && rec.updated_at !== rec.created_at ? ` · modificata il ${fmtDateTime(rec.updated_at)}` : '');
    aggiorna();
    sporco = false;
  }

  const modificato = () => { sporco = true; armaGuardiaIndietro(); };
  for (const c of Object.values(campi)) {
    c.addEventListener(c.tagName === 'SELECT' || c.type === 'date' ? 'change' : 'input', () => { modificato(); aggiorna(); });
  }

  let salvando = false;
  async function salva(modifiche = {}) {
    if (salvando) return;
    const d = { ...raccogli(), ...modifiche };
    if (!d.famiglia) { toast('Scrivi il nome della famiglia', 'err'); campi.famiglia.focus(); return; }
    if (!d.arrivo) { toast('Indica il giorno di arrivo', 'err'); campi.arrivo.focus(); return; }
    if (d.partenza && d.partenza <= d.arrivo) { toast('La partenza deve essere dopo l’arrivo', 'err'); campi.partenza.focus(); return; }
    if (d.stato !== 'annullata' && conflitti(d, tutte).length) { toast('La stanza è già occupata in quei giorni', 'err'); campi.stanza.focus(); return; }
    salvando = true;
    try {
      rec = await storePren.save(d);
      toast(nuova ? (d.stanza_id ? 'Prenotazione salvata' : 'Famiglia messa in lista d’attesa') : 'Modifiche salvate', 'ok');
    } catch (e) { toast('Salvataggio non riuscito: ' + e.message, 'err'); return; }
    finally { salvando = false; }
    sporco = false;
    ctx.go(ritorno);
  }

  $('[data-salva]').addEventListener('click', () => salva());
  $('[data-partenza]').addEventListener('click', async () => {
    if (!await confirmDialog(`Segnare che ${rec.famiglia} è partita oggi (${fmtDate(oggi)})? La stanza torna libera da oggi.`, { okLabel: 'Partiti oggi' })) return;
    // La partenza non può coincidere con l'arrivo: chi arriva e riparte lo
    // stesso giorno non ha occupato la stanza per nessuna notte.
    if (oggi <= rec.arrivo) { toast('Sono arrivati oggi: se non si fermano, annulla la prenotazione', 'err'); return; }
    await salva({ partenza: oggi });
  });
  $('[data-elimina]')?.addEventListener('click', async () => {
    if (!await confirmDialog(`Eliminare la prenotazione di «${rec.famiglia}»? Per tenerne traccia puoi invece metterla «Annullata».`, { danger: true, okLabel: 'Elimina' })) return;
    try { await storePren.remove(rec.id); }
    catch (e) { toast(e.message, 'err'); return; }
    sporco = false;
    toast('Prenotazione eliminata', 'ok');
    ctx.go('#/accoglienza/prenotazioni');
  });

  riempi();
  if (ctx.solaLettura) for (const c of Object.values(campi)) c.disabled = true;
  if (nuova) campi.famiglia.focus();
  sorvegliaUscita(editor, () => sporco);
}
