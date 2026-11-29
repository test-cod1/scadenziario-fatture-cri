// ============================================================
//  Passi del tour guidato della sezione ANALISI.
//  Il motore (tooltip, evidenziazione, navigazione fra le pagine) sta in
//  js/lib/tour.js ed è condiviso con le altre sezioni: qui c'è solo il
//  copione, cioè dove andare, cosa evidenziare e cosa raccontare.
//
//  Il tour non tocca nessun dato. Resta sulla griglia dei centri: il conto
//  di un'attività ha un indirizzo con il suo id (#/analisi/centro/<id>),
//  che il copione non può conoscere, quindi lo racconta dalla card.
// ============================================================

export function passi(ctx) {
  const admin = ctx?.user?.ruolo === 'admin';
  // Sola visualizzazione: i pulsanti che scrivono sono nascosti (data-scrive),
  // quindi i passi non devono raccontarli.
  const lettore = ctx?.user?.ruolo === 'lettore';
  return [
    {
      hash: '#/analisi/centri',
      titolo: 'Tour guidato',
      testo: 'Analisi tiene i conti delle singole attività: quanto è costata e quanto ha reso ognuna. Ha numeri suoi, staccati dallo scadenziario. Usa «Avanti» per proseguire, oppure «Salta tour» in qualsiasi momento.',
    },
    {
      selettore: '.cc-griglia',
      titolo: 'Una card per attività',
      testo: 'Ogni centro di costo è un conto a sé, come una sezione nella home: qui i conti non si sommano fra loro. In testa ci sono le attività in corso, poi quelle concluse, che appaiono sbiadite.',
    },
    {
      selettore: '.cc-card-modifica',
      titolo: 'Ultima modifica',
      testo: 'Sotto il nome e il periodo vedi quando è stata modificata l\'ultima volta l\'attività o uno dei suoi movimenti. Così capisci subito quali conti sono aggiornati.',
    },
    {
      selettore: '.cc-card',
      titolo: 'Dentro il conto',
      testo: lettore
        ? 'Clicca una card per aprire il conto dell\'attività: entrate, uscite e saldo, il confronto fra gli anni, i grafici dell\'andamento e delle spese per categoria. Puoi scegliere il periodo, ma non registrare movimenti.'
        : 'Clicca una card per aprire il conto dell\'attività. Lì scegli il periodo, aggiungi entrate e uscite con «➕ Nuovo movimento», ognuna con la sua categoria, e trovi il confronto fra gli anni e i grafici dell\'andamento e delle spese per categoria.',
    },
    {
      selettore: '.cc-card',
      titolo: 'Condividere un conto',
      testo: admin
        ? 'Nel conto, il pulsante «🔗 Condividi» crea un link di sola lettura per chi non ha il portale (senza le note). Mandalo solo a chi deve vedere quei numeri: puoi disattivarlo o cambiarlo quando vuoi.'
        : 'Nel conto, il pulsante «🔗 Condividi» mostra il link di sola lettura per chi non ha il portale, se esiste: puoi copiarlo. A crearlo è un amministratore della sezione.',
    },
    ...(admin ? [
      {
        selettore: '.cc-card-azioni',
        titolo: 'Modificare o eliminare',
        testo: 'Sotto ogni card hai «✏️ Modifica» per cambiare nome, descrizione e periodo, e 🗑️ per eliminare l\'attività. Attento: eliminandola si perdono anche tutti i suoi movimenti. Dentro il conto c\'è anche «✓ Concludi», per segnarla come finita.',
      },
      {
        selettore: '[data-nuovo]',
        titolo: 'Creare un\'attività',
        testo: 'Con «➕ Nuovo centro» crei una nuova attività. L\'elenco lo tiene l\'amministratore della sezione: è un piano dei conti. Se il nome fosse libero, fra un anno ci sarebbero tre grafie della stessa attività e tre conti al posto di uno.',
      },
    ] : []),
    {
      selettore: '.tour-fab',
      titolo: 'Tour completato',
      testo: 'Puoi rivedere questo tour quando vuoi da questo pulsante.',
    },
  ];
}
