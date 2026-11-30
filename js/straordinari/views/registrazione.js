// ============================================================
//  REGISTRAZIONE DI UNO STRAORDINARIO — la scheda che si compila in
//  centrale, a turno finito. Volutamente corta: dipendente, giorno e ore
//  bastano. Gli orari si prendono dal quadrante, le ore si calcolano da
//  soli (e restano correggibili), causale e tipo sono scelte da elenco.
//  La cosa che il foglio di carta non registrava — il perché — qui è un
//  campo, non memoria di qualcuno.
// ============================================================
import { straordinari } from '../data/store.js';
import { TIPI, durataOre, parseOre, fmtOre, tipoDi, nominativo, meseDi, festa } from '../calc.js';
import { el, esc, toast, confirmDialog, todayISO, fmtGiorno, puoEliminare } from '../lib/ui.js';
import { collegaOrologio } from '../../lib/orologio.js';
import { sorvegliaUscita, armaGuardiaIndietro, smettiDiSorvegliare } from '../../lib/uscita.js';

const ORE_NON_VALIDE = 'Ore non valide: scrivi ad esempio 7,5 oppure 7:30 (minuti da 00 a 59).';

export async function renderRegistrazione(view, id, ctx) {
  const nuovo = !id;
  // Chi ha la sezione in sola visualizzazione può arrivare qui dal menu o da
  // un indirizzo salvato: al posto di una scheda vuota che non potrebbe
  // salvare, una riga che spiega perché e riporta al registro.
  if (nuovo && ctx.solaLettura) {
    view.appendChild(el(`<div class="empty-state"><div class="big">👁</div>
      <p><b>Sola visualizzazione</b></p>
      <p>Puoi consultare il registro e i riepiloghi, ma non registrare straordinari.</p>
      <p style="margin-top:18px"><a class="btn primary" href="#/straordinari/registro">📋 Vai al registro</a></p></div>`));
    return;
  }
  let rec = nuovo ? bozza() : await straordinari.get(id);
  // Righe dello stesso dipendente nello stesso giorno: servono all'avviso sui
  // doppioni (la stessa serata registrata due volte è l'errore più comune di
  // un registro compilato in due persone).
  let stessoGiorno = [];

  let sporco = false;
  const modificato = () => { sporco = true; armaGuardiaIndietro(); };

  const attivi = ctx.dipendenti.filter(a => a.attivo || a.id === rec.dipendente_id);

  const editor = el(`<div class="str-editor">
    <div class="page-head">
      <div>
        <h1>${nuovo ? 'Nuovo straordinario' : 'Straordinario'}</h1>
        <p>${nuovo ? 'Registra le ore chieste a un dipendente: bastano dipendente, giorno e ore.'
                   : `${esc(rec.dipendente_nome)} · ${esc(fmtGiorno(rec.data))}`}</p>
      </div>
      <div class="actions">
        <a class="btn" href="#/straordinari/registro">← Registro</a>
        ${nuovo ? '<button class="btn" data-salva-nuovo data-scrive title="Salva e prepara subito un\'altra riga">💾 Salva e nuova</button>' : ''}
        <button class="btn primary" data-salva data-scrive>💾 Salva</button>
      </div>
    </div>

    <div class="banner warn" data-avviso-doppione hidden><div class="bi">⚠️</div><div></div></div>

    <div class="card"><div class="card-h">Dati dello straordinario</div><div class="card-b str-form">
      <div class="form-row">
        <div class="field">
          <label for="f-dipendente">Dipendente *</label>
          <select id="f-dipendente">
            <option value="">— scegli —</option>
            ${attivi.map(a => `<option value="${esc(a.id)}">${esc(nominativo(a))}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="f-data">Giorno *</label>
          <input type="date" id="f-data">
          <div class="hint" data-giorno></div>
        </div>
      </div>

      <div class="field">
        <label>Tipo</label>
        <div class="str-tipi" role="radiogroup" aria-label="Tipo di straordinario">
          ${TIPI.map(t => `<button type="button" class="str-tipo" data-tipo="${t.id}" role="radio" aria-checked="false"
            title="${esc(t.descrizione)}"><span>${t.emoji}</span>${esc(t.label)}</button>`).join('')}
        </div>
        <div class="hint" data-tipo-desc></div>
      </div>

      <div class="form-row three">
        <div class="field">
          <label for="f-dalle">Dalle</label>
          <input type="text" id="f-dalle" class="ora">
        </div>
        <div class="field">
          <label for="f-alle">Alle</label>
          <input type="text" id="f-alle" class="ora">
        </div>
        <div class="field">
          <label for="f-ore">Ore conteggiate *</label>
          <input type="text" id="f-ore" inputmode="decimal" placeholder="es. 2,5">
          <div class="hint" data-ore-hint>Si calcolano dagli orari; correggile se avete concordato altro.</div>
        </div>
      </div>

      <div class="form-row">
        <div class="field">
          <label for="f-causale">Causale</label>
          <input type="text" id="f-causale" list="str-causali" placeholder="perché sono state chieste queste ore">
          <datalist id="str-causali">${ctx.imp.causali.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
        </div>
        <div class="field">
          <label for="f-servizio">Servizio / mezzo</label>
          <input type="text" id="f-servizio" placeholder="es. GE 12, trasporto Milano, assistenza stadio">
        </div>
      </div>

      <div class="field">
        <label for="f-note">Note</label>
        <textarea id="f-note" rows="2" placeholder="dettagli utili a fine mese: accordi presi, autorizzazioni, chi è stato sostituito…"></textarea>
      </div>

      ${nuovo ? '' : `<div class="str-meta muted small" data-meta></div>`}
    </div></div>

    ${nuovo || !puoEliminare(ctx, rec) ? '' : `<div class="str-elimina" data-scrive>
      <button class="btn danger ghost" data-elimina>🗑️ Elimina questa riga</button>
      <span class="muted small">Le ore già registrate si eliminano solo se erano sbagliate: qui si scrive ciò che è stato fatto.</span>
    </div>`}
  </div>`);
  view.appendChild(editor);

  const campi = {
    dipendente: editor.querySelector('#f-dipendente'),
    data: editor.querySelector('#f-data'),
    dalle: editor.querySelector('#f-dalle'),
    alle: editor.querySelector('#f-alle'),
    ore: editor.querySelector('#f-ore'),
    causale: editor.querySelector('#f-causale'),
    servizio: editor.querySelector('#f-servizio'),
    note: editor.querySelector('#f-note'),
  };

  collegaOrologio(campi.dalle, { onCambio: () => { proponiOre(); modificato(); } });
  collegaOrologio(campi.alle, { onCambio: () => { proponiOre(); modificato(); } });

  // Le ore le propone il calcolo degli orari, ma smette di farlo appena
  // qualcuno le scrive a mano: un rientro di 50 minuti conteggiato come 1h
  // concordata non deve tornare a 0,83 solo perché si è corretto un orario.
  let oreAMano = false;
  function proponiOre() {
    if (oreAMano) return;
    const d = durataOre(campi.dalle.value, campi.alle.value);
    if (d === null) return;
    campi.ore.value = String(d).replace('.', ',');
    aggiornaHintOre();
  }
  function aggiornaHintOre() {
    const ore = parseOre(campi.ore.value);
    const hint = editor.querySelector('[data-ore-hint]');
    const d = durataOre(campi.dalle.value, campi.alle.value);
    // Testo scritto ma non leggibile («7:75», «abc»): lo si dice subito,
    // invece di ripresentare il suggerimento come se il campo fosse vuoto.
    if (ore === null && campi.ore.value.trim()) {
      hint.textContent = ORE_NON_VALIDE;
      hint.classList.add('avviso');
      return;
    }
    if (ore === null) { hint.textContent = 'Si calcolano dagli orari; correggile se avete concordato altro.'; hint.classList.remove('avviso'); return; }
    const segno = tipoDi(rec.tipo).segno;
    const parti = [`Conteggiate ${fmtOre(ore)}${segno < 0 ? ' in meno (recupero)' : ''}.`];
    // Inizio e fine uguali: 0 ore (vedi durataOre). Lo si segnala, perché
    // di solito è un orario sbagliato; un turno di 24 ore si scrive a mano
    // (e allora, con le ore già scritte, non c'è niente da segnalare).
    const coincidono = d === 0 && !ore;
    if (coincidono) parti.push('Inizio e fine coincidono: correggi gli orari (per un turno di 24 ore scrivi le ore a mano).');
    else if (d !== null && d !== 0 && Math.abs(d - ore) > 0.01) parti.push(`Gli orari indicati ne farebbero ${fmtOre(d)}.`);
    hint.textContent = parti.join(' ');
    hint.classList.toggle('avviso', coincidono);
  }

  // ---------- tipo (pulsanti invece di una tendina: sono tre e la
  // scelta cambia il segno delle ore, quindi deve vedersi) ----------
  function scegliTipo(idTipo, daUtente) {
    rec.tipo = idTipo;
    editor.querySelectorAll('.str-tipo').forEach(b => {
      const sel = b.dataset.tipo === idTipo;
      b.classList.toggle('sel', sel);
      b.setAttribute('aria-checked', sel ? 'true' : 'false');
    });
    editor.querySelector('[data-tipo-desc]').textContent = tipoDi(idTipo).descrizione;
    aggiornaHintOre();
    if (daUtente) modificato();
  }
  editor.querySelectorAll('.str-tipo').forEach(b =>
    b.addEventListener('click', () => scegliTipo(b.dataset.tipo, true)));

  // ---------- riempimento dai dati ----------
  function riempi() {
    campi.dipendente.value = rec.dipendente_id || '';
    campi.data.value = rec.data || '';
    campi.dalle.value = String(rec.dalle || '').slice(0, 5);
    campi.alle.value = String(rec.alle || '').slice(0, 5);
    campi.ore.value = rec.ore === null || rec.ore === undefined ? '' : String(rec.ore).replace('.', ',');
    campi.causale.value = rec.causale || '';
    campi.servizio.value = rec.servizio || '';
    campi.note.value = rec.note || '';
    scegliTipo(rec.tipo || 'straordinario', false);
    aggiornaGiorno();
    if (!nuovo) {
      editor.querySelector('[data-meta]').textContent =
        `Registrata il ${new Date(rec.created_at).toLocaleString('it-IT')}` +
        (rec.updated_at && rec.updated_at !== rec.created_at
          ? ` · ultima modifica ${new Date(rec.updated_at).toLocaleString('it-IT')}` : '');
    }
  }

  function aggiornaGiorno() {
    const hint = editor.querySelector('[data-giorno]');
    if (!campi.data.value) { hint.textContent = ''; hint.classList.remove('avviso'); return; }
    const d = new Date(campi.data.value + 'T00:00:00');
    const nomeFesta = festa(campi.data.value);
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    const futuro = campi.data.value > todayISO();
    hint.textContent = fmtGiorno(campi.data.value) +
      (nomeFesta ? ' · festivo: ' + nomeFesta : weekend ? ' · sabato/domenica' : '') +
      (futuro ? ' · data futura' : '');
    hint.classList.toggle('avviso', futuro);
  }
  // ---------- avviso doppioni ----------
  async function controllaDoppioni() {
    const banner = editor.querySelector('[data-avviso-doppione]');
    const testo = banner.querySelector('div:last-child');
    if (!campi.dipendente.value || !campi.data.value) { banner.hidden = true; return; }
    try {
      stessoGiorno = (await straordinari.listDipendente(campi.dipendente.value, { da: campi.data.value, al: campi.data.value }))
        .filter(r => r.id !== rec.id);
    } catch { stessoGiorno = []; }          // l'avviso è un aiuto, non deve bloccare il salvataggio
    if (!stessoGiorno.length) { banner.hidden = true; return; }
    const dettaglio = stessoGiorno.map(r => `${fmtOre(r.ore)} (${tipoDi(r.tipo).label.toLowerCase()})`).join(', ');
    testo.innerHTML = `<b>Per questo dipendente c'è già una riga in questo giorno</b>
      <div class="small">${esc(dettaglio)}. Se sono ore diverse va bene così; se è la stessa serata,
      correggi quella esistente invece di aggiungerne un'altra.</div>`;
    banner.hidden = false;
  }

  // ---------- eventi ----------
  campi.dipendente.addEventListener('change', () => { controllaDoppioni(); modificato(); });
  campi.data.addEventListener('change', () => { aggiornaGiorno(); controllaDoppioni(); modificato(); });
  campi.ore.addEventListener('input', () => { oreAMano = true; aggiornaHintOre(); modificato(); });
  for (const c of [campi.causale, campi.servizio, campi.note]) {
    c.addEventListener('input', modificato);
  }

  // ---------- salvataggio ----------
  function raccogli() {
    const a = ctx.dipendenti.find(x => x.id === campi.dipendente.value);
    return {
      ...rec,
      dipendente_id: campi.dipendente.value || null,
      dipendente_nome: a ? nominativo(a) : rec.dipendente_nome,
      data: campi.data.value || null,
      dalle: campi.dalle.value || null,
      alle: campi.alle.value || null,
      ore: parseOre(campi.ore.value),
      tipo: rec.tipo,
      causale: campi.causale.value,
      servizio: campi.servizio.value,
      note: campi.note.value,
    };
  }

  // Guardia contro il doppio invio (29/11/2026): un doppio clic su «Salva»
  // (o «Salva e nuova») durante la scrittura registrava la stessa riga due
  // volte. Come in formazione: flag + pulsanti spenti finché il server non
  // risponde, riaccesi se il salvataggio non riesce.
  let salvataggioInCorso = false;
  const pulsantiSalva = () => editor.querySelectorAll('[data-salva], [data-salva-nuovo]');
  const bloccaSalva = (si) => pulsantiSalva().forEach(b => { b.disabled = si; });

  async function salva({ poiNuova } = {}) {
    if (salvataggioInCorso) return;
    const da = raccogli();
    if (!da.dipendente_id) { toast('Scegli il dipendente', 'err'); campi.dipendente.focus(); return; }
    if (!da.data) { toast('Indica il giorno', 'err'); campi.data.focus(); return; }
    if (da.ore === null && campi.ore.value.trim()) { toast(ORE_NON_VALIDE, 'err'); campi.ore.focus(); return; }
    if (!da.ore || da.ore <= 0) { toast('Indica quante ore', 'err'); campi.ore.focus(); return; }
    if (da.ore > 24) { toast('Le ore di una singola riga non possono superare 24', 'err'); campi.ore.focus(); return; }

    let salvata;
    salvataggioInCorso = true;
    bloccaSalva(true);
    try { salvata = await straordinari.save(da); }
    catch (e) { toast('Salvataggio non riuscito: ' + e.message, 'err'); return; }
    finally {
      // Riaccesi sempre a scrittura finita: dopo un errore per riprovare, dopo
      // «Salva e nuova» perché si resta sulla pagina con un modulo nuovo.
      salvataggioInCorso = false;
      bloccaSalva(false);
    }

    sporco = false;
    toast(nuovo ? 'Straordinario registrato' : 'Modifiche salvate', 'ok');
    // Il registro si apre sul mese della riga appena salvata, non su quello
    // che era selezionato prima: registrando il 2 del mese uno straordinario
    // del 31 precedente, tornare indietro e non trovarlo sembrerebbe una
    // riga persa.
    ctx.stato.mese = meseDi(salvata.data);

    if (poiNuova) {
      // "Salva e nuova" tiene giorno e tipo (si registra una serata alla
      // volta, di solito con più dipendenti coinvolti) e azzera il resto.
      rec = { ...bozza(), data: salvata.data, tipo: salvata.tipo };
      oreAMano = false;
      riempi();
      campi.dipendente.focus();
      controllaDoppioni();
      return;
    }
    // Prima di cambiare pagina da codice si smonta la sorveglianza: altrimenti
    // la navigazione viene scambiata per un "indietro" e riporta qui (vedi
    // smettiDiSorvegliare in js/lib/uscita.js).
    smettiDiSorvegliare();
    ctx.go('#/straordinari/registro');
  }

  editor.querySelector('[data-salva]').addEventListener('click', () => salva());
  editor.querySelector('[data-salva-nuovo]')?.addEventListener('click', () => salva({ poiNuova: true }));
  editor.querySelector('[data-elimina]')?.addEventListener('click', async () => {
    if (!await confirmDialog('Eliminare definitivamente questa riga?', { danger: true, okLabel: 'Elimina' })) return;
    try { await straordinari.remove(rec.id); }
    catch (e) { toast('Eliminazione non riuscita: ' + e.message, 'err'); return; }
    sporco = false;
    toast('Riga eliminata', 'ok');
    // Prima di cambiare pagina da codice si smonta la sorveglianza: altrimenti
    // la navigazione viene scambiata per un "indietro" e riporta qui (vedi
    // smettiDiSorvegliare in js/lib/uscita.js).
    smettiDiSorvegliare();
    ctx.go('#/straordinari/registro');
  });

  riempi();
  // In sola visualizzazione la riga si legge e basta: campi e pulsanti del
  // tipo spenti (il quadrante degli orari non si apre su un campo
  // disabilitato), e niente avviso doppioni, che invita a correggere.
  if (ctx.solaLettura) {
    editor.querySelectorAll('.str-form input, .str-form select, .str-form textarea, .str-tipo')
      .forEach(c => { c.disabled = true; });
    return;
  }
  controllaDoppioni();
  if (nuovo) campi.dipendente.focus();
  sorvegliaUscita(editor, () => sporco);
}

// Riga nuova: il giorno è oggi, perché in centrale si registra a fine turno —
// la data che altrimenti si ridigita venti volte al mese sempre uguale.
function bozza() {
  return {
    dipendente_id: '',
    dipendente_nome: '',
    data: todayISO(),
    dalle: '', alle: '', ore: '',
    tipo: 'straordinario',
    causale: '', servizio: '',
    note: '',
  };
}
