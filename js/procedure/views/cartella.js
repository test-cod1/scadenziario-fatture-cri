// ============================================================
//  LE CARD DELLA SEZIONE PROCEDURE — la pagina principale e quella di
//  ogni card.
//  Come la home del portale: una griglia di card colorate. Una card può
//  contenere altre card (le sottocard, es. Mezzi → Messa in pista) e le
//  procedure, che sono to do list: accanto a ognuna, a che punto è.
//
//  Nella pagina principale (id nullo) c'è anche la ricerca, che guarda in
//  tutte le procedure di tutte le card, passi compresi.
// ============================================================
import { procedure as storeP, cartelle as storeC, COLORI_CARD, avanzamento, figlie, percorso, discendenti } from '../data/store.js';
import { el, clear, esc, toast, confirmDialog, rendiCliccabile, openModal } from '../../lib/ui.js';

// Una cartella con le linguette: il disegno di «qui dentro ci sono altre cose».
const ICONA = `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M3 10a3 3 0 0 1 3-3h7l3 4h14a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z"/><path d="m11 20 3 3 6-6"/></svg>`;

export async function renderCartella(view, id, ctx) {
  const [tutte, procedure] = await Promise.all([storeC.list(), storeP.list()]);
  const card = id ? tutte.find(c => c.id === id) : null;
  if (id && !card) {
    view.appendChild(el(`<div class="empty-state"><div class="big">🗂️</div><p><b>Card non trovata</b></p>
      <p>Forse è stata eliminata. <a href="#/procedure/elenco">Torna alle procedure</a>.</p></div>`));
    return;
  }
  const scrive = !ctx.solaLettura;
  const admin = ctx.ruolo === 'admin';
  const briciole = id ? percorso(tutte, id) : [];

  view.appendChild(el(`<div class="page-head">
    <div>
      ${id ? `<nav class="prc-briciole" aria-label="Percorso"><a href="#/procedure/elenco">Procedure</a>${briciole.slice(0, -1)
        .map(c => ` › <a href="#/procedure/cartella/${esc(c.id)}">${esc(c.nome)}</a>`).join('')}</nav>` : ''}
      <h1>${id ? esc(card.nome) : 'Procedure'}</h1>
      <p>${id ? 'Le sottocard e le procedure di questa card' : 'Come si fa, passo per passo: apri una card e spunta i passaggi man mano che li fai'}</p>
    </div>
    <div class="actions">
      ${id ? `<a class="btn" href="${card.genitore_id ? `#/procedure/cartella/${esc(card.genitore_id)}` : '#/procedure/elenco'}">← Indietro</a>` : ''}
      <button class="btn" data-nuova-card data-scrive>🗂️ ${id ? 'Nuova sottocard' : 'Nuova card'}</button>
      ${id ? `<a class="btn primary" href="#/procedure/nuova/${esc(id)}" data-scrive>➕ Nuova procedura</a>` : ''}
    </div>
  </div>`));

  // La ricerca solo nella pagina principale: dentro una card bastano gli occhi.
  let cerca = null;
  if (!id && procedure.length) {
    cerca = el(`<div class="toolbar"><div class="search"><span class="search-icon" aria-hidden="true">🔍</span>
      <input type="text" id="q" placeholder="Cerca in tutte le procedure: titolo, passi, documenti…"></div></div>`);
    view.appendChild(cerca);
  }

  const griglia = el('<div class="home-grid prc-griglia"></div>');
  const listaP = el('<div class="prc-lista"></div>');
  const risultati = el('<div class="prc-lista" hidden></div>');
  view.append(griglia, listaP, risultati);

  function contaDentro(c) {
    const sotto = figlie(tutte, c.id).length;
    const tutteDentro = discendenti(tutte, c.id);
    const n = procedure.filter(p => tutteDentro.has(p.cartella_id)).length;
    return [sotto ? `${sotto} sottocard` : '', `${n} ${n === 1 ? 'procedura' : 'procedure'}`].filter(Boolean).join(' · ');
  }

  function cardHtml(c) {
    return el(`<a class="home-card cc-card prc-card" href="#/procedure/cartella/${esc(c.id)}"
        style="--c:${esc(c.colore)};--o:${esc(c.colore)}38" title="${esc(c.nome)}">
      <div class="hc-top"><span class="hc-ico">${ICONA}</span></div>
      <div class="hc-bot">
        <div class="hc-line"></div>
        <div class="hc-title">${esc(c.nome)}</div>
        <div class="cc-card-sotto">${esc(contaDentro(c))}</div>
      </div>
    </a>`);
  }

  // Come nei centri di costo: i pulsanti stanno sotto la card e non dentro,
  // perché la card è un link e un pulsante dentro un link la aprirebbe.
  function cella(c) {
    if (!scrive) return cardHtml(c);
    const cellaEl = el('<div class="home-cella"></div>');
    const azioni = el(`<div class="cc-card-azioni">
      <button type="button" class="hc-occhio" data-mod title="Rinomina o cambia colore">✏️ Modifica</button>
      ${admin ? `<button type="button" class="hc-occhio" data-del title="Elimina la card" aria-label="Elimina «${esc(c.nome)}»">🗑️</button>` : ''}
    </div>`);
    azioni.querySelector('[data-mod]').addEventListener('click', async () => {
      const agg = await apriCard(c, c.genitore_id, tutte);
      if (!agg) return;
      Object.assign(c, agg);
      disegna();
    });
    azioni.querySelector('[data-del]')?.addEventListener('click', async () => {
      const dentro = discendenti(tutte, c.id);
      if (dentro.size > 1 || procedure.some(p => p.cartella_id === c.id)) {
        toast('La card non è vuota: sposta o elimina prima le sottocard e le procedure che contiene.', 'err');
        return;
      }
      if (!await confirmDialog(`Eliminare la card «${c.nome}»?`, { danger: true, okLabel: 'Elimina' })) return;
      try { await storeC.remove(c.id); }
      catch (e) { toast(e.message, 'err'); return; }
      tutte.splice(tutte.indexOf(c), 1);
      toast('Card eliminata', 'ok');
      disegna();
    });
    cellaEl.append(cardHtml(c), azioni);
    return cellaEl;
  }

  function rigaProcedura(p, conPercorso = false) {
    const a = avanzamento(p);
    const dove = conPercorso ? percorso(tutte, p.cartella_id).map(c => c.nome).join(' › ') : '';
    const r = el(`<div class="dir-riga prc-riga ${a.completa ? 'fatta' : ''}">
      <div class="prc-ico" aria-hidden="true">${a.completa ? '✅' : '📋'}</div>
      <div class="dir-corpo">
        <div class="dir-titolo">${esc(p.titolo)}</div>
        ${dove || p.scopo ? `<div class="dir-dettagli">${esc(dove || p.scopo.split('\n')[0])}</div>` : ''}
        ${a.totale ? `<div class="prc-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${a.totale}" aria-valuenow="${a.fatti}"
            aria-label="Passi fatti"><span style="width:${Math.round(a.fatti / a.totale * 100)}%"></span></div>` : ''}
        <div class="dir-chip">
          <span class="chip ${a.completa ? 'ok' : ''}">${a.totale ? (a.completa ? 'completata' : `${a.fatti} di ${a.totale} passi fatti`) : 'nessun passo'}</span>
          ${p.responsabile ? `<span class="chip">a cura di ${esc(p.responsabile)}</span>` : ''}
        </div>
      </div>
      <div class="dir-azioni">
        ${scrive ? '<button class="btn ghost sm" data-mod title="Modifica">✏️</button>' : ''}
      </div>
    </div>`);
    rendiCliccabile(r.querySelector('.dir-corpo'), () => ctx.go(`#/procedure/procedura/${p.id}`));
    r.querySelector('[data-mod]')?.addEventListener('click', () => ctx.go(`#/procedure/modifica/${p.id}`));
    return r;
  }

  function disegna() {
    clear(griglia); clear(listaP);
    const sotto = figlie(tutte, id || null);
    for (const c of sotto) griglia.appendChild(cella(c));
    griglia.hidden = !sotto.length;

    // Le procedure di questa card; nella pagina principale, quelle che non
    // stanno in nessuna card (scritte prima che le card esistessero).
    const qui = procedure.filter(p => (p.cartella_id || null) === (id || null))
      .sort((a, b) => a.titolo.localeCompare(b.titolo, 'it'));
    if (qui.length) {
      listaP.appendChild(el(`<h2 class="prc-titoletto">${id ? 'Procedure' : 'Procedure senza card'}</h2>`));
      const l = el('<div class="dir-lista"></div>');
      for (const p of qui) l.appendChild(rigaProcedura(p));
      listaP.appendChild(l);
    }
    if (!sotto.length && !qui.length) {
      listaP.appendChild(el(`<div class="empty-state"><div class="big">🗂️</div>
        <p><b>${id ? 'Questa card è vuota' : 'Nessuna card'}</b></p>
        <p>${id
          ? (scrive ? 'Aggiungi una procedura — una to do list di passaggi da spuntare — oppure una sottocard per dividere ancora.' : 'Non ci sono ancora procedure qui.')
          : (scrive ? 'Crea una card per ogni area (es. Mezzi) e mettici dentro le procedure.' : 'Non ci sono ancora procedure.')}</p></div>`));
    }
  }

  // Ricerca: se c'è un testo, al posto di card e lista compaiono i risultati.
  cerca?.querySelector('#q').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    griglia.hidden = !!q || !figlie(tutte, null).length;
    listaP.hidden = !!q;
    risultati.hidden = !q;
    clear(risultati);
    if (!q) return;
    const trovate = procedure.filter(p => [p.titolo, p.scopo, p.passi, p.responsabile, p.documenti, p.note,
      ...percorso(tutte, p.cartella_id).map(c => c.nome)].filter(Boolean).join(' ').toLowerCase().includes(q))
      .sort((a, b) => a.titolo.localeCompare(b.titolo, 'it'));
    if (!trovate.length) { risultati.appendChild(el('<div class="empty-state"><div class="big">🔎</div><p>Nessuna procedura trovata.</p></div>')); return; }
    const l = el('<div class="dir-lista"></div>');
    for (const p of trovate) l.appendChild(rigaProcedura(p, true));
    risultati.appendChild(l);
  });

  view.querySelector('[data-nuova-card]').addEventListener('click', async () => {
    const nuova = await apriCard(null, id || null, tutte);
    if (!nuova) return;
    tutte.push(nuova);
    disegna();
  });

  disegna();
}

// Il modulo di una card, in una finestra: nome e colore. La posizione
// (dentro quale card sta) è quella della pagina da cui la si crea.
function apriCard(c, genitoreId, tutte) {
  return new Promise((risolvi) => {
    let colore = c?.colore || COLORI_CARD[figlie(tutte, genitoreId).length % COLORI_CARD.length];
    const body = el(`<div>
      <div class="field"><label for="card-nome">Nome *</label>
        <input type="text" id="card-nome" placeholder="es. Mezzi, Messa in pista…" autocomplete="off"></div>
      <div class="field"><label>Colore</label>
        <div class="prc-colori" role="radiogroup" aria-label="Colore della card">${COLORI_CARD.map(k =>
          `<button type="button" class="prc-colore" role="radio" data-c="${k}" style="background:${k}" aria-label="Colore ${k}"></button>`).join('')}</div></div>
    </div>`);
    const footer = el(`<div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="btn" data-annulla>Annulla</button><button class="btn primary" data-ok>💾 Salva</button></div>`);
    const nome = body.querySelector('#card-nome');
    nome.value = c?.nome || '';
    const segnaColore = () => body.querySelectorAll('.prc-colore').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === colore)));
    body.querySelectorAll('.prc-colore').forEach(b => b.addEventListener('click', () => { colore = b.dataset.c; segnaColore(); }));
    segnaColore();

    let esito = null;
    const m = openModal({ title: c ? 'Modifica card' : (genitoreId ? 'Nuova sottocard' : 'Nuova card'), body, footer, onClose: () => risolvi(esito) });
    footer.querySelector('[data-annulla]').addEventListener('click', () => m.close());
    let salvando = false;
    const salva = async () => {
      if (salvando) return;
      if (!nome.value.trim()) { toast('Dai un nome alla card', 'err'); nome.focus(); return; }
      salvando = true;
      try {
        const ordine = c ? c.ordine : Math.max(0, ...figlie(tutte, genitoreId).map(x => x.ordine || 0)) + 1;
        esito = await storeC.save({ ...(c || {}), nome: nome.value, colore, genitore_id: genitoreId, ordine });
        toast(c ? 'Card aggiornata' : 'Card creata', 'ok');
        m.close();
      } catch (e) { toast('Salvataggio non riuscito: ' + e.message, 'err'); }
      finally { salvando = false; }
    };
    footer.querySelector('[data-ok]').addEventListener('click', salva);
    nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); salva(); } });
    nome.focus();
  });
}
