// ============================================================
//  UNA PROCEDURA, DA LEGGERE.
//  La pagina che si apre dall'elenco: scopo, passi numerati, chi se ne
//  occupa, documenti e note. Si stampa così com'è (il menu laterale e i
//  pulsanti spariscono in stampa, vedi .prc-documento in styles.css).
// ============================================================
import { procedure as store, elencoPassi, elencoRighe } from '../data/store.js';
import { el, esc, toast, confirmDialog, fmtDateTime } from '../../lib/ui.js';

// Gli indirizzi web dentro un testo diventano link; tutto il resto resta
// testo, protetto.
function conLink(testo) {
  return esc(testo).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g,
    (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
}
const paragrafi = (t) => String(t || '').split(/\n{2,}/).map(p => `<p>${conLink(p).replace(/\n/g, '<br>')}</p>`).join('');

export async function renderProcedura(view, id, ctx) {
  const p = await store.get(id);
  const admin = ctx.ruolo === 'admin';
  const passi = elencoPassi(p.passi);
  const documenti = elencoRighe(p.documenti);

  const pagina = el(`<div class="prc-documento">
    <div class="page-head">
      <div><p class="prc-categoria">${esc(p.categoria)}</p><h1>${esc(p.titolo)}</h1>
        <p class="aggiornato">Ultima modifica: <b>${esc(fmtDateTime(p.updated_at || p.created_at))}</b></p></div>
      <div class="actions prc-no-stampa">
        <a class="btn" href="#/procedure/elenco">← Elenco</a>
        <button class="btn" data-stampa>🖨️ Stampa</button>
        <a class="btn primary" href="#/procedure/modifica/${esc(p.id)}" data-scrive>✏️ Modifica</a>
      </div>
    </div>

    ${p.scopo ? `<div class="card prc-blocco"><div class="card-b"><h2>A cosa serve</h2>${paragrafi(p.scopo)}</div></div>` : ''}

    <div class="card prc-blocco"><div class="card-b">
      <h2>Passi</h2>
      ${passi.length
        ? `<ol class="prc-passi">${passi.map(s => `<li>${conLink(s)}</li>`).join('')}</ol>`
        : '<p class="muted">Nessun passo scritto, per ora.</p>'}
    </div></div>

    ${p.responsabile || documenti.length ? `<div class="prc-due">
      ${p.responsabile ? `<div class="card prc-blocco"><div class="card-b"><h2>Chi se ne occupa</h2><p>${conLink(p.responsabile).replace(/\n/g, '<br>')}</p></div></div>` : ''}
      ${documenti.length ? `<div class="card prc-blocco"><div class="card-b"><h2>Documenti e riferimenti</h2>
        <ul class="prc-documenti">${documenti.map(d => `<li>${conLink(d)}</li>`).join('')}</ul></div></div>` : ''}
    </div>` : ''}

    ${p.note ? `<div class="card prc-blocco"><div class="card-b"><h2>Note</h2>${paragrafi(p.note)}</div></div>` : ''}

    ${admin ? `<div class="str-elimina prc-no-stampa"><button class="btn danger ghost" data-elimina>🗑️ Elimina questa procedura</button>
      <span class="muted small">Creata il ${esc(fmtDateTime(p.created_at))}</span></div>` : ''}
  </div>`);
  view.appendChild(pagina);

  pagina.querySelector('[data-stampa]').addEventListener('click', () => window.print());
  pagina.querySelector('[data-elimina]')?.addEventListener('click', async () => {
    if (!await confirmDialog(`Eliminare la procedura «${p.titolo}»?`, { danger: true, okLabel: 'Elimina' })) return;
    try { await store.remove(p.id); }
    catch (e) { toast(e.message, 'err'); return; }
    toast('Procedura eliminata', 'ok');
    ctx.go('#/procedure/elenco');
  });
}
