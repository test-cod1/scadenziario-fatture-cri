// ============================================================
//  IL MODULO DI UNA PROCEDURA — nuova o già esistente.
//  Obbligatorio solo il titolo. I passi si scrivono uno per riga (la
//  pagina di lettura li numera); la categoria è un testo libero con i
//  suggerimenti di quelle già usate e di qualche classica.
// ============================================================
import { procedure as store, elencoPassi, CATEGORIE_SUGGERITE } from '../data/store.js';
import { el, esc, toast } from '../../lib/ui.js';
import { sorvegliaUscita, armaGuardiaIndietro } from '../../lib/uscita.js';

const BOZZA = { titolo: '', categoria: '', scopo: '', passi: '', responsabile: '', documenti: '', note: '' };

export async function renderModifica(view, id, ctx) {
  const nuova = !id;
  // In sola visualizzazione il modulo non c'è, ma l'indirizzo si può sempre
  // scrivere a mano: invece di un modulo che non salverebbe, si dice perché.
  if (ctx.solaLettura) {
    view.appendChild(el(`<div class="empty-state"><div class="big">👁</div>
      <p><b>Sola visualizzazione</b></p>
      <p>Puoi consultare le procedure ma non scriverle. <a href="${nuova ? '#/procedure/elenco' : `#/procedure/procedura/${esc(id)}`}">Torna indietro</a>.</p></div>`));
    return;
  }
  let rec = nuova ? { ...BOZZA } : await store.get(id);
  let usate = [];
  try { usate = [...new Set((await store.list()).map(p => p.categoria).filter(Boolean))]; } catch { /* solo suggerimenti */ }
  const categorie = [...new Set([...usate, ...CATEGORIE_SUGGERITE])];
  let sporco = false;
  const indietro = nuova ? '#/procedure/elenco' : `#/procedure/procedura/${rec.id}`;

  const editor = el(`<div class="dir-editor">
    <div class="page-head">
      <div><h1>${nuova ? 'Nuova procedura' : 'Modifica procedura'}</h1>
        <p>${nuova ? 'Il titolo e i passi, uno per riga: il resto è facoltativo.' : esc(rec.titolo)}</p></div>
      <div class="actions">
        <a class="btn" href="${indietro}">← ${nuova ? 'Elenco' : 'Annulla'}</a>
        <button class="btn primary" data-salva data-scrive>💾 Salva</button>
      </div>
    </div>

    <div class="card"><div class="card-b">
      <div class="form-row">
        <div class="field"><label for="f-titolo">Titolo *</label>
          <input type="text" id="f-titolo" placeholder="es. Rimborso spese ai volontari" autocomplete="off"></div>
        <div class="field"><label for="f-categoria">Categoria</label>
          <input type="text" id="f-categoria" list="f-categorie" placeholder="es. Amministrazione" autocomplete="off">
          <datalist id="f-categorie">${categorie.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      </div>
      <div class="field"><label for="f-scopo">A cosa serve</label>
        <textarea id="f-scopo" rows="2" placeholder="Quando si applica e cosa si ottiene alla fine"></textarea></div>
      <div class="field"><label for="f-passi">Passi</label>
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
    titolo: $('#f-titolo'), categoria: $('#f-categoria'), scopo: $('#f-scopo'), passi: $('#f-passi'),
    responsabile: $('#f-responsabile'), documenti: $('#f-documenti'), note: $('#f-note'),
  };

  function conta() {
    const n = elencoPassi(campi.passi.value).length;
    $('[data-conta]').textContent = n ? `${n} ${n === 1 ? 'passo' : 'passi'}: nella pagina saranno numerati da soli.` : 'Uno per riga: la numerazione la mette la pagina.';
  }

  for (const [k, c] of Object.entries(campi)) {
    c.value = k === 'categoria' && rec.categoria === 'Altro' && nuova ? '' : (rec[k] || '');
    c.addEventListener('input', () => { sporco = true; armaGuardiaIndietro(); if (k === 'passi') conta(); });
  }
  conta();

  let salvando = false;
  $('[data-salva]').addEventListener('click', async () => {
    if (salvando) return;          // doppio clic: una procedura sola
    const da = { ...rec };
    for (const [k, c] of Object.entries(campi)) da[k] = c.value;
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
