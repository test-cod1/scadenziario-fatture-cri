// ============================================================
//  SEZIONE GESTIONE STURLINE — punto di ingresso.
//  Le stanze delle due ville di Via Sturla e le prenotazioni delle
//  famiglie seguite dal Gaslini. Smista alla vista giusta.
// ============================================================
export async function renderAccoglienza(view, ctx, sub, param) {
  const ctxA = { user: ctx.user, ruolo: ctx.user?.ruolo, solaLettura: !!ctx.solaLettura, go: ctx.go };
  if (sub === 'prenotazioni') {
    const { renderElenco } = await import('./views/elenco.js');
    return renderElenco(view, ctxA, param);
  }
  if (sub === 'stanze') {
    const { renderStanze } = await import('./views/stanze.js');
    return renderStanze(view, ctxA);
  }
  // «nuova» può portare stanza e giorno cliccati sul tabellone: 1A_2026-12-09.
  if (sub === 'nuova' || (sub === 'prenotazione' && param)) {
    const { renderScheda } = await import('./views/scheda.js');
    return sub === 'nuova' ? renderScheda(view, null, ctxA, param) : renderScheda(view, param, ctxA);
  }
  const { renderTabellone } = await import('./views/tabellone.js');
  return renderTabellone(view, ctxA, param);
}
