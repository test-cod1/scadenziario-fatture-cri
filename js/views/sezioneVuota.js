import { el, esc } from '../lib/ui.js';

// ============================================================
//  Segnaposto per una sezione dichiarata in js/sezioni.js ma senza ancora
//  una vista nel router: oggi nessuna, è la rete di sicurezza per la
//  prossima. Protetta dai permessi come le altre.
// ============================================================

export async function renderSezioneVuota(view, ctx, sezione) {
  const ruolo = ctx.ruoloSezione === 'admin' ? 'amministratore'
    : ctx.ruoloSezione === 'lettore' ? 'lettore (sola visualizzazione)' : 'operatore';
  view.appendChild(el(`<div>
    <div class="page-head"><div>
      <h1>${esc(sezione.label)}</h1>
      <p>${esc(sezione.descrizione)}</p>
    </div></div>
    <div class="card"><div class="card-b">
      <div class="empty-state">
        <div class="big">🚧</div>
        <p><b>Sezione in costruzione</b></p>
        <p>Qui non c'è ancora nulla da fare: il contenuto di questa sezione verrà sviluppato
        più avanti. L'accesso però è già attivo e tu vi entri come <b>${esc(ruolo)}</b>.</p>
      </div>
    </div></div>
  </div>`));
}
