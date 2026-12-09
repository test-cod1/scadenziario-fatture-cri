// ============================================================
//  IL TABELLONE — le stanze in righe, i giorni in colonne.
//  Quattro settimane alla volta, dal lunedì. Ogni prenotazione è una
//  barra che va dall'arrivo alla partenza; le stanze ferme sono a righe
//  grigie. Un clic su una casella libera apre la prenotazione nuova con
//  stanza e giorno già scritti; un clic su una barra apre quella esistente.
// ============================================================
import { stanze as storeStanze, prenotazioni as storePren } from '../data/store.js';
import { sommaGiorni, giorniFra, lunediDi, occupa, quadro, perVilla, fase } from '../calc.js';
import { el, esc, todayISO, rendiCliccabile, plurale, fmtDate } from '../../lib/ui.js';

const GIORNI = 28;
const NOMI_GIORNO = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];

export async function renderTabellone(view, ctx, param) {
  const oggi = todayISO();
  const valido = /^\d{4}-\d{2}-\d{2}$/.test(String(param || '')) && !Number.isNaN(Date.parse(param));
  const inizio = lunediDi(valido ? param : oggi);
  const fine = sommaGiorni(inizio, GIORNI);        // escluso
  const [stanze, pren] = await Promise.all([storeStanze.list(), storePren.list()]);

  const q = quadro(stanze, pren, oggi);
  const attesa = pren.filter(p => fase(p, oggi) === 'attesa').length;
  const giorni = Array.from({ length: GIORNI }, (_, i) => sommaGiorni(inizio, i));
  const titoloPeriodo = `${fmtDate(inizio)} – ${fmtDate(sommaGiorni(fine, -1))}`;

  view.appendChild(el(`<div class="page-head">
    <div><h1>Gestione Sturline</h1><p>Le stanze delle ville di Via Sturla e le famiglie ospitate</p></div>
    <div class="actions"><a class="btn" href="#/accoglienza/prenotazioni">📋 Prenotazioni</a>
      <a class="btn primary" href="#/accoglienza/nuova" data-scrive>➕ Nuova prenotazione</a></div>
  </div>`));

  view.appendChild(el(`<div class="grid stats acc-stats" style="margin:18px 0 20px">
    <div class="stat ok"><div class="k">Ospiti oggi</div><div class="v">${q.ospiti}</div>
      <div class="s">${plurale(q.famiglie, 'famiglia', 'famiglie')}</div></div>
    <div class="stat"><div class="k">Stanze libere oggi</div><div class="v">${q.libere}<span class="acc-su"> / ${q.aperte}</span></div>
      <div class="s">${plurale(q.ferme, 'stanza ferma', 'stanze ferme')}</div></div>
    <div class="stat"><div class="k">Arrivi e partenze</div><div class="v">${q.arrivi} · ${q.partenze}</div>
      <div class="s">oggi, in arrivo · in partenza</div></div>
    <a class="stat ${attesa ? 'warn' : ''} acc-stat-link" href="#/accoglienza/prenotazioni/attesa"><div class="k">Lista d’attesa</div><div class="v">${attesa}</div>
      <div class="s">${attesa ? 'famiglie senza stanza' : 'nessuna famiglia in attesa'}</div></a>
  </div>`));

  const nav = el(`<div class="toolbar acc-nav">
    <a class="btn sm" href="#/accoglienza/tabellone/${sommaGiorni(inizio, -GIORNI)}" title="Quattro settimane prima">‹</a>
    <a class="btn sm" href="#/accoglienza/tabellone">Oggi</a>
    <a class="btn sm" href="#/accoglienza/tabellone/${fine}" title="Quattro settimane dopo">›</a>
    <b class="acc-periodo">${esc(titoloPeriodo)}</b>
    <label class="acc-vai">Vai al <input type="date" id="acc-vai" value="${esc(valido ? param : oggi)}"></label>
    <span class="acc-legenda">
      <span class="acc-barra in_corso">ospiti ora</span>
      <span class="acc-barra futura">in arrivo</span>
      <span class="acc-barra da_confermare">da confermare</span>
      <span class="acc-barra conclusa">conclusa</span>
    </span>
  </div>`);
  view.appendChild(nav);
  nav.querySelector('#acc-vai').addEventListener('change', e => {
    if (e.target.value) ctx.go(`#/accoglienza/tabellone/${e.target.value}`);
  });

  if (!stanze.length) {
    view.appendChild(el(`<div class="empty-state"><div class="big">🛏️</div><p><b>Nessuna stanza</b></p>
      <p>Le stanze si caricano con la patch del database della sezione.</p></div>`));
    return;
  }

  const contenitore = el(`<div class="acc-tab-scroll"><div class="acc-tab" style="--giorni:${GIORNI}"></div></div>`);
  const tab = contenitore.firstElementChild;
  view.appendChild(contenitore);

  // Intestazione dei giorni.
  const testa = el('<div class="acc-riga acc-testa"><div class="acc-nome">Stanza</div></div>');
  giorni.forEach((g, i) => {
    const d = new Date(g + 'T00:00:00Z');
    const dow = d.getUTCDay();
    const primo = i === 0 || g.endsWith('-01');
    testa.appendChild(el(`<div class="acc-g ${dow === 0 || dow === 6 ? 'fest' : ''} ${g === oggi ? 'oggi' : ''}" style="grid-column:${i + 2}">
      <span>${NOMI_GIORNO[dow]}</span><b>${d.getUTCDate()}</b>${primo ? `<i>${d.toLocaleDateString('it-IT', { month: 'short', timeZone: 'UTC' })}</i>` : ''}</div>`));
  });
  tab.appendChild(testa);

  for (const { villa, stanze: elenco } of perVilla(stanze)) {
    tab.appendChild(el(`<div class="acc-villa">${esc(villa)}</div>`));
    for (const s of elenco) tab.appendChild(rigaStanza(s));
  }

  function rigaStanza(s) {
    const r = el(`<div class="acc-riga ${s.ferma ? 'ferma' : ''}">
      <div class="acc-nome"><b>${esc(s.nome)}</b><span>${s.ferma ? 'ferma' : s.letti != null ? plurale(s.letti, 'letto', 'letti') : '—'}</span></div>
    </div>`);
    giorni.forEach((g, i) => {
      const dow = new Date(g + 'T00:00:00Z').getUTCDay();
      const c = el(`<div class="acc-c ${dow === 0 || dow === 6 ? 'fest' : ''} ${g === oggi ? 'oggi' : ''}" style="grid-column:${i + 2}"></div>`);
      if (!s.ferma && !ctx.solaLettura) {
        c.classList.add('libera');
        c.title = `Prenota ${s.nome} dal ${fmtDate(g)}`;
        c.addEventListener('click', () => ctx.go(`#/accoglienza/nuova/${s.id}_${g}`));
      }
      r.appendChild(c);
    });
    // Le barre: solo le prenotazioni che toccano la finestra.
    for (const p of pren) {
      if (!occupa(p) || p.stanza_id !== s.id) continue;
      if (p.arrivo >= fine || (p.partenza && p.partenza <= inizio)) continue;
      const da = p.arrivo < inizio ? inizio : p.arrivo;
      const a = !p.partenza || p.partenza > fine ? fine : p.partenza;
      const col1 = giorniFra(inizio, da) + 2;
      const col2 = Math.max(col1 + 1, giorniFra(inizio, a) + 2);
      const f = fase(p, oggi);
      const classe = p.stato === 'da_confermare' && f !== 'conclusa' ? 'da_confermare' : f;
      const tagliataPrima = p.arrivo < inizio, tagliataDopo = !p.partenza || p.partenza > fine;
      const b = el(`<div class="acc-barra ${classe} ${tagliataPrima ? 'prima' : ''} ${tagliataDopo ? 'dopo' : ''} ${!p.partenza ? 'aperta' : ''}"
        style="grid-column:${col1} / ${col2}"
        title="${esc(`${p.famiglia} · ${plurale(p.persone, 'persona', 'persone')} · dal ${fmtDate(p.arrivo)}${p.partenza ? ' al ' + fmtDate(p.partenza) : ', partenza da definire'}`)}">
        <b>${esc(p.famiglia)}</b><span>${p.persone}</span></div>`);
      rendiCliccabile(b, (e) => { e.stopPropagation(); ctx.go(`#/accoglienza/prenotazione/${p.id}`); });
      r.appendChild(b);
    }
    return r;
  }

  // Porta in vista la colonna di oggi, se c'è (sul telefono le quattro
  // settimane non ci stanno in larghezza).
  const colOggi = giorniFra(inizio, oggi);
  if (colOggi > 3 && colOggi < GIORNI) {
    requestAnimationFrame(() => {
      const cella = tab.querySelector('.acc-testa .acc-g.oggi');
      if (cella) contenitore.scrollLeft = Math.max(0, cella.offsetLeft - 160);
    });
  }
}
