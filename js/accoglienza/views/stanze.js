// ============================================================
//  LE STANZE — divise per villa, con i letti e se sono ferme.
//  Tutti vedono chi c'è oggi e chi arriva dopo; l'admin della sezione
//  cambia letti, «ferma» e note (una stanza che riapre, un letto in più).
// ============================================================
import { stanze as storeStanze, prenotazioni as storePren } from '../data/store.js';
import { perVilla, occupa, copre, quadro } from '../calc.js';
import { el, esc, toast, todayISO, fmtDate, plurale, confirmDialog } from '../../lib/ui.js';

export async function renderStanze(view, ctx) {
  const oggi = todayISO();
  const [stanze, pren] = await Promise.all([storeStanze.list(), storePren.list()]);
  const admin = ctx.ruolo === 'admin' && !ctx.solaLettura;

  const intestazione = el(`<div class="page-head">
    <div><h1>Stanze</h1><p data-riepilogo></p></div>
    <div class="actions"><a class="btn" href="#/accoglienza/tabellone">🗓️ Tabellone</a></div>
  </div>`);
  view.appendChild(intestazione);
  if (!admin) view.appendChild(el('<p class="muted small" style="margin:-8px 0 16px">Letti e stanze ferme li cambia l’admin della sezione.</p>'));

  function riepilogo() {
    const q = quadro(stanze, pren, oggi);
    intestazione.querySelector('[data-riepilogo]').textContent =
      `${plurale(q.aperte, 'stanza aperta', 'stanze aperte')} con ${plurale(q.letti, 'letto', 'letti')} · ${plurale(q.ferme, 'ferma', 'ferme')}`;
  }
  riepilogo();

  for (const { villa, stanze: elenco } of perVilla(stanze)) {
    const aperte = elenco.filter(s => !s.ferma);
    const card = el(`<div class="card" style="margin-bottom:16px"><div class="card-b">
      <h2 class="acc-villa-titolo">${esc(villa)} <span class="muted small">${plurale(aperte.length, 'stanza aperta', 'stanze aperte')} su ${elenco.length} · ${plurale(aperte.reduce((t, s) => t + (s.letti || 0), 0), 'letto', 'letti')}</span></h2>
      <div class="tbl-wrap"><table class="tbl acc-stanze">
        <thead><tr><th>Stanza</th><th>Letti</th><th>Stato</th><th>Oggi</th><th>Prossimo arrivo</th><th>Note</th>${admin ? '<th></th>' : ''}</tr></thead>
        <tbody></tbody></table></div></div></div>`);
    const tbody = card.querySelector('tbody');
    for (const s of elenco) tbody.appendChild(riga(s));
    view.appendChild(card);
  }

  function riga(s) {
    const proprie = pren.filter(p => occupa(p) && p.stanza_id === s.id);
    const ora = proprie.find(p => copre(p, oggi));
    const prossima = proprie.filter(p => p.arrivo > oggi).sort((a, b) => a.arrivo.localeCompare(b.arrivo))[0];
    const link = (p, testo) => `<a href="#/accoglienza/prenotazione/${esc(p.id)}">${esc(testo)}</a>`;
    const tr = el(`<tr class="${s.ferma ? 'acc-ferma' : ''}">
      <td><b>${esc(s.nome)}</b></td>
      <td>${admin ? `<input type="number" min="0" max="20" step="1" class="acc-num" data-letti value="${s.letti ?? ''}" aria-label="Letti della stanza ${esc(s.nome)}">` : (s.letti ?? '—')}</td>
      <td>${admin ? `<label class="acc-check"><input type="checkbox" data-ferma ${s.ferma ? 'checked' : ''}> ferma</label>`
        : s.ferma ? '<span class="chip danger">Ferma</span>' : '<span class="chip ok">Disponibile</span>'}</td>
      <td>${ora ? link(ora, `${ora.famiglia} (${ora.persone})`) : s.ferma ? '—' : '<span class="muted">libera</span>'}</td>
      <td>${prossima ? `${link(prossima, prossima.famiglia)} · ${esc(fmtDate(prossima.arrivo))}` : '—'}</td>
      <td>${admin ? `<input type="text" data-note value="${esc(s.note || '')}" placeholder="es. al piano terra, bagno in comune" aria-label="Note della stanza ${esc(s.nome)}">` : esc(s.note || '')}</td>
      ${admin ? '<td><button class="btn sm" data-salva disabled>Salva</button></td>' : ''}
    </tr>`);
    if (!admin) return tr;
    const btn = tr.querySelector('[data-salva]');
    tr.querySelectorAll('input').forEach(i => i.addEventListener(i.type === 'checkbox' ? 'change' : 'input', () => { btn.disabled = false; btn.classList.add('primary'); }));
    btn.addEventListener('click', async () => {
      const ferma = tr.querySelector('[data-ferma]').checked;
      if (ferma && !s.ferma && (ora || prossima)
        && !await confirmDialog(`La stanza ${s.nome} ha ${ora ? 'ospiti adesso' : 'un arrivo previsto'}. Fermarla comunque? Le prenotazioni restano: andranno spostate a mano.`, { okLabel: 'Ferma la stanza' })) return;
      btn.disabled = true;
      try {
        const nuova = await storeStanze.save({ ...s, letti: tr.querySelector('[data-letti]').value, ferma, note: tr.querySelector('[data-note]').value });
        Object.assign(s, nuova);
        tr.classList.toggle('acc-ferma', s.ferma);
        btn.classList.remove('primary');
        riepilogo();
        toast(`Stanza ${s.nome} salvata`, 'ok');
      } catch (e) { btn.disabled = false; toast('Salvataggio non riuscito: ' + e.message, 'err'); }
    });
    return tr;
  }
}
