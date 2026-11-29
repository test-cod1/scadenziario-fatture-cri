import { logModifiche } from '../data/store.js';
import { logModificheAttive } from '../data/storeAttive.js';
import { el, clear, esc, fmtDateTime } from '../lib/ui.js';

const AZIONE_LABEL = {
  creazione: { t: 'Creazione fattura', ic: '➕', cls: 'ok' },
  modifica: { t: 'Modifica fattura', ic: '✏️', cls: 'warn' },
  cancellazione: { t: 'Cancellazione fattura', ic: '🗑️', cls: 'danger' },
  pagamento_aggiunto: { t: 'Pagamento registrato', ic: '💶', cls: 'ok' },
  pagamento_rimosso: { t: 'Pagamento rimosso', ic: '↩️', cls: 'danger' },
  incasso_aggiunto: { t: 'Incasso registrato', ic: '💶', cls: 'ok' },
  incasso_rimosso: { t: 'Incasso rimosso', ic: '↩️', cls: 'danger' },
  nota_credito_aggiunta: { t: 'Nota di credito registrata', ic: '🧾', cls: 'info' },
  nota_credito_rimossa: { t: 'Nota di credito rimossa', ic: '↩️', cls: 'danger' },
};
const TIPO_LABEL = { passiva: { t: 'Passiva', cls: '' }, attiva: { t: 'Attiva', cls: 'info' } };

// Unico registro per fatture passive (fornitori) e attive (clienti): le due
// tabelle di log hanno la stessa forma a parte fornitore/cliente e
// pagamento/incasso, quindi vengono fuse in un'unica lista ordinata dalla
// più recente, con un filtro per tipologia invece di due pagine separate.
// Il chiamante (Impostazioni, unico punto d'accesso — già riservato agli
// admin) fornisce il nodo dove disegnare le righe e il <select> del filtro.
// Righe lette per tabella: le ultime LIMITE di ciascuna.
const LIMITE = 300;

export async function renderRegistroModifiche(zone, selectTipo, ctx) {
  let righe = [];
  // Data da cui la vista «Tutte» è completa. Ogni tabella dà le sue ultime
  // 300 righe: se le passive coprono un mese e le attive un anno, unendole
  // senza tagliare comparivano attive vecchie di mesi senza le passive dello
  // stesso periodo, e il registro sembrava completo senza esserlo. Si taglia
  // quindi alla più recente fra le due righe più vecchie di una lista piena.
  let soglia = '';
  try {
    const [passive, attive] = await Promise.all([logModifiche.list({ limit: LIMITE }), logModificheAttive.list({ limit: LIMITE })]);
    for (const lista of [passive, attive]) {
      if (lista.length >= LIMITE) {
        const piuVecchia = lista[lista.length - 1].created_at || '';
        if (piuVecchia > soglia) soglia = piuVecchia;
      }
    }
    righe = [
      ...passive.map(r => ({ ...r, _tipo: 'passiva', _soggetto: r.fornitore_snapshot })),
      ...attive.map(r => ({ ...r, _tipo: 'attiva', _soggetto: r.cliente_snapshot })),
    ].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  } catch (e) {
    clear(zone);
    zone.appendChild(el(`<div class="empty-state"><div class="big">⚠️</div><p>Errore: ${esc(e.message)}</p></div>`));
    return;
  }

  const refresh = () => {
    if (selectTipo.value) { renderRighe(zone, righe.filter(r => r._tipo === selectTipo.value)); return; }
    renderRighe(zone, soglia ? righe.filter(r => (r.created_at || '') >= soglia) : righe);
    if (soglia) zone.prepend(el(`<p class="muted" style="font-size:13px;margin:0 0 10px">Sono mostrate le operazioni dal ${esc(fmtDateTime(soglia))}: per vedere quelle precedenti scegli nel filtro «Solo fatture passive» o «Solo fatture attive».</p>`));
  };
  selectTipo.addEventListener('change', refresh);
  refresh();
}

function renderRighe(zone, righe) {
  clear(zone);
  if (!righe.length) { zone.appendChild(el('<div class="empty-state"><div class="big">📭</div><p>Nessuna operazione registrata.</p></div>')); return; }
  for (const r of righe) {
    const info = AZIONE_LABEL[r.azione] || { t: r.azione, ic: '•', cls: '' };
    const tipoInfo = TIPO_LABEL[r._tipo];
    const row = el(`<div class="log-row">
      <div class="l-head">
        <span class="chip ${info.cls}">${info.ic} ${esc(info.t)}</span>
        <span class="chip ${tipoInfo.cls}">${esc(tipoInfo.t)}</span>
        <span><b>${esc(r._soggetto || '—')}</b>${r.numero_snapshot ? ' · ' + esc(r.numero_snapshot) : ''}</span>
        <span class="muted">${esc(r.utente_nome || r.utente_email || 'utente sconosciuto')}</span>
        <span class="l-when">${fmtDateTime(r.created_at)}</span>
      </div>
      <details><summary class="muted" style="cursor:pointer">Dettagli tecnici</summary><pre>${esc(JSON.stringify(r.dettagli, null, 2))}</pre></details>
    </div>`);
    zone.appendChild(row);
  }
}
