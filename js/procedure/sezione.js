// ============================================================
//  SEZIONE PROCEDURE — punto di ingresso.
//  Il manuale delle procedure del Comitato, diviso in card come la home
//  (e sottocard: Mezzi → Messa in pista). Ogni procedura è una to do list
//  di passaggi da spuntare. Nessuna cache: sono poche righe, e chi legge deve vedere
//  l'ultima versione scritta da un collega.
//
//  Rotte:
//    #/procedure/elenco             le card principali e la ricerca
//    #/procedure/cartella/<id>      una card: sottocard e procedure
//    #/procedure/procedura/<id>     la to do list di una procedura
//    #/procedure/modifica/<id>      il modulo di una procedura esistente
//    #/procedure/nuova[/<card>]     il modulo di una procedura nuova
// ============================================================
import { renderCartella } from './views/cartella.js';
import { renderProcedura } from './views/procedura.js';
import { renderModifica } from './views/modifica.js';

export async function renderProcedure(view, ctx, sub, param) {
  // solaLettura: il ruolo 'lettore' consulta le procedure ma non le scrive.
  const ctxP = { user: ctx.user, ruolo: ctx.user?.ruolo, solaLettura: !!ctx.solaLettura, go: ctx.go };
  try {
    if (sub === 'nuova') return await renderModifica(view, null, ctxP, param);
    if (sub === 'modifica' && param) return await renderModifica(view, param, ctxP);
    if (sub === 'procedura' && param) return await renderProcedura(view, param, ctxP);
    if (sub === 'cartella' && param) return await renderCartella(view, param, ctxP);
    return await renderCartella(view, null, ctxP);
  } catch (e) {
    // La tabella non c'è ancora: la patch SQL non è stata eseguita. Meglio
    // dirlo con parole chiare che mostrare l'errore grezzo di PostgREST.
    if (tabellaMancante(e)) {
      view.replaceChildren();
      view.insertAdjacentHTML('beforeend', `<div class="empty-state"><div class="big">🛠️</div>
        <p><b>Il database della sezione Procedure non è aggiornato</b></p>
        <p>Un amministratore deve eseguire <code>supabase/patch-2026-11-28-procedure.sql</code> e poi <code>supabase/patch-2026-11-28-procedure-card.sql</code> nell’editor SQL di Supabase.</p></div>`);
      return;
    }
    throw e;
  }
}

function tabellaMancante(e) {
  return ['PGRST205', 'PGRST204', '42P01', '42703'].includes(e?.code)
    || /procedure_(operative|cartelle)|cartella_id|passi_fatti/.test(String(e?.message || '')) && /not find|does not exist|schema cache/i.test(String(e?.message || ''));
}
