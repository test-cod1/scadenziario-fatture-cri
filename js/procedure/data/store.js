// ============================================================
//  DATA LAYER della sezione PROCEDURE
//  I permessi li fanno rispettare le RLS (supabase/patch-2026-11-28-
//  procedure.sql e patch-2026-11-28-procedure-card.sql): qui non si ripete
//  nessun controllo. L'autore e la data di creazione li scrive il
//  database, non questo file.
//
//  Due tabelle:
//    procedure_cartelle   le card della sezione, che possono contenere
//                         sottocard (genitore_id) e procedure;
//    procedure_operative  le procedure: ognuna sta in una card ed è una
//                         to do list, con i passi spuntati in passi_fatti.
// ============================================================

const nowISO = () => new Date().toISOString();
async function sbClient() { const { getSupabase } = await import('../../lib/supabase.js'); return getSupabase(); }

const PROCEDURE = 'procedure_operative';
const CARTELLE = 'procedure_cartelle';

// PostgREST tronca ogni risposta a 1000 righe: si legge a blocchi.
async function tutteLeRighe(query) {
  const tutti = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await query(da, da + 999);
    if (error) throw error;
    tutti.push(...data);
    if (data.length < 1000) return tutti;
  }
}

const testo = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim() || null;

// Solo le colonne che la pagina può scrivere: id, autore e date di
// sistema non partono mai dal browser. I passi spuntati si scrivono solo
// da segna()/azzera(), non dal modulo.
function riga(rec) {
  return {
    titolo: String(rec.titolo || '').trim(),
    cartella_id: rec.cartella_id || null,
    scopo: testo(rec.scopo),
    passi: testo(rec.passi),
    responsabile: testo(rec.responsabile),
    documenti: testo(rec.documenti),
    note: testo(rec.note),
  };
}

export const procedure = {
  async list() {
    const sb = await sbClient();
    return tutteLeRighe((da, a) => sb.from(PROCEDURE).select('*')
      .order('titolo', { ascending: true }).order('id', { ascending: true }).range(da, a));
  },

  // maybeSingle: una procedura eliminata torna null (la pagina dice «non
  // trovata») invece dell'errore «Cannot coerce the result…».
  async get(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from(PROCEDURE).select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },

  // `updated_at` della riga aperta: se nel frattempo l'ha cambiata un
  // collega, l'aggiornamento non trova nulla e si avvisa invece di
  // sovrascrivere (come nelle scadenze e nelle fatture).
  async save(rec) {
    const sb = await sbClient();
    const r = riga(rec);
    if (!r.titolo) throw new Error('Dai un titolo alla procedura.');
    if (!rec.id) {
      const { data, error } = await sb.from(PROCEDURE).insert(r).select().single();
      if (error) throw error;
      return data;
    }
    let q = sb.from(PROCEDURE).update({ ...r, updated_at: nowISO() }).eq('id', rec.id);
    if (rec.updated_at) q = q.eq('updated_at', rec.updated_at);
    const { data, error } = await q.select().maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La procedura è stata modificata o eliminata da un altro utente: ricarica la pagina.');
    return data;
  },

  // Spunta (o toglie la spunta a) il passo in posizione `indice`, che deve
  // avere ancora il testo `passo`. Vedi segnaPasso() qui sotto.
  async segna(id, indice, passo, fatto, chi) {
    return segnaPasso(await sbClient(), id, indice, passo, fatto, chi);
  },

  // Toglie tutte le spunte: la procedura ricomincia da capo.
  async azzera(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from(PROCEDURE).update({ passi_fatti: [] }).eq('id', id).select().single();
    if (error) throw error;
    return data;
  },

  async remove(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from(PROCEDURE).delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Eliminazione non consentita: solo un admin della sezione può eliminare una procedura.');
  },
};

// La spunta, senza patch al database: si legge la riga, si calcola il nuovo
// elenco e si scrive SOLO SE passi_fatti è ancora quello letto (confronto
// sul valore jsonb). Se nel frattempo un collega ha spuntato un altro passo
// l'aggiornamento non trova la riga: si rilegge e si riprova, qualche volta.
// Così due spunte nello stesso istante non si perdono. updated_at non si
// tocca: dice quando è cambiato il testo della procedura, non quando è stata
// fatta. Esportata (col client passato da fuori) perché la provano i test.
export async function segnaPasso(sb, id, indice, passo, fatto, chi, tentativi = 5) {
  const leggi = async () => {
    const { data, error } = await sb.from(PROCEDURE).select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La procedura è stata eliminata da un altro utente: ricarica la pagina.');
    return data;
  };
  let attuale = await leggi();
  for (let t = 0; t < tentativi; t++) {
    const letti = attuale.passi_fatti || [];
    const passi_fatti = conSpunta(attuale, indice, passo, fatto, { il: nowISO(), da: chi || null });
    const { data, error } = await sb.from(PROCEDURE).update({ passi_fatti })
      .eq('id', id).eq('passi_fatti', JSON.stringify(letti)).select().maybeSingle();
    if (error) throw error;
    if (data) return data;
    // Nessuna riga aggiornata: o un collega ha cambiato le spunte (si
    // riprova sul valore nuovo), o la riga non è scrivibile (RLS).
    const dopo = await leggi();
    if (JSON.stringify(dopo.passi_fatti || []) === JSON.stringify(letti)) {
      throw new Error('Spunta non consentita: in sola visualizzazione non si possono segnare i passaggi.');
    }
    attuale = dopo;
  }
  throw new Error('Troppe modifiche contemporanee alle spunte: ricarica la pagina e riprova.');
}

export const cartelle = {
  async list() {
    const sb = await sbClient();
    return tutteLeRighe((da, a) => sb.from(CARTELLE).select('*')
      .order('ordine', { ascending: true }).order('nome', { ascending: true }).range(da, a));
  },

  async save(rec) {
    const sb = await sbClient();
    const r = {
      nome: String(rec.nome || '').trim(),
      genitore_id: rec.genitore_id || null,
      colore: /^#[0-9a-f]{6}$/i.test(rec.colore || '') ? rec.colore : COLORI_CARD[0],
      ordine: Math.round(Number(rec.ordine) || 0),
    };
    if (!r.nome) throw new Error('Dai un nome alla card.');
    if (!rec.id) {
      const { data, error } = await sb.from(CARTELLE).insert(r).select().single();
      if (error) throw error;
      return data;
    }
    const { data, error } = await sb.from(CARTELLE).update({ ...r, updated_at: nowISO() }).eq('id', rec.id).select().maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La card è stata eliminata da un altro utente: ricarica la pagina.');
    return data;
  },

  async remove(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from(CARTELLE).delete().eq('id', id).select('id');
    if (error) {
      // 23503: la card contiene ancora sottocard o procedure.
      if (error.code === '23503') throw new Error('La card non è vuota: sposta o elimina prima le sottocard e le procedure che contiene.');
      throw error;
    }
    if (!data?.length) throw new Error('Eliminazione non consentita: solo un admin della sezione può eliminare una card.');
  },
};

// I colori proposti per le card: scuri, come quelli della home, perché il
// testo è bianco. Il rosso resta allo scadenziario.
export const COLORI_CARD = ['#86198f', '#1e40af', '#0f766e', '#92400e', '#374151', '#5b21b6', '#0e7490', '#3f6212'];

// ---------- Funzioni pure (le usano le viste e le prove) ----------

// I passi sono scritti uno per riga; chi li incolla da un documento spesso
// porta con sé la numerazione («1.», «2)», «- »): si toglie, la pagina
// numera da sola.
export function elencoPassi(passi) {
  return String(passi || '').split('\n')
    .map(r => r.trim().replace(/^(?:\d{1,3}\s*[.)\-:]|[-–•*])\s*/, '').trim())
    .filter(Boolean);
}

// Una riga per documento.
export function elencoRighe(t) {
  return String(t || '').split('\n').map(r => r.trim()).filter(Boolean);
}

// La spunta del passo in posizione i (0 = il primo), o null. Una spunta è
// legata a posizione E testo ({ passo, n }): due passaggi con lo stesso
// testo si spuntano uno per volta, e se il passo viene riscritto la spunta
// vecchia non conta più. Le spunte salvate prima (solo { passo }, senza n)
// valgono ancora, per il primo passo con quel testo.
export function spuntaDi(passi, fatti, i) {
  const t = passi[i];
  if (t === undefined) return null;
  const esatta = fatti.find(f => f && f.n === i && f.passo === t);
  if (esatta) return esatta;
  if (passi.indexOf(t) !== i) return null;
  return fatti.find(f => f && f.n == null && f.passo === t) || null;
}

// Il nuovo passi_fatti dopo aver spuntato (o tolto la spunta a) il passo i.
// `passo` è il testo che la pagina mostrava: se nel frattempo la procedura
// è stata riscritta e in quella posizione c'è un altro testo, ci si ferma
// invece di spuntare la cosa sbagliata.
export function conSpunta(p, i, passo, fatto, { il, da = null } = {}) {
  const passi = elencoPassi(p?.passi);
  if (passi[i] !== passo) throw new Error('Il testo della procedura è cambiato: ricarica la pagina.');
  const fatti = p?.passi_fatti || [];
  const vecchia = spuntaDi(passi, fatti, i);
  const altri = fatti.filter(f => f !== vecchia);
  return fatto ? [...altri, { passo, n: i, il, da }] : altri;
}

// A che punto è la to do list.
export function avanzamento(p) {
  const passi = elencoPassi(p?.passi);
  const fatti = p?.passi_fatti || [];
  const voci = passi.map((t, i) => ({ passo: t, fatto: spuntaDi(passi, fatti, i) }));
  const n = voci.filter(v => v.fatto).length;
  return { voci, fatti: n, totale: passi.length, completa: passi.length > 0 && n === passi.length };
}

// Le card figlie dirette di una card (o le principali, con null).
export function figlie(tutte, genitoreId) {
  return tutte.filter(c => (c.genitore_id || null) === (genitoreId || null))
    .sort((a, b) => (a.ordine - b.ordine) || String(a.nome).localeCompare(String(b.nome), 'it'));
}

// Il percorso dalla card principale fino a questa (per le briciole di pane).
export function percorso(tutte, id) {
  const perId = new Map(tutte.map(c => [c.id, c]));
  const out = [];
  for (let c = perId.get(id); c && out.length < 20; c = perId.get(c.genitore_id)) out.unshift(c);
  return out;
}

// Tutte le card in ordine d'albero, con la profondità: per la tendina
// «In quale card» del modulo.
export function alberoPiatto(tutte) {
  const out = [];
  const visita = (genitore, livello) => {
    for (const c of figlie(tutte, genitore)) {
      out.push({ ...c, livello });
      if (livello < 20) visita(c.id, livello + 1);
    }
  };
  visita(null, 0);
  return out;
}

// La card e tutte quelle che contiene, a qualunque profondità.
export function discendenti(tutte, id) {
  const out = new Set([id]);
  let crescita = true;
  while (crescita) {
    crescita = false;
    for (const c of tutte) if (c.genitore_id && out.has(c.genitore_id) && !out.has(c.id)) { out.add(c.id); crescita = true; }
  }
  return out;
}
