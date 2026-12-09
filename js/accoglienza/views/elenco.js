// ============================================================
//  ELENCO DELLE PRENOTAZIONI.
//  In cima chi è in casa adesso, poi chi arriva, la lista d'attesa e, in
//  fondo, le concluse e le annullate. La prima tendina decide cosa vedere:
//  si apre sulle prenotazioni «attuali» (in casa, in arrivo, in attesa).
// ============================================================
import { stanze as storeStanze, prenotazioni as storePren } from '../data/store.js';
import { fase, FASI, ordina, notti } from '../calc.js';
import { el, clear, esc, todayISO, rendiCliccabile, fmtDate, plurale } from '../../lib/ui.js';

const VISTE = [
  { id: 'attuali', label: 'Attuali e future', fasi: ['in_corso', 'futura', 'attesa'] },
  { id: 'in_corso', label: 'Ospiti ora', fasi: ['in_corso'] },
  { id: 'futura', label: 'In arrivo', fasi: ['futura'] },
  { id: 'attesa', label: 'Lista d’attesa', fasi: ['attesa'] },
  { id: 'conclusa', label: 'Concluse', fasi: ['conclusa'] },
  { id: 'annullata', label: 'Annullate', fasi: ['annullata'] },
  { id: 'tutte', label: 'Tutte', fasi: null },
];

export async function renderElenco(view, ctx, filtroIniziale) {
  const oggi = todayISO();
  const [stanze, elenco] = await Promise.all([storeStanze.list(), storePren.list()]);
  const nomeStanza = new Map(stanze.map(s => [s.id, s]));

  view.appendChild(el(`<div class="page-head">
    <div><h1>Prenotazioni</h1><p>Le famiglie ospitate, in arrivo e in lista d’attesa</p></div>
    <div class="actions"><a class="btn" href="#/accoglienza/tabellone">🗓️ Tabellone</a>
      <a class="btn primary" href="#/accoglienza/nuova" data-scrive>➕ Nuova prenotazione</a></div>
  </div>`));

  const toolbar = el(`<div class="toolbar">
    <div class="search"><span class="search-icon" aria-hidden="true">🔍</span>
      <input type="text" id="q" placeholder="Cerca famiglia, paziente, reparto, telefono, note…"></div>
    <select id="f-vista" aria-label="Cosa mostrare">${VISTE.map(v => `<option value="${v.id}">${esc(v.label)}</option>`).join('')}</select>
    <button class="btn ghost sm" data-azzera hidden>Azzera filtri</button>
  </div>`);
  view.appendChild(toolbar);
  const $ = (s) => toolbar.querySelector(s);
  if (VISTE.some(v => v.id === filtroIniziale)) $('#f-vista').value = filtroIniziale;

  const lista = el('<div class="dir-lista"></div>');
  view.appendChild(lista);

  function filtrate() {
    const q = $('#q').value.toLowerCase().trim();
    const vista = VISTE.find(v => v.id === $('#f-vista').value);
    return elenco.filter(p => {
      if (vista.fasi && !vista.fasi.includes(fase(p, oggi))) return false;
      if (!q) return true;
      return [p.famiglia, p.paziente, p.reparto, p.telefono, p.note, nomeStanza.get(p.stanza_id)?.nome]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }

  function disegna() {
    clear(lista);
    $('[data-azzera]').hidden = !($('#q').value || $('#f-vista').value !== 'attuali');
    if (!elenco.length) {
      lista.appendChild(el(`<div class="empty-state"><div class="big">🛏️</div><p><b>Nessuna prenotazione</b></p>
        <p>Dal tabellone, un clic su una casella libera prenota quella stanza da quel giorno.</p></div>`));
      return;
    }
    const righe = ordina(filtrate(), oggi);
    if (!righe.length) {
      lista.appendChild(el('<div class="empty-state"><div class="big">🔎</div><p>Nessuna prenotazione con questi filtri.</p></div>'));
      return;
    }
    for (const p of righe) lista.appendChild(riga(p));
  }

  function riga(p) {
    const f = fase(p, oggi);
    const st = nomeStanza.get(p.stanza_id);
    const periodo = `dal ${fmtDate(p.arrivo)}` + (p.partenza ? ` al ${fmtDate(p.partenza)}` : ' · partenza da definire');
    const n = notti(p, oggi);
    const r = el(`<div class="dir-riga ${f === 'conclusa' || f === 'annullata' ? 'fatta' : ''}">
      <div class="acc-stanza-tondo ${st?.ferma && f !== 'conclusa' && f !== 'annullata' ? 'ferma' : ''}" title="${st ? esc(st.villa + ' · stanza ' + st.nome) : 'Senza stanza'}">${st ? esc(st.nome) : '⏳'}</div>
      <div class="dir-corpo">
        <div class="dir-titolo">${esc(p.famiglia)}</div>
        <div class="dir-dettagli">${[plurale(p.persone, 'persona', 'persone'), p.paziente ? 'paziente ' + p.paziente : '', p.reparto, p.telefono].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="dir-chip">
          <span class="chip ${FASI[f].classe}">${esc(FASI[f].label)}</span>
          <span class="chip">${esc(periodo)}</span>
          ${f !== 'attesa' && f !== 'annullata' && n ? `<span class="chip">${plurale(n, 'notte', 'notti')}</span>` : ''}
          ${p.stato === 'da_confermare' && f !== 'annullata' ? '<span class="chip warn">da confermare</span>' : ''}
          ${st?.ferma && (f === 'futura' || f === 'in_corso') ? '<span class="chip danger" title="La stanza è stata fermata dopo la prenotazione">⚠ stanza ferma</span>' : ''}
        </div>
      </div>
      <div class="dir-azioni"><button class="btn ghost sm" data-mod title="Apri">${ctx.solaLettura ? '👁' : '✏️'}</button></div>
    </div>`);
    const apri = () => ctx.go(`#/accoglienza/prenotazione/${p.id}`);
    r.querySelector('[data-mod]').addEventListener('click', apri);
    rendiCliccabile(r.querySelector('.dir-corpo'), apri);
    return r;
  }

  $('#q').addEventListener('input', disegna);
  $('#f-vista').addEventListener('change', disegna);
  $('[data-azzera]').addEventListener('click', () => { $('#q').value = ''; $('#f-vista').value = 'attuali'; disegna(); });
  disegna();
}
