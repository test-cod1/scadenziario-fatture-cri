// ============================================================
//  LA GIORNATA — la to-do list di un giorno.
//  Gli impegni dicono che cosa c'è da fare e quanto pesa; questa pagina
//  dice che cosa faccio IO in un giorno preciso. La sera si mettono in
//  fila le cose di domani — scritte al volo o prese dagli impegni — e il
//  giorno dopo si spuntano una alla volta.
//
//  Dopo le 17 (ORA_DOMANI in calc.js) la pagina si apre già su domani,
//  perché è quando la si usa per preparare il giorno dopo. Il giorno si
//  sfoglia senza cambiare rotta, come il mese del calendario; l'indirizzo
//  con la data (#/direttore/giornata/2026-12-17) resta valido in entrata,
//  per arrivarci dal giorno scelto sul calendario.
//
//  Il piano è personale: ognuno vede solo il suo (le RLS di
//  piano_direttore). Spuntare un'attività presa da un impegno non chiude
//  l'impegno — «lavorare al bilancio» oggi non vuol dire averlo finito —
//  ma lo si propone, con un clic, nel messaggio che conferma la spunta.
// ============================================================
import { piano as store, GIORNI_ARRETRATI } from '../data/piano.js';
import {
  oggiISO, nomeGiorno, nomeRelativo, giornoDiPartenza, giornoValido, spostaGiorno,
  riepilogoGiornata, spostaVoce, prossimoOrdine, ordina, etichettaScadenza, livelloDi,
} from '../calc.js';
import { el, clear, esc, toast, confirmDialog, openModal, rendiCliccabile } from '../../lib/ui.js';

export async function renderGiornata(view, ctx, giornoChiesto) {
  const oggi = oggiISO();
  let giorno = giornoValido(giornoChiesto) ? giornoChiesto : giornoDiPartenza();
  let voci = [];
  let arretrate = [];
  // Gli impegni servono per i chip delle attività che vengono da lì e per
  // la scelta «dagli impegni»: si leggono una volta, quando servono.
  let impegniMappa = null;

  view.appendChild(el(`<div class="page-head">
    <div>
      <h1>Giornata</h1>
      <p>Le cose da fare giorno per giorno: preparale la sera prima, spuntale mentre lavori</p>
    </div>
    <div class="actions">
      <a class="btn" href="#/direttore/impegni">🗒️ Impegni</a>
    </div>
  </div>`));

  const barra = el(`<div class="dir-cal-barra dir-gio-barra">
    <div class="dir-cal-mese">
      <button class="btn ghost sm" data-prec title="Giorno prima" aria-label="Giorno prima">‹</button>
      <b data-nome>&nbsp;</b>
      <button class="btn ghost sm" data-succ title="Giorno dopo" aria-label="Giorno dopo">›</button>
    </div>
    <button class="btn sm" data-oggi>Oggi</button>
    <button class="btn sm" data-domani>Domani</button>
    <input type="date" id="f-giorno" aria-label="Scegli il giorno">
  </div>`);
  view.appendChild(barra);

  const avanz = el(`<div class="dir-gio-avanz" hidden>
    <div class="dir-gio-avanz-testo"></div>
    <div class="dir-gio-barretta"><span></span></div>
  </div>`);
  view.appendChild(avanz);

  const form = el(`<form class="dir-gio-nuova" data-scrive autocomplete="off">
    <input type="text" id="f-attivita" maxlength="500" placeholder="Aggiungi un’attività e premi Invio…" aria-label="Nuova attività">
    <button class="btn primary" type="submit">➕ Aggiungi</button>
    <button class="btn" type="button" data-dagli-impegni>🗒️ Dagli impegni</button>
  </form>`);
  view.appendChild(form);

  const lista = el('<div class="dir-lista dir-gio-lista"></div>');
  view.appendChild(lista);

  const vuoto = el(`<div class="empty-state dir-gio-vuoto" hidden><div class="big">✅</div>
    <p><b>Niente in programma</b></p>
    <p data-scrive>Scrivi qui sopra le cose da fare in questo giorno, oppure prendile dai tuoi impegni.<br>
    Le metti nell’ordine in cui vuoi farle, e le spunti man mano.</p></div>`);
  view.appendChild(vuoto);

  const indietro = el('<div class="dir-gio-indietro" hidden></div>');
  view.appendChild(indietro);

  // ---------- lettura ----------
  async function carica() {
    const [v, a] = await Promise.all([
      store.delGiorno(giorno),
      // Le cose rimaste indietro si propongono solo guardando oggi o un
      // giorno che viene: sfogliando il passato non c'è niente da riportare.
      giorno >= oggi ? store.arretrate(giorno, spostaGiorno(oggi, -GIORNI_ARRETRATI)) : Promise.resolve([]),
    ]);
    voci = v;
    arretrate = a;
    if (!impegniMappa && [...voci, ...arretrate].some(x => x.impegno_id)) await caricaImpegni();
  }

  async function caricaImpegni() {
    try {
      const { impegni } = await import('../data/store.js');
      impegniMappa = new Map((await impegni.list()).map(i => [i.id, i]));
    } catch { impegniMappa = new Map(); }
  }

  async function vaiA(nuovo) {
    if (!giornoValido(nuovo)) return;
    giorno = nuovo;
    try { await carica(); }
    catch (e) { toast('Non sono riuscito a leggere la giornata: ' + e.message, 'err'); }
    disegna();
  }

  // ---------- disegno ----------
  function disegnaBarra() {
    const rel = nomeRelativo(giorno, oggi);
    barra.querySelector('[data-nome]').innerHTML = rel
      ? `<span class="dir-gio-rel">${esc(rel)}</span> ${esc(nomeGiorno(giorno))}`
      : esc(nomeGiorno(giorno));
    barra.querySelector('#f-giorno').value = giorno;
    barra.querySelector('[data-oggi]').classList.toggle('primary', giorno === oggi);
    barra.querySelector('[data-domani]').classList.toggle('primary', giorno === spostaGiorno(oggi, 1));
  }

  function disegnaAvanzamento() {
    const r = riepilogoGiornata(voci);
    avanz.hidden = !r.totale;
    if (!r.totale) return;
    avanz.classList.toggle('completa', r.mancanti === 0);
    avanz.querySelector('.dir-gio-avanz-testo').innerHTML = r.mancanti === 0
      ? `<b>Tutto fatto</b> — ${r.totale === 1 ? 'l’unica attività' : `tutte e ${r.totale} le attività`} della giornata 🎉`
      : `<b>${r.fatte} di ${r.totale}</b> fatte · ne ${r.mancanti === 1 ? 'manca una' : `mancano ${r.mancanti}`}`;
    avanz.querySelector('.dir-gio-barretta span').style.width = `${r.percento}%`;
  }

  function disegnaLista() {
    clear(lista);
    vuoto.hidden = voci.length > 0;
    voci.forEach((v, i) => lista.appendChild(riga(v, i)));
  }

  function chipImpegno(v) {
    if (!v.impegno_id) return '';
    const imp = impegniMappa?.get(v.impegno_id);
    if (!imp) return '<span class="chip" title="L’impegno da cui veniva non c’è più">dagli impegni</span>';
    const sca = etichettaScadenza(imp.scadenza, oggi);
    return `<a class="chip dir-gio-link" href="#/direttore/impegno/${esc(imp.id)}" title="Apri l’impegno">🗒️ impegno${imp.fatto ? ' chiuso' : ''}</a>
      ${imp.fatto ? '' : `<span class="chip liv-${esc(imp.importanza)}">Importanza ${esc(livelloDi(imp.importanza).label.toLowerCase())}</span>
      ${imp.scadenza ? `<span class="chip sca-${esc(sca.stato)}">${esc(sca.testo)}</span>` : ''}`}`;
  }

  function riga(v, i) {
    const scrive = !ctx.solaLettura;
    const r = el(`<div class="dir-riga dir-gio-riga ${v.fatto ? 'fatta' : ''}">
      <button class="dir-spunta" type="button" role="checkbox" aria-checked="${v.fatto ? 'true' : 'false'}"
        ${scrive ? `title="${v.fatto ? 'Segna come da fare' : 'Segna come fatta'}"` : `disabled title="${v.fatto ? 'Fatta' : 'Da fare'}"`}>${v.fatto ? '✔' : ''}</button>
      <div class="dir-corpo">
        <div class="dir-titolo">${esc(v.testo)}</div>
        ${v.impegno_id ? `<div class="dir-chip">${chipImpegno(v)}</div>` : ''}
      </div>
      <div class="dir-azioni" data-scrive>
        <button class="btn ghost sm" data-su title="Sposta su" aria-label="Sposta su" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn ghost sm" data-giu title="Sposta giù" aria-label="Sposta giù" ${i === voci.length - 1 ? 'disabled' : ''}>↓</button>
        ${v.fatto ? '' : '<button class="btn ghost sm" data-rimanda title="Rimanda al giorno dopo">→ dopo</button>'}
        <button class="btn ghost sm" data-mod title="Modifica il testo" aria-label="Modifica">✏️</button>
        <button class="btn ghost sm" data-del title="Togli dalla giornata" aria-label="Togli">🗑️</button>
      </div>
    </div>`);

    if (!scrive) return r;

    r.querySelector('.dir-spunta').addEventListener('click', () => spunta(v));
    // Un clic sul testo spunta anche lui: la casella è piccola, e su un
    // telefono il dito cade quasi sempre sulla scritta.
    rendiCliccabile(r.querySelector('.dir-titolo'), () => spunta(v));
    r.querySelector('[data-su]').addEventListener('click', () => sposta(v, -1));
    r.querySelector('[data-giu]').addEventListener('click', () => sposta(v, +1));
    r.querySelector('[data-mod]').addEventListener('click', () => modificaTesto(r, v));
    r.querySelector('[data-rimanda]')?.addEventListener('click', () => rimanda(v));
    r.querySelector('[data-del]').addEventListener('click', async () => {
      if (!await confirmDialog(`Togliere «${v.testo}» dalla giornata?`, { danger: true, okLabel: 'Togli' })) return;
      try { await store.elimina(v.id); }
      catch (e) { toast('Non è riuscito: ' + e.message, 'err'); return; }
      voci = voci.filter(x => x.id !== v.id);
      toast('Tolta dalla giornata', 'ok');
      disegna();
    });
    return r;
  }

  // ---------- azioni ----------
  async function spunta(v) {
    const eraFatta = !!v.fatto;
    try { Object.assign(v, await store.modifica(v.id, { fatto: !eraFatta })); }
    catch (e) { toast('Non è riuscito: ' + e.message, 'err'); return; }
    disegna();
    if (eraFatta) { toast('Rimessa fra le cose da fare', 'ok'); return; }

    const imp = v.impegno_id && impegniMappa?.get(v.impegno_id);
    if (imp && !imp.fatto) {
      // L'attività fatta non chiude l'impegno da sola: lo si chiede.
      toast('Fatta. Hai finito anche l’impegno?', 'ok', {
        label: 'Chiudi l’impegno', secondi: 8,
        onAzione: async () => {
          try { Object.assign(imp, await store.segnaImpegno(imp.id, true)); }
          catch (e) { toast('Non è riuscito: ' + e.message, 'err'); return; }
          toast('Impegno segnato come fatto', 'ok');
          disegna();
        },
      });
      return;
    }
    const r = riepilogoGiornata(voci);
    toast(r.mancanti === 0 ? 'Giornata completata 🎉' : 'Fatta', 'ok');
  }

  async function sposta(v, verso) {
    const nuove = spostaVoce(voci, v.id, verso);
    if (nuove.every((x, i) => x === voci[i])) return;
    voci = nuove;
    disegna();
    try { await store.riordina(voci); }
    catch (e) { toast('Ordine non salvato: ' + e.message, 'err'); }
  }

  async function rimanda(v) {
    const dopo = spostaGiorno(giorno, 1);
    try { await store.modifica(v.id, { giorno: dopo, ordine: 1000 + (Number(v.ordine) || 0) }); }
    catch (e) { toast('Non è riuscito: ' + e.message, 'err'); return; }
    voci = voci.filter(x => x.id !== v.id);
    disegna();
    toast(`Rimandata a ${nomeRelativo(dopo, oggi) || nomeGiorno(dopo)}`, 'ok', {
      label: 'Annulla', secondi: 5,
      onAzione: async () => {
        try { Object.assign(v, await store.modifica(v.id, { giorno, ordine: v.ordine })); }
        catch (e) { toast('Annullamento non riuscito: ' + e.message, 'err'); return; }
        await vaiA(giorno);
      },
    });
  }

  function modificaTesto(r, v) {
    const titolo = r.querySelector('.dir-titolo');
    const input = el(`<input type="text" class="dir-gio-modifica" maxlength="500" aria-label="Testo dell’attività">`);
    input.value = v.testo;
    titolo.replaceWith(input);
    input.focus();
    input.select();
    let chiuso = false;
    const chiudi = async (salva) => {
      if (chiuso) return;
      chiuso = true;
      const nuovo = input.value.trim();
      if (salva && nuovo && nuovo !== v.testo) {
        try { Object.assign(v, await store.modifica(v.id, { testo: nuovo })); }
        catch (e) { toast('Non salvato: ' + e.message, 'err'); }
      }
      disegna();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); chiudi(true); }
      if (e.key === 'Escape') { e.preventDefault(); chiudi(false); }
    });
    input.addEventListener('blur', () => chiudi(true));
  }

  async function aggiungi(testo, impegno_id = null) {
    const v = await store.aggiungi({ giorno, testo, impegno_id, ordine: prossimoOrdine(voci) });
    voci.push(v);
    disegna();
    return v;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = form.querySelector('#f-attivita');
    const testo = input.value.trim();
    if (!testo) { input.focus(); return; }
    try { await aggiungi(testo); }
    catch (err) { toast('Non aggiunta: ' + err.message, 'err'); return; }
    input.value = '';
    input.focus();
  });

  form.querySelector('[data-dagli-impegni]').addEventListener('click', sceltaImpegni);

  // La finestra resta aperta: si scelgono di fila le tre o quattro cose
  // da fare domani, e ognuna, presa, si segna con la spunta.
  async function sceltaImpegni() {
    await caricaImpegni();
    const aperti = ordina([...impegniMappa.values()].filter(i => !i.fatto), oggi);
    const body = el(`<div class="dir-gio-scelta">
      <input type="text" placeholder="Cerca fra gli impegni aperti…" aria-label="Cerca">
      <div class="dir-gio-scelta-lista"></div>
    </div>`);
    const elenco = body.querySelector('.dir-gio-scelta-lista');
    const cerca = body.querySelector('input');
    const giaPresi = () => new Set(voci.map(v => v.impegno_id).filter(Boolean));

    function disegnaScelta() {
      clear(elenco);
      const q = cerca.value.toLowerCase().trim();
      const presi = giaPresi();
      const righe = aperti.filter(i => !q || [i.titolo, i.dettagli].filter(Boolean).join(' ').toLowerCase().includes(q));
      if (!aperti.length) { elenco.appendChild(el('<p class="dir-cal-invito">Non ci sono impegni aperti.</p>')); return; }
      if (!righe.length) { elenco.appendChild(el('<p class="dir-cal-invito">Nessun impegno con questa ricerca.</p>')); return; }
      for (const i of righe) {
        const preso = presi.has(i.id);
        const sca = etichettaScadenza(i.scadenza, oggi);
        const r = el(`<button type="button" class="dir-gio-scelta-voce${preso ? ' presa' : ''}" ${preso ? 'disabled' : ''}>
          <span class="segno">${preso ? '✔' : '＋'}</span>
          <span class="testo"><b>${esc(i.titolo)}</b>
            <span class="dir-chip">
              <span class="chip liv-${esc(i.importanza)}">Importanza ${esc(livelloDi(i.importanza).label.toLowerCase())}</span>
              <span class="chip sca-${esc(sca.stato)}">${esc(sca.testo)}</span>
            </span></span>
        </button>`);
        r.addEventListener('click', async () => {
          r.disabled = true;
          try { await aggiungi(i.titolo, i.id); }
          catch (e) { r.disabled = false; toast('Non aggiunta: ' + e.message, 'err'); return; }
          disegnaScelta();
        });
        elenco.appendChild(r);
      }
    }
    cerca.addEventListener('input', disegnaScelta);
    disegnaScelta();
    const foot = el('<div><button class="btn primary" type="button">Fatto</button></div>');
    const { close } = openModal({ title: `Dagli impegni a ${nomeRelativo(giorno, oggi) || nomeGiorno(giorno)}`, body, footer: foot, wide: true });
    foot.querySelector('button').addEventListener('click', close);
  }

  // ---------- rimaste indietro ----------
  function disegnaIndietro() {
    clear(indietro);
    indietro.hidden = !arretrate.length || !!ctx.solaLettura;
    if (indietro.hidden) return;
    const quando = nomeRelativo(giorno, oggi) || nomeGiorno(giorno);
    const testa = el(`<div class="dir-cal-giorno-testa">
      <h2>Rimaste indietro <span class="chip warn">${arretrate.length}</span></h2>
      <button class="btn sm" type="button" data-tutte>Porta tutte a ${esc(quando)}</button>
    </div>`);
    indietro.appendChild(testa);
    indietro.appendChild(el(`<p class="dir-cal-invito">Attività non spuntate negli ultimi ${GIORNI_ARRETRATI} giorni.</p>`));
    const l = el('<div class="dir-lista"></div>');
    for (const a of arretrate) {
      const r = el(`<div class="dir-riga dir-gio-riga dir-gio-arretrata">
        <span class="chip">${esc(nomeRelativo(a.giorno, oggi) || nomeGiorno(a.giorno))}</span>
        <div class="dir-corpo"><div class="dir-titolo">${esc(a.testo)}</div></div>
        <div class="dir-azioni">
          <button class="btn sm" data-porta>Porta qui</button>
          <button class="btn ghost sm" data-lascia title="Togli: non serve più" aria-label="Togli">🗑️</button>
        </div>
      </div>`);
      r.querySelector('[data-porta]').addEventListener('click', () => porta([a]));
      r.querySelector('[data-lascia]').addEventListener('click', async () => {
        if (!await confirmDialog(`Togliere «${a.testo}»? Non verrà più riproposta.`, { danger: true, okLabel: 'Togli' })) return;
        try { await store.elimina(a.id); }
        catch (e) { toast('Non è riuscito: ' + e.message, 'err'); return; }
        arretrate = arretrate.filter(x => x.id !== a.id);
        disegna();
      });
      l.appendChild(r);
    }
    indietro.appendChild(l);
    testa.querySelector('[data-tutte]').addEventListener('click', () => porta([...arretrate]));
  }

  async function porta(elenco) {
    let ordine = prossimoOrdine(voci);
    const portate = [];
    for (const a of elenco) {
      try {
        portate.push(await store.modifica(a.id, { giorno, ordine: ordine++ }));
      } catch (e) { toast('Non è riuscito: ' + e.message, 'err'); break; }
    }
    const idPortate = new Set(portate.map(p => p.id));
    arretrate = arretrate.filter(a => !idPortate.has(a.id));
    voci.push(...portate);
    disegna();
    if (portate.length) toast(portate.length === 1 ? 'Riportata nella giornata' : `${portate.length} attività riportate nella giornata`, 'ok');
  }

  function disegna() {
    disegnaBarra();
    disegnaAvanzamento();
    disegnaLista();
    disegnaIndietro();
  }

  barra.querySelector('[data-prec]').addEventListener('click', () => vaiA(spostaGiorno(giorno, -1)));
  barra.querySelector('[data-succ]').addEventListener('click', () => vaiA(spostaGiorno(giorno, +1)));
  barra.querySelector('[data-oggi]').addEventListener('click', () => vaiA(oggi));
  barra.querySelector('[data-domani]').addEventListener('click', () => vaiA(spostaGiorno(oggi, 1)));
  barra.querySelector('#f-giorno').addEventListener('change', (e) => vaiA(e.target.value));

  await carica();
  disegna();
  if (!ctx.solaLettura && !voci.length) form.querySelector('#f-attivita').focus();
}
