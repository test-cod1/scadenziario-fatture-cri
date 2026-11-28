// ============================================================
//  ELENCO DELLE PROCEDURE — la pagina principale della sezione.
//  Raggruppate per categoria, in ordine alfabetico. La ricerca guarda
//  dappertutto, passi compresi: chi cerca «DURC» deve trovare la procedura
//  che lo nomina al quinto passo, anche se il titolo parla d'altro.
// ============================================================
import { procedure as store, elencoPassi } from '../data/store.js';
import { el, clear, esc, toast, confirmDialog, rendiCliccabile } from '../../lib/ui.js';

// Il giorno dell'ultima modifica nell'ora di qui, non in quella di Greenwich:
// una modifica delle 00:30 è di oggi, non di ieri.
const giorno = (ts) => {
  const d = new Date(ts);
  return isNaN(d) ? '—' : d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export async function renderElenco(view, ctx) {
  let elenco = await store.list();
  const admin = ctx.ruolo === 'admin';

  view.appendChild(el(`<div class="page-head">
    <div><h1>Procedure</h1><p>Come si fa, passo per passo: chi se ne occupa e quali documenti servono</p></div>
    <div class="actions"><a class="btn primary" href="#/procedure/nuova" data-scrive>➕ Nuova procedura</a></div>
  </div>`));

  const toolbar = el(`<div class="toolbar">
    <div class="search"><span class="search-icon" aria-hidden="true">🔍</span>
      <input type="text" id="q" placeholder="Cerca in titolo, passi, documenti, responsabile…"></div>
    <select id="f-categoria" aria-label="Filtra per categoria"></select>
    <button class="btn ghost sm" data-azzera hidden>Azzera filtri</button>
  </div>`);
  view.appendChild(toolbar);

  const lista = el('<div class="prc-gruppi"></div>');
  view.appendChild(lista);
  const vuoto = el(`<div class="empty-state" hidden><div class="big">📘</div>
    <p><b>Nessuna procedura</b></p>
    <p>Scrivi qui come si fa una cosa: un acquisto, un rimborso, l’iscrizione di un volontario, la denuncia di un sinistro.<br>
    Una volta scritta, la trova chiunque abbia accesso alla sezione — anche quando chi la conosceva è in ferie.</p>
    ${ctx.solaLettura ? '' : '<p><a class="btn primary" href="#/procedure/nuova">➕ Scrivi la prima procedura</a></p>'}</div>`);
  view.appendChild(vuoto);

  const $ = (s) => toolbar.querySelector(s);

  function aggiornaCategorie() {
    const scelta = $('#f-categoria').value;
    const categorie = [...new Set(elenco.map(p => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
    $('#f-categoria').innerHTML = `<option value="">Ogni categoria</option>` +
      categorie.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (categorie.includes(scelta)) $('#f-categoria').value = scelta;
  }

  function filtrate() {
    const q = $('#q').value.toLowerCase().trim();
    const cat = $('#f-categoria').value;
    return elenco.filter(p => {
      if (cat && p.categoria !== cat) return false;
      if (!q) return true;
      return [p.titolo, p.categoria, p.scopo, p.passi, p.responsabile, p.documenti, p.note]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }

  function disegna() {
    const righe = filtrate();
    clear(lista);
    vuoto.hidden = elenco.length > 0;
    toolbar.hidden = elenco.length === 0;
    $('[data-azzera]').hidden = !($('#q').value || $('#f-categoria').value);
    if (!righe.length && elenco.length) {
      lista.appendChild(el('<div class="empty-state"><div class="big">🔎</div><p>Nessuna procedura con questi filtri.</p></div>'));
      return;
    }
    const perCategoria = new Map();
    for (const p of righe) {
      if (!perCategoria.has(p.categoria)) perCategoria.set(p.categoria, []);
      perCategoria.get(p.categoria).push(p);
    }
    const categorie = [...perCategoria.keys()].sort((a, b) => a.localeCompare(b, 'it'));
    for (const c of categorie) {
      const voci = perCategoria.get(c).sort((a, b) => a.titolo.localeCompare(b.titolo, 'it'));
      const gruppo = el(`<section class="prc-gruppo"><h2>${esc(c)} <span class="muted small">${voci.length}</span></h2><div class="dir-lista"></div></section>`);
      const contenitore = gruppo.querySelector('.dir-lista');
      for (const p of voci) contenitore.appendChild(riga(p));
      lista.appendChild(gruppo);
    }
  }

  function riga(p) {
    const n = elencoPassi(p.passi).length;
    const r = el(`<div class="dir-riga prc-riga">
      <div class="prc-ico" aria-hidden="true">📘</div>
      <div class="dir-corpo">
        <div class="dir-titolo">${esc(p.titolo)}</div>
        ${p.scopo ? `<div class="dir-dettagli">${esc(p.scopo.split('\n')[0])}</div>` : ''}
        <div class="dir-chip">
          ${n ? `<span class="chip">${n} ${n === 1 ? 'passo' : 'passi'}</span>` : ''}
          ${p.responsabile ? `<span class="chip">a cura di ${esc(p.responsabile)}</span>` : ''}
          <span class="chip" title="Ultima modifica">agg. ${esc(giorno(p.updated_at || p.created_at))}</span>
        </div>
      </div>
      <div class="dir-azioni">
        ${ctx.solaLettura ? '' : '<button class="btn ghost sm" data-mod title="Modifica">✏️</button>'}
        ${admin ? '<button class="btn ghost sm" data-del title="Elimina">🗑️</button>' : ''}
      </div>
    </div>`);
    rendiCliccabile(r.querySelector('.dir-corpo'), () => ctx.go(`#/procedure/procedura/${p.id}`));
    r.querySelector('[data-mod]')?.addEventListener('click', () => ctx.go(`#/procedure/modifica/${p.id}`));
    r.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!await confirmDialog(`Eliminare la procedura «${p.titolo}»?`, { danger: true, okLabel: 'Elimina' })) return;
      try { await store.remove(p.id); }
      catch (e) { toast(e.message, 'err'); return; }
      elenco = elenco.filter(x => x.id !== p.id);
      toast('Procedura eliminata', 'ok');
      aggiornaCategorie(); disegna();
    });
    return r;
  }

  $('#q').addEventListener('input', disegna);
  $('#f-categoria').addEventListener('change', disegna);
  $('[data-azzera]').addEventListener('click', () => { $('#q').value = ''; $('#f-categoria').value = ''; disegna(); });

  aggiornaCategorie();
  disegna();
}
