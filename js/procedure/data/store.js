// ============================================================
//  DATA LAYER della sezione PROCEDURE
//  I permessi li fanno rispettare le RLS (supabase/patch-2026-11-28-
//  procedure.sql): qui non si ripete nessun controllo. L'autore e la data
//  di creazione li scrive il database, non questo file.
// ============================================================

const nowISO = () => new Date().toISOString();
async function sbClient() { const { getSupabase } = await import('../../lib/supabase.js'); return getSupabase(); }

const TABELLA = 'procedure_operative';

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
// sistema non partono mai dal browser.
function riga(rec) {
  return {
    titolo: String(rec.titolo || '').trim(),
    categoria: String(rec.categoria || '').trim() || 'Altro',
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
    return tutteLeRighe((da, a) => sb.from(TABELLA).select('*')
      .order('categoria', { ascending: true }).order('titolo', { ascending: true }).order('id', { ascending: true }).range(da, a));
  },

  async get(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from(TABELLA).select('*').eq('id', id).single();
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
      const { data, error } = await sb.from(TABELLA).insert(r).select().single();
      if (error) throw error;
      return data;
    }
    let q = sb.from(TABELLA).update({ ...r, updated_at: nowISO() }).eq('id', rec.id);
    if (rec.updated_at) q = q.eq('updated_at', rec.updated_at);
    const { data, error } = await q.select().maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La procedura è stata modificata o eliminata da un altro utente: ricarica la pagina.');
    return data;
  },

  async remove(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from(TABELLA).delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Eliminazione non consentita: solo un admin della sezione può eliminare una procedura.');
  },
};

// I passi sono scritti uno per riga; chi li incolla da un documento spesso
// porta con sé la numerazione («1.», «2)», «- »): si toglie, la pagina
// numera da sola.
export function elencoPassi(passi) {
  return String(passi || '').split('\n')
    .map(r => r.trim().replace(/^(?:\d{1,3}\s*[.)\-:]|[-–•*])\s*/, '').trim())
    .filter(Boolean);
}

// Una riga per documento; se contiene un indirizzo web, diventa un link.
export function elencoRighe(t) {
  return String(t || '').split('\n').map(r => r.trim()).filter(Boolean);
}

export const CATEGORIE_SUGGERITE = [
  'Amministrazione', 'Acquisti', 'Contabilità', 'Personale', 'Volontari',
  'Mezzi', 'Sicurezza', 'Privacy', 'Formazione', 'Servizi', 'Altro',
];
