// ============================================================
//  IMPOSTAZIONI DELLA SEZIONE STRAORDINARI
//  Una cosa sola: l'elenco delle causali, perché un campo libero dopo tre
//  mesi diventa venti modi diversi di scrivere "copertura turno". Lo può
//  cambiare l'admin di sezione. C'erano anche due soglie di attenzione,
//  tolte il 05/09/2026: nessuno le tarava, e gli avvisi che facevano
//  comparire non cambiavano il lavoro di chi registra.
// ============================================================
import { impostazioni } from '../data/store.js';
import { IMPOSTAZIONI_DEFAULT } from '../calc.js';
import { el, clear, esc, toast, confirmDialog } from '../lib/ui.js';
import { sorvegliaUscita, armaGuardiaIndietro } from '../../lib/uscita.js';

export async function renderImpostazioni(view, ctx) {
  const soloLettura = ctx.ruolo !== 'admin';
  let causali = [...ctx.imp.causali];

  const wrap = el(`<div class="str-editor">
    <div class="page-head">
      <div><h1>Impostazioni straordinari</h1>
        <p>Le causali proposte in fase di registrazione</p></div>
      ${soloLettura ? '' : '<div class="actions"><button class="btn primary" data-salva>💾 Salva</button></div>'}
    </div>

    ${soloLettura ? `<div class="banner info"><div class="bi">ℹ️</div><div>
      <b>Sola lettura</b><div class="small">Queste impostazioni le modifica un amministratore
      della sezione Straordinari.</div></div></div>` : ''}

    <div class="card"><div class="card-h">Causali</div><div class="card-b">
      <p class="muted small" style="margin:0 0 12px">Compaiono come suggerimenti nel campo "Causale":
      restano scrivibili a mano, ma avere le solite pronte è ciò che rende poi leggibile il registro.</p>
      <div class="str-causali"></div>
      ${soloLettura ? '' : `<div class="inline" style="margin-top:12px">
        <input type="text" data-nuova placeholder="Aggiungi una causale…">
        <button class="btn" data-aggiungi>➕ Aggiungi</button>
        <button class="btn ghost sm" data-default>Ripristina quelle di partenza</button>
      </div>`}
    </div></div>

  </div>`);
  view.appendChild(wrap);

  // L'elenco si modifica in memoria fino al clic su «Salva», come nelle
  // impostazioni delle altre sezioni: senza sorveglianza, togliere o
  // aggiungere causali e cambiare pagina buttava via tutto in silenzio.
  let sporco = false;
  const modificato = () => { sporco = true; armaGuardiaIndietro(); };

  const elenco = wrap.querySelector('.str-causali');
  function disegnaCausali() {
    clear(elenco);
    if (!causali.length) {
      elenco.appendChild(el('<p class="muted small">Nessuna causale: il campo resterà libero.</p>'));
      return;
    }
    causali.forEach((c, i) => {
      const riga = el(`<div class="str-causale">
        <span>${esc(c)}</span>
        ${soloLettura ? '' : '<button class="btn ghost sm" data-x aria-label="Togli questa causale">✕</button>'}
      </div>`);
      riga.querySelector('[data-x]')?.addEventListener('click', () => { causali.splice(i, 1); modificato(); disegnaCausali(); });
      elenco.appendChild(riga);
    });
  }
  disegnaCausali();

  if (!soloLettura) {
    const campoNuova = wrap.querySelector('[data-nuova]');
    const aggiungi = () => {
      const v = campoNuova.value.trim();
      if (!v) return;
      if (causali.some(c => c.toLowerCase() === v.toLowerCase())) { toast('Causale già presente', 'err'); return; }
      causali.push(v);
      campoNuova.value = '';
      modificato();
      disegnaCausali();
    };
    wrap.querySelector('[data-aggiungi]').addEventListener('click', aggiungi);
    campoNuova.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } });

    wrap.querySelector('[data-default]').addEventListener('click', async () => {
      if (!await confirmDialog('Ripristinare l’elenco di causali di partenza? Quelle aggiunte a mano andranno perse.',
        { okLabel: 'Ripristina' })) return;
      causali = [...IMPOSTAZIONI_DEFAULT.causali];
      modificato();
      disegnaCausali();
    });

    wrap.querySelector('[data-salva]').addEventListener('click', async () => {
      const dati = { causali };
      try { await impostazioni.save(dati); }
      catch (e) { toast('Salvataggio non riuscito: ' + e.message, 'err'); return; }
      sporco = false;
      await ctx.ricarica();
      toast('Impostazioni salvate', 'ok');
    });

    sorvegliaUscita(wrap, () => sporco);
  }
}
