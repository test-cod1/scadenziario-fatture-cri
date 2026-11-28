// ============================================================
//  SEZIONE PROCEDURE — punto di ingresso.
//  Il manuale delle procedure del Comitato: l'elenco con la ricerca, la
//  pagina di lettura di una procedura (stampabile) e il modulo per
//  scriverla. Nessuna cache: sono poche righe, e chi legge deve vedere
//  l'ultima versione scritta da un collega.
//
//  Rotte:
//    #/procedure/elenco          l'elenco
//    #/procedure/procedura/<id>  la procedura da leggere
//    #/procedure/modifica/<id>   il modulo di una procedura esistente
//    #/procedure/nuova           il modulo di una procedura nuova
// ============================================================
import { renderElenco } from './views/elenco.js';
import { renderProcedura } from './views/procedura.js';
import { renderModifica } from './views/modifica.js';

export async function renderProcedure(view, ctx, sub, param) {
  // solaLettura: il ruolo 'lettore' consulta le procedure ma non le scrive.
  const ctxP = { user: ctx.user, ruolo: ctx.user?.ruolo, solaLettura: !!ctx.solaLettura, go: ctx.go };
  try {
    if (sub === 'nuova') return await renderModifica(view, null, ctxP);
    if (sub === 'modifica' && param) return await renderModifica(view, param, ctxP);
    if (sub === 'procedura' && param) return await renderProcedura(view, param, ctxP);
    return await renderElenco(view, ctxP);
  } catch (e) {
    // La tabella non c'è ancora: la patch SQL non è stata eseguita. Meglio
    // dirlo con parole chiare che mostrare l'errore grezzo di PostgREST.
    if (tabellaMancante(e)) {
      view.replaceChildren();
      view.insertAdjacentHTML('beforeend', `<div class="empty-state"><div class="big">🛠️</div>
        <p><b>La sezione Procedure non è ancora attiva sul database</b></p>
        <p>Un amministratore deve eseguire <code>supabase/patch-2026-11-28-procedure.sql</code> nell’editor SQL di Supabase.</p></div>`);
      return;
    }
    throw e;
  }
}

function tabellaMancante(e) {
  return e?.code === 'PGRST205' || e?.code === '42P01'
    || /procedure_operative/.test(String(e?.message || '')) && /not find|does not exist|schema cache/i.test(String(e?.message || ''));
}
