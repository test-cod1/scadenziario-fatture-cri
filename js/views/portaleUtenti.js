import { amministrazione } from '../data/store.js';
import { SEZIONI } from '../sezioni.js';
import { el, esc, toast, openModal, confirmDialog } from '../lib/ui.js';

// ============================================================
//  UTENTI E AUTORIZZAZIONI — pannello del super admin.
//  Una riga per utente, una colonna per sezione: la tendina dice se quella
//  persona in quella sezione non entra ("Nessuno"), la guarda soltanto
//  ("Sola visualizzazione"), la usa ("Operatore") o la amministra ("Admin"). È l'unico posto in cui si distribuiscono gli
//  accessi del portale.
// ============================================================

const RUOLI_SEZIONE = { '': 'Nessuno', lettore: 'Sola visualizzazione', operatore: 'Operatore', admin: 'Admin' };

// Senza patch-2026-11-27-sola-lettura.sql il database rifiuta il ruolo
// «lettore» con un errore di vincolo che non direbbe nulla a chi lo legge.
function messaggioErrore(e) {
  return /autorizzazioni_ruolo_check/.test(e?.message || '')
    ? 'Il database non conosce ancora la sola visualizzazione: va eseguita supabase/patch-2026-11-27-sola-lettura.sql.'
    : e.message;
}

export async function renderPortaleUtenti(view, ctx) {
  if (ctx.user.ruoloPortale !== 'super_admin') {
    view.appendChild(el(`<div class="empty-state"><div class="big">🔒</div>
      <p>Solo un amministratore del portale può gestire utenti e autorizzazioni.</p></div>`));
    return;
  }

  const wrap = el(`<div>
    <div class="page-head"><div>
      <h1>Utenti e autorizzazioni</h1>
      <p>Chi entra nel portale e a quali sezioni ha accesso.</p>
    </div></div>

    <div class="card"><div class="card-b">
      <h3 style="margin:0 0 4px">Aggiungi un utente</h3>
      <p class="hint" style="margin:0 0 14px">Crea l'account con una password provvisoria generata automaticamente: comunicala tu stesso all'utente (telefono, di persona, ecc. — non viene inviata via email). Al primo accesso dovrà impostarne una propria. Puoi già assegnargli le sezioni qui sotto, oppure farlo dopo dalla tabella.</p>
      <div class="form-row">
        <div class="field"><label>Email</label><input type="text" id="nu-email" placeholder="nome@cri.it" autocomplete="off"></div>
        <div class="field"><label>Nome (opzionale)</label><input type="text" id="nu-nome" autocomplete="off"></div>
      </div>
      <div class="perm-griglia">
        ${SEZIONI.map(s => `<div class="field">
          <label for="nu-${s.id}">${esc(s.label)}</label>
          <select id="nu-${s.id}" data-nuova-sezione="${s.id}">${opzioni('')}</select>
        </div>`).join('')}
      </div>
      <button class="btn primary" id="nu-crea" style="margin-top:12px">Crea utente</button>
      <div id="nu-err" style="color:var(--danger);font-size:13px;margin-top:10px"></div>
    </div></div>

    <div class="card" style="margin-top:22px"><div class="card-b">
      <h3 style="margin:0 0 4px">Utenti del portale</h3>
      <p class="hint" style="margin:0 0 14px">Chi si registra da solo nasce <b>In attesa</b>: non entra da nessuna parte finché non gli assegni almeno una sezione.
      Con la <b>sola visualizzazione</b> si entra nella sezione e si consulta tutto, senza poter inserire, modificare o cancellare nulla. L'<b>operatore</b> usa la sezione, l'<b>admin</b> ne gestisce anche le impostazioni. Il ruolo di <b>super admin</b> (accesso completo a tutto, compresa questa pagina) si assegna solo dal database.</p>
      <div id="utenti-zone"><div class="spinner" style="margin:20px auto"></div></div>
    </div></div>
  </div>`);
  view.appendChild(wrap);

  wrap.querySelector('#nu-crea').addEventListener('click', async () => {
    const err = wrap.querySelector('#nu-err'); err.textContent = '';
    const email = wrap.querySelector('#nu-email').value.trim();
    const nome = wrap.querySelector('#nu-nome').value.trim();
    const autorizzazioni = {};
    wrap.querySelectorAll('[data-nuova-sezione]').forEach(s => { if (s.value) autorizzazioni[s.dataset.nuovaSezione] = s.value; });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Inserisci un\'email valida.'; return; }
    const btn = wrap.querySelector('#nu-crea'); const old = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Creazione…';
    try {
      const risultato = await amministrazione.creaUtente({ email, nome, autorizzazioni });
      if (risultato.error) toast(risultato.error, 'err');   // account creato ma profilo/permessi da controllare a mano
      mostraPasswordGenerata(risultato.email, risultato.passwordProvvisoria);
      wrap.querySelector('#nu-email').value = '';
      wrap.querySelector('#nu-nome').value = '';
      wrap.querySelectorAll('[data-nuova-sezione]').forEach(s => { s.value = ''; });
      disegnaUtenti();   // il nuovo utente deve comparire subito nell'elenco qui sotto
    } catch (e) {
      err.textContent = 'Errore: ' + messaggioErrore(e);
    } finally {
      btn.disabled = false; btn.innerHTML = old;
    }
  });

  async function disegnaUtenti() {
    const zona = wrap.querySelector('#utenti-zone');
    zona.replaceChildren(el('<div class="spinner" style="margin:20px auto"></div>'));
    try {
      renderTabellaUtenti(zona, await amministrazione.listaUtenti(), ctx, disegnaUtenti);
    } catch (e) {
      zona.replaceChildren(el(`<div class="empty-state"><div class="big">⚠️</div><p>Errore: ${esc(e.message)}</p></div>`));
    }
  }
  disegnaUtenti();
  controllaSezioni();

  // Le sezioni che il portale mostra devono esistere anche nella tabella
  // `sezioni` del database: è la chiave esterna di `autorizzazioni`, quindi
  // una sezione che c'è solo nel codice si può scegliere nella tendina qui
  // sopra ma non si può salvare. È già capitato con gli straordinari, e
  // l'errore che ne usciva parlava di chiavi esterne, non di questo.
  // Il controllo sta qui perché è l'unica pagina che assegna permessi, e la
  // vede solo chi può rimediare.
  async function controllaSezioni() {
    let delDatabase;
    try { delDatabase = await amministrazione.listaSezioni(); }
    catch { return; }                 // un avviso in più non deve rompere la pagina
    const idDatabase = delDatabase.map(s => s.id);
    const mancanti = SEZIONI.filter(s => !idDatabase.includes(s.id));
    if (!mancanti.length) return;
    wrap.insertBefore(el(`<div class="banner warn"><div class="bi">⚠️</div><div>
      <b>${mancanti.length === 1 ? 'Una sezione del portale non esiste nel database' : `${mancanti.length} sezioni del portale non esistono nel database`}</b>
      <div class="small">${esc(mancanti.map(s => s.label).join(', '))}: ${mancanti.length === 1 ? 'compare' : 'compaiono'}
      nel menu, ma ${mancanti.length === 1 ? 'il permesso non si può assegnare' : 'i loro permessi non si possono assegnare'}
      finché non esegui la patch che ${mancanti.length === 1 ? 'la crea' : 'le crea'} su Supabase.</div>
    </div></div>`), wrap.firstElementChild.nextElementSibling);
  }
}

function opzioni(valore) {
  return Object.entries(RUOLI_SEZIONE)
    .map(([v, t]) => `<option value="${v}" ${valore === v ? 'selected' : ''}>${t}</option>`).join('');
}

// Nome visualizzato di un profilo. Serve perché quello di partenza non lo
// sceglie nessuno: il trigger handle_new_user() lo ricava dall'email
// (split_part(email,'@',1)), quindi ogni account nasce chiamandosi
// "nome.cognome". Fin qui l'unico modo per correggerlo era una UPDATE a mano
// sul database.
async function rinomina(u, tr, sonoIo) {
  const body = el(`<div class="field" style="margin:0">
    <label for="ren-nome">Nome visualizzato</label>
    <input type="text" id="ren-nome" value="${esc(u.nome || '')}" placeholder="Nome Cognome">
    <div class="hint">Compare nella barra laterale, nel registro modifiche e accanto a ciò che questa
    persona registra. L'email (${esc(u.email || '—')}) e la password non cambiano.</div>
  </div>`);
  const foot = el(`<div style="display:flex;gap:10px;justify-content:flex-end">
    <button class="btn" data-annulla>Annulla</button>
    <button class="btn primary" data-ok>Salva</button></div>`);
  const { close } = openModal({ title: sonoIo ? 'Il tuo nome' : 'Nome utente', body, footer: foot });
  foot.querySelector('[data-annulla]').addEventListener('click', () => close());
  foot.querySelector('[data-ok]').addEventListener('click', async () => {
    const nome = body.querySelector('#ren-nome').value.trim();
    if (!nome) { toast('Il nome non può restare vuoto', 'err'); return; }
    if (nome === u.nome) { close(); return; }
    try {
      await amministrazione.aggiornaUtente(u.id, { nome });
    } catch (e) { toast('Modifica non riuscita: ' + e.message, 'err'); return; }
    u.nome = nome;
    tr.querySelector('[data-nome]').textContent = nome;
    // La barra laterale è disegnata una volta sola all'avvio: cambiando il
    // PROPRIO nome resterebbe quello vecchio fino al ricaricamento della
    // pagina, cioè sembrerebbe che il salvataggio non abbia funzionato.
    if (sonoIo) {
      const who = document.querySelector('.sidebar .foot .who');
      if (who) who.textContent = nome;
    }
    toast('Nome aggiornato', 'ok');
    close();
  });
}

// Un blocco per utente, non una riga di tabella. Con una colonna per
// sezione la tabella cresceva a ogni sezione nuova: alla settima (Analisi)
// usciva dalla pagina e per dare un permesso bisognava scorrere di lato,
// perdendo di vista la colonna dei nomi — cioè la sola cosa che dice a CHI
// lo stai dando. Qui le tendine dei permessi vanno a capo da sole e il nome
// di chi stai autorizzando resta sopra, sempre visibile.
function renderTabellaUtenti(zona, utenti, ctx, ricarica) {
  if (!utenti.length) { zona.replaceChildren(el('<div class="empty-state"><div class="big">👤</div><p>Nessun utente.</p></div>')); return; }
  const elenco = el('<div class="utenti"></div>');

  for (const u of utenti) {
    const sonoIo = u.id === ctx.user.id;
    const superAdmin = u.ruolo === 'super_admin';
    const tr = el(`<div class="utente">
      <div class="utente-testa">
        <div class="utente-chi">
          <div class="utente-nome">
            <span data-nome>${esc(u.nome || '—')}</span>${sonoIo ? ' <span class="chip">tu</span>' : ''}
            <button class="btn ghost sm" data-rinomina title="Cambia il nome visualizzato">✏️</button>
          </div>
          <div class="muted" style="font-size:12.5px">${esc(u.email || '—')}</div>
        </div>
        <div class="utente-stato" data-stato></div>
      </div>
      ${superAdmin
        ? '<p class="muted" style="font-style:italic;margin:4px 0 0">Accesso completo a tutte le sezioni.</p>'
        : `<div class="perm-griglia">${SEZIONI.map(s => `<div class="field">
            <label for="perm-${esc(u.id)}-${s.id}">${esc(s.label)}</label>
            <select id="perm-${esc(u.id)}-${s.id}" data-sezione="${s.id}">${opzioni(u.sezioni[s.id] || '')}</select>
          </div>`).join('')}</div>`}
    </div>`);

    tr.querySelector('[data-rinomina]').addEventListener('click', () => rinomina(u, tr, sonoIo));

    disegnaStato(tr.querySelector('[data-stato]'), u, sonoIo, ricarica);

    tr.querySelectorAll('[data-sezione]').forEach(select => {
      const sezioneId = select.dataset.sezione;
      const etichetta = SEZIONI.find(s => s.id === sezioneId).label;
      let precedente = u.sezioni[sezioneId] || '';
      select.addEventListener('change', async () => {
        const nuovo = select.value;
        const domanda = nuovo === ''
          ? `Revocare a ${u.email} l'accesso a "${etichetta}"? Non vedrà più i dati di questa sezione.`
          : nuovo === 'lettore'
            ? `Dare a ${u.email} l'accesso in sola visualizzazione a "${etichetta}"? Vedrà i dati senza poterli modificare.`
            : `Dare a ${u.email} il ruolo di ${RUOLI_SEZIONE[nuovo].toLowerCase()} in "${etichetta}"?`;
        if (!await confirmDialog(domanda, { danger: nuovo === '', okLabel: nuovo === '' ? 'Revoca' : 'Conferma' })) {
          select.value = precedente;   // annullato: la tendina torna com'era
          return;
        }
        select.disabled = true;
        try {
          if (nuovo === '') {
            await amministrazione.revocaAutorizzazione(u.id, sezioneId);
          } else {
            await amministrazione.impostaAutorizzazione(u.id, sezioneId, nuovo);
            // Un profilo "in attesa" non entra comunque. Può essere un nuovo
            // iscritto (dargli una sezione significa volerlo dentro) ma anche un
            // utente SOSPESO, che prima veniva riattivato in silenzio al primo
            // cambio di permesso. Ora lo si chiede, e «Annulla» lo lascia com'è.
            if (u.ruolo === 'in_attesa' && await confirmDialog(
              `${u.email} è in attesa o sospeso: con questo permesso non entra finché non lo attivi. Vuoi attivarlo adesso?`,
              { okLabel: "Attiva anche l'utente" })) {
              await amministrazione.aggiornaUtente(u.id, { ruolo: 'utente' });
              u.ruolo = 'utente';
            }
          }
          precedente = nuovo;
          toast('Autorizzazioni aggiornate', 'ok');
          ricarica();
        } catch (e) {
          select.value = precedente;
          toast('Errore: ' + messaggioErrore(e), 'err');
        } finally { select.disabled = false; }
      });
    });

    elenco.appendChild(tr);
  }
  zona.replaceChildren(elenco);
}

// Stato di portale: un utente "sospeso" (ruolo in_attesa) non entra da nessuna
// parte, anche se le sue autorizzazioni di sezione restano scritte — così
// riattivarlo non costringe a riassegnargliele una per una.
function disegnaStato(td, u, sonoIo, ricarica) {
  if (u.ruolo === 'super_admin') { td.replaceChildren(el('<span class="chip ok">super admin</span>')); return; }
  const attivo = u.ruolo === 'utente';
  const chip = attivo ? '<span class="chip ok">attivo</span>' : '<span class="chip warn">in attesa</span>';
  const provvisoria = u.deve_cambiare_password ? '<div><span class="chip warn" style="margin-top:4px">password provvisoria</span></div>' : '';
  td.replaceChildren(el(`<div>${chip}${provvisoria}</div>`));
  if (sonoIo) return;

  const azioni = el('<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>');
  const btn = el(`<button class="btn ghost sm">${attivo ? 'Sospendi' : 'Riattiva'}</button>`);
  btn.addEventListener('click', async () => {
    const domanda = attivo
      ? `Sospendere ${u.email}? Non potrà più entrare in nessuna sezione, ma le autorizzazioni che gli hai dato restano salvate.`
      : `Riattivare ${u.email}? Tornerà ad accedere alle sezioni che gli sono già assegnate.`;
    if (!await confirmDialog(domanda, { danger: attivo, okLabel: attivo ? 'Sospendi' : 'Riattiva' })) return;
    btn.disabled = true;
    try {
      await amministrazione.aggiornaUtente(u.id, { ruolo: attivo ? 'in_attesa' : 'utente' });
      toast(attivo ? 'Utente sospeso' : 'Utente riattivato', 'ok');
      ricarica();
    } catch (e) {
      toast('Errore: ' + e.message, 'err');
      btn.disabled = false;
    }
  });

  // Eliminazione definitiva. Sta accanto a "Sospendi" di proposito: quasi
  // sempre la cosa giusta è sospendere, e vedere le due possibilità una di
  // fianco all'altra rende evidente la differenza tra il gesto reversibile e
  // quello che non lo è.
  const btnElimina = el('<button class="btn sm danger">Elimina</button>');
  btnElimina.addEventListener('click', async () => {
    if (!await confermaEliminazione(u)) return;
    btnElimina.disabled = true; btn.disabled = true;
    try {
      await amministrazione.eliminaUtente(u.id);
      toast(`${u.email} è stato eliminato`, 'ok');
      ricarica();
    } catch (e) {
      toast('Errore: ' + e.message, 'err');
      btnElimina.disabled = false; btn.disabled = false;
    }
  });

  azioni.append(btn, btnElimina);
  td.firstElementChild.appendChild(azioni);
}

// Conferma dell'eliminazione: non un semplice sì/no, ma la digitazione
// dell'email. È l'unica azione del portale che distrugge un account senza
// rimedio, e il pulsante sta a pochi pixel da "Sospendi": far riscrivere
// l'indirizzo costringe a guardare *quale* riga si sta cancellando.
function confermaEliminazione(u) {
  return new Promise(res => {
    let esito = false;
    const body = el(`<div>
      <p style="margin:0 0 10px">Stai per eliminare <b>${esc(u.email)}</b> per sempre. L'account sparisce da Supabase e con lui i suoi permessi: non si può annullare.</p>
      <p class="hint" style="margin:0 0 10px">Le fatture, le assistenze e i trasporti che ha inserito <b>restano tutti</b>: perdono soltanto il collegamento al suo account. Il registro modifiche continua a mostrare il suo nome.</p>
      <p class="hint" style="margin:0 0 14px">Se ti serve solo impedirgli di entrare, chiudi qui e usa <b>Sospendi</b>: blocca l'accesso conservando i permessi, ed è reversibile.</p>
      <div class="field">
        <label>Per confermare, scrivi l'email dell'utente</label>
        <input type="text" id="el-conferma" placeholder="${esc(u.email)}" autocomplete="off" spellcheck="false">
      </div>
    </div>`);
    const foot = el(`<div style="display:flex;gap:10px">
      <button class="btn" data-no>Annulla</button>
      <button class="btn danger" data-yes disabled>Elimina definitivamente</button></div>`);
    const { close } = openModal({ title: 'Eliminare questo utente?', body, footer: foot, onClose: () => res(esito) });

    const input = body.querySelector('#el-conferma');
    const ok = foot.querySelector('[data-yes]');
    const corrisponde = () => input.value.trim().toLowerCase() === String(u.email || '').toLowerCase();
    input.addEventListener('input', () => { ok.disabled = !corrisponde(); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && corrisponde()) ok.click(); });
    foot.querySelector('[data-no]').onclick = () => close();
    ok.onclick = () => { if (!corrisponde()) return; esito = true; close(); };
    input.focus();
  });
}

// La password provvisoria viene mostrata una sola volta: non viene salvata da
// nessuna parte oltre alla risposta di questa chiamata, quindi va copiata o
// annotata subito, prima di chiudere il riquadro.
function mostraPasswordGenerata(email, password) {
  const body = el(`<div>
    <p>Account creato per <b>${esc(email)}</b>. Comunica questa password provvisoria all'utente: gliela chiederà l'app al primo accesso, sostituendola con una propria.</p>
    <div style="display:flex;gap:8px;align-items:center;margin-top:10px">
      <code id="pw-box" style="flex:1;padding:10px 12px;background:var(--bg);border:1px solid var(--line);border-radius:10px;font-size:16px;font-weight:600;letter-spacing:.5px">${esc(password)}</code>
      <button class="btn sm" id="pw-copia">📋 Copia</button>
    </div>
    <p class="hint" style="margin-top:10px">Non verrà mostrata di nuovo: se la perdi, dovrai reimpostarla da Supabase o ricreare l'utente.</p>
  </div>`);
  const footer = el(`<div style="display:flex;justify-content:flex-end;width:100%"><button class="btn primary" id="pw-chiudi">Ho annotato la password</button></div>`);
  const { close } = openModal({ title: 'Utente creato', body, footer });
  footer.querySelector('#pw-chiudi').addEventListener('click', close);
  body.querySelector('#pw-copia').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(password); toast('Password copiata', 'ok'); }
    catch { toast('Copia non riuscita: selezionala e copiala a mano.', 'err'); }
  });
}
