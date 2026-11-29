// ============================================================
//  IL MODULO DI UNA PROCEDURA — nuova o già esistente.
//  Obbligatorio solo il titolo. I passi si scrivono uno per riga: nella
//  pagina della procedura diventano la to do list da spuntare. La card in
//  cui sta si sceglie dalla tendina; arrivando da una card, è già quella.
// ============================================================
import { procedure as store, cartelle as storeC, elencoPassi, alberoPiatto } from '../data/store.js';
import { el, esc, toast } from '../../lib/ui.js';
import { sorvegliaUscita, armaGuardiaIndietro } from '../../lib/uscita.js';

const BOZZA = { titolo: '', cartella_id: null, scopo: '', passi: '', responsabile: '', documenti: '', note: '' };

export async function renderModifica(view, id, ctx, cartellaIniziale) {
  const nuova = !id;
  // In sola visualizzazione il modulo non c'è, ma l'indirizzo si può sempre
  // scrivere a mano: invece di un modulo che non salverebbe, si dice perché.
  if (ctx.solaLettura) {
    view.appendChild(el(`<div class="empty-state"><div class="big">👁</div>
      <p><b>Sola visualizzazione</b></p>
      <p>Puoi consultare le procedure ma non scriverle. <a href="${nuova ? '#/procedure/elenco' : `#/procedure/procedura/${esc(id)}`}">Torna indietro</a>.</p></div>`));
    return;
  }
  let [rec, tutte] = await Promise.all([nuova ? { ...BOZZA } : store.get(id), storeC.list()]);
  // store.get restituisce null per una procedura che non c'è più: come nella
  // vista della procedura, lo si dice invece di fermarsi su un errore.
  if (!rec) {
    view.appendChild(el(`<div class="empty-state"><div class="big">🔎</div><p><b>Procedura non trovata</b></p>
      <p>Forse è stata eliminata. <a href="#/procedure/elenco">Torna alle procedure</a>.</p></div>`));
    return;
  }
  if (nuova && cartellaIniziale && tutte.some(c => c.id === cartellaIniziale)) rec.cartella_id = cartellaIniziale;
  const albero = alberoPiatto(tutte);
  let sporco = false;
  const indietro = !nuova ? `#/procedure/procedura/${rec.id}`
    : rec.cartella_id ? `#/procedure/cartella/${rec.cartella_id}` : '#/procedure/elenco';

  const editor = el(`<div class="dir-editor">
    <div class="page-head">
      <div><h1>${nuova ? 'Nuova procedura' : 'Modifica procedura'}</h1>
        <p>${nuova ? 'Il titolo e i passaggi da fare, uno per riga: il resto è facoltativo.' : esc(rec.titolo)}</p></div>
      <div class="actions">
        <a class="btn" href="${indietro}">← Annulla</a>
        <button class="btn primary" data-salva data-scrive>💾 Salva</button>
      </div>
    </div>

    <div class="card"><div class="card-b">
      <div class="form-row">
        <div class="field"><label for="f-titolo">Titolo *</label>
          <input type="text" id="f-titolo" placeholder="es. Rimborso spese ai volontari" autocomplete="off"></div>
        <div class="field"><label for="f-cartella">In quale card</label>
          <select id="f-cartella"><option value="">— Nessuna card —</option>${albero.map(c =>
            `<option value="${esc(c.id)}">${'   '.repeat(c.livello)}${c.livello ? '↳ ' : ''}${esc(c.nome)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="f-scopo">A cosa serve</label>
        <textarea id="f-scopo" rows="2" placeholder="Quando si applica e cosa si ottiene alla fine"></textarea></div>
      <div class="field"><label for="f-passi">Passaggi da fare</label>
        <textarea id="f-passi" rows="10" placeholder="Uno per riga, nell'ordine in cui si fanno&#10;Raccogliere le ricevute&#10;Compilare il modulo di rimborso&#10;Farlo firmare al responsabile…"></textarea>
        <div class="hint" data-conta></div></div>
      <div class="form-row">
        <div class="field"><label for="f-responsabile">Chi se ne occupa</label>
          <input type="text" id="f-responsabile" placeholder="ufficio, ruolo o persona"></div>
      </div>
      <div class="field"><label for="f-documenti">Documenti e riferimenti</label>
        <textarea id="f-documenti" rows="3" placeholder="Moduli, link, normativa: uno per riga"></textarea></div>
      <div class="field"><label for="f-note">Note</label>
        <textarea id="f-note" rows="3" placeholder="Eccezioni, errori frequenti, a chi chiedere in caso di dubbi…"></textarea></div>
    </div></div>
  </div>`);
  view.appendChild(editor);

  const $ = (s) => editor.querySelector(s);
  const campi = {
    titolo: $('#f-titolo'), cartella_id: $('#f-cartella'), scopo: $('#f-scopo'), passi: $('#f-passi'),
    responsabile: $('#f-responsabile'), documenti: $('#f-documenti'), note: $('#f-note'),
  };

  function conta() {
    const n = elencoPassi(campi.passi.value).length;
    $('[data-conta]').textContent = n ? `${n} ${n === 1 ? 'passaggio' : 'passaggi'}: nella procedura diventano una to do list da spuntare.` : 'Uno per riga: nella procedura diventano una to do list da spuntare.';
  }

  for (const [k, c] of Object.entries(campi)) {
    c.value = rec[k] || '';
    c.addEventListener(c.tagName === 'SELECT' ? 'change' : 'input', () => { sporco = true; armaGuardiaIndietro(); if (k === 'passi') conta(); });
  }
  conta();

  let salvando = false;
  $('[data-salva]').addEventListener('click', async () => {
    if (salvando) return;          // doppio clic: una procedura sola
    const da = { ...rec };
    for (const [k, c] of Object.entries(campi)) da[k] = c.value || (k === 'cartella_id' ? null : '');
    if (!da.titolo.trim()) { toast('Dai un titolo alla procedura', 'err'); campi.titolo.focus(); return; }
    salvando = true;
    let salvata;
    try { salvata = await store.save(da); }
    catch (e) { toast('Salvataggio non riuscito: ' + e.message, 'err'); return; }
    finally { salvando = false; }
    sporco = false;
    toast(nuova ? 'Procedura aggiunta' : 'Modifiche salvate', 'ok');
    ctx.go(`#/procedure/procedura/${salvata.id}`);
  });

  campi.titolo.focus();
  sorvegliaUscita(editor, () => sporco);
}
