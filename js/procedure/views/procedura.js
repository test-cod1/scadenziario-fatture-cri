// ============================================================
//  UNA PROCEDURA — la to do list dei suoi passaggi.
//  Ogni passo si spunta man mano che lo si fa: la spunta resta salvata
//  (la vedono anche i colleghi), con chi l'ha data e quando. In cima la
//  barra dice a che punto si è; «Ricomincia» toglie tutte le spunte per
//  rifarla da capo. Sotto: chi se ne occupa, documenti e note.
//  Si stampa così com'è (vedi .prc-documento in styles.css).
// ============================================================
import { procedure as store, cartelle as storeC, avanzamento, elencoRighe, percorso } from '../data/store.js';
import { el, esc, toast, confirmDialog, fmtDateTime } from '../../lib/ui.js';

// Gli indirizzi web dentro un testo diventano link; tutto il resto resta
// testo, protetto. Gli indirizzi si cercano sul testo GREZZO e ogni pezzo
// si protegge a parte: cercandoli dopo esc(), un indirizzo seguito da un
// apostrofo si portava dietro l'entità («https://x.it/a&#39»).
export function conLink(testo) {
  const s = String(testo ?? '');
  const re = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;
  let out = '', da = 0;
  for (const m of s.matchAll(re)) {
    const u = esc(m[0]);
    out += esc(s.slice(da, m.index)) + `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`;
    da = m.index + m[0].length;
  }
  return out + esc(s.slice(da));
}
const paragrafi = (t) => String(t || '').split(/\n{2,}/).map(p => `<p>${conLink(p).replace(/\n/g, '<br>')}</p>`).join('');

export async function renderProcedura(view, id, ctx) {
  let [p, tutte] = await Promise.all([store.get(id), storeC.list()]);
  // Una procedura eliminata da un collega (o un indirizzo sbagliato): lo si
  // dice e si rimanda all'elenco, come per una card che non c'è più.
  if (!p) {
    view.appendChild(el(`<div class="empty-state"><div class="big">🔎</div><p><b>Procedura non trovata</b></p>
      <p>Forse è stata eliminata. <a href="#/procedure/elenco">Torna alle procedure</a>.</p></div>`));
    return;
  }
  const admin = ctx.ruolo === 'admin';
  const scrive = !ctx.solaLettura;
  const briciole = percorso(tutte, p.cartella_id);
  const indietro = p.cartella_id ? `#/procedure/cartella/${p.cartella_id}` : '#/procedure/elenco';
  const documenti = elencoRighe(p.documenti);
  const chi = ctx.user?.nome || ctx.user?.email || null;

  const pagina = el(`<div class="prc-documento">
    <div class="page-head">
      <div>
        <nav class="prc-briciole" aria-label="Percorso"><a href="#/procedure/elenco">Procedure</a>${briciole
          .map(c => ` › <a href="#/procedure/cartella/${esc(c.id)}">${esc(c.nome)}</a>`).join('')}</nav>
        <h1>${esc(p.titolo)}</h1>
        <p class="aggiornato">Testo modificato il <b>${esc(fmtDateTime(p.updated_at || p.created_at))}</b></p>
      </div>
      <div class="actions prc-no-stampa">
        <a class="btn" href="${indietro}">← Indietro</a>
        <button class="btn" data-stampa>🖨️ Stampa</button>
        <a class="btn primary" href="#/procedure/modifica/${esc(p.id)}" data-scrive>✏️ Modifica</a>
      </div>
    </div>

    ${p.scopo ? `<div class="card prc-blocco"><div class="card-b"><h2>A cosa serve</h2>${paragrafi(p.scopo)}</div></div>` : ''}

    <div class="card prc-blocco"><div class="card-b">
      <div class="prc-todo-testa">
        <h2>Passaggi da fare</h2>
        <span class="muted small" data-conta></span>
        <button class="btn ghost sm prc-no-stampa" data-azzera data-scrive hidden>↺ Ricomincia</button>
      </div>
      <div class="prc-barra grande" role="progressbar" aria-valuemin="0" aria-label="Passaggi fatti"><span></span></div>
      <div class="prc-completa" hidden>✅ Tutti i passaggi sono stati fatti.</div>
      <ul class="prc-todo"></ul>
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

  const $ = (s) => pagina.querySelector(s);
  const lista = $('.prc-todo');

  function disegna() {
    const a = avanzamento(p);
    lista.replaceChildren();
    if (!a.totale) {
      lista.appendChild(el(`<li class="muted">Nessun passaggio scritto, per ora.${scrive ? ` <a href="#/procedure/modifica/${esc(p.id)}">Aggiungili</a>.` : ''}</li>`));
    }
    a.voci.forEach((v, i) => {
      const li = el(`<li class="prc-passo ${v.fatto ? 'fatto' : ''}">
        <button type="button" class="dir-spunta" role="checkbox" aria-checked="${v.fatto ? 'true' : 'false'}"
          ${scrive ? `title="${v.fatto ? 'Togli la spunta' : 'Segna come fatto'}"` : `disabled title="${v.fatto ? 'Fatto' : 'Da fare'}"`}>${v.fatto ? '✔' : ''}</button>
        <div class="prc-passo-corpo">
          <div class="prc-passo-testo"><span class="prc-n">${i + 1}.</span> ${conLink(v.passo)}</div>
          ${v.fatto ? `<div class="prc-passo-chi">fatto${v.fatto.da ? ' da ' + esc(v.fatto.da) : ''} il ${esc(fmtDateTime(v.fatto.il))}</div>` : ''}
        </div>
      </li>`);
      const spunta = li.querySelector('.dir-spunta');
      spunta.addEventListener('click', async () => {
        if (spunta.disabled) return;
        spunta.disabled = true;      // un doppio clic non deve spuntare e togliere
        try { p = await store.segna(p.id, i, v.passo, !v.fatto, chi); }
        catch (e) {
          spunta.disabled = false;
          toast('Non è riuscito: ' + e.message, 'err');
          // Le spunte (o il testo) possono essere cambiati nel frattempo:
          // si rilegge, così la lista mostra com'è davvero.
          try { const ora = await store.get(p.id); if (ora) { p = ora; disegna(); } } catch { /* resta com'era */ }
          return;
        }
        const dopo = avanzamento(p);
        disegna();
        if (!v.fatto && dopo.completa) toast('Procedura completata: tutti i passaggi sono fatti', 'ok');
      });
      lista.appendChild(li);
    });
    $('[data-conta]').textContent = a.totale ? `${a.fatti} di ${a.totale} fatti` : '';
    const barra = $('.prc-barra');
    barra.hidden = !a.totale;
    barra.setAttribute('aria-valuemax', String(a.totale));
    barra.setAttribute('aria-valuenow', String(a.fatti));
    barra.firstElementChild.style.width = a.totale ? `${Math.round(a.fatti / a.totale * 100)}%` : '0';
    $('.prc-completa').hidden = !a.completa;
    $('[data-azzera]').hidden = !scrive || !a.fatti;
  }

  $('[data-azzera]').addEventListener('click', async () => {
    if (!await confirmDialog('Togliere tutte le spunte e ricominciare la procedura da capo?', { okLabel: 'Ricomincia' })) return;
    try { p = await store.azzera(p.id); }
    catch (e) { toast('Non è riuscito: ' + e.message, 'err'); return; }
    disegna();
    toast('Spunte tolte: si ricomincia da capo', 'ok');
  });
  $('[data-stampa]').addEventListener('click', () => window.print());
  $('[data-elimina]')?.addEventListener('click', async () => {
    if (!await confirmDialog(`Eliminare la procedura «${p.titolo}»?`, { danger: true, okLabel: 'Elimina' })) return;
    try { await store.remove(p.id); }
    catch (e) { toast(e.message, 'err'); return; }
    toast('Procedura eliminata', 'ok');
    ctx.go(indietro);
  });

  disegna();
}
