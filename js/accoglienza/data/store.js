// ============================================================
//  DATA LAYER della sezione GESTIONE STURLINE
//  I permessi li fanno rispettare le RLS (supabase/patch-2026-12-09-
//  gestione-sturline.sql): qui non si ripete nessun controllo. Anche le
//  sovrapposizioni nella stessa stanza le ferma il database; qui si
//  traducono i suoi errori in parole.
// ============================================================
import { NON_ELIMINABILE } from '../../lib/ui.js';

const nowISO = () => new Date().toISOString();
async function sbClient() { const { getSupabase } = await import('../../lib/supabase.js'); return getSupabase(); }

async function tutteLeRighe(query) {
  const tutti = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await query(da, da + 999);
    if (error) throw error;
    tutti.push(...data);
    if (data.length < 1000) return tutti;
  }
}

// Gli errori del database detti come li capisce chi prenota.
function traduci(error) {
  const msg = String(error?.message || '');
  if (error?.code === '23P01' || msg.includes('sturline_pren_no_sovrapposte')) {
    return new Error('La stanza è già occupata in quei giorni: scegli un’altra stanza o cambia le date.');
  }
  if (msg.includes('è ferma')) return new Error('La stanza è ferma: non si può prenotare.');
  if (error?.code === '42P01' || msg.includes('sturline_')) {
    if (/does not exist|non esiste/.test(msg)) return new Error('Le tabelle della sezione non ci sono ancora: va eseguita la patch supabase/patch-2026-12-09-gestione-sturline.sql.');
  }
  return error instanceof Error ? error : new Error(msg || 'Errore sconosciuto');
}

const testo = (v) => String(v ?? '').trim() || null;

function rigaPrenotazione(rec) {
  return {
    stanza_id: rec.stanza_id || null,
    famiglia: String(rec.famiglia || '').trim(),
    telefono: testo(rec.telefono),
    persone: Math.min(20, Math.max(1, Math.round(Number(rec.persone) || 1))),
    paziente: testo(rec.paziente),
    reparto: testo(rec.reparto),
    arrivo: rec.arrivo,
    partenza: rec.partenza || null,
    stato: rec.stato || 'confermata',
    note: testo(rec.note),
  };
}

export const stanze = {
  async list() {
    const sb = await sbClient();
    const { data, error } = await sb.from('sturline_stanze').select('*')
      .order('ordine', { ascending: true }).order('id', { ascending: true });
    if (error) throw traduci(error);
    return data;
  },

  // Solo l'admin della sezione (lo dice la policy): letti, ferma, note.
  async save(s) {
    const sb = await sbClient();
    const letti = s.letti === '' || s.letti == null ? null : Math.round(Number(s.letti));
    if (letti != null && !(letti >= 0 && letti <= 20)) throw new Error('Numero di letti non valido.');
    const { data, error } = await sb.from('sturline_stanze')
      .update({ letti, ferma: !!s.ferma, note: testo(s.note), updated_at: nowISO() })
      .eq('id', s.id).select().maybeSingle();
    if (error) throw traduci(error);
    if (!data) throw new Error('Modifica non consentita: le stanze le cambia l’admin della sezione.');
    return data;
  },
};

export const prenotazioni = {
  async list() {
    const sb = await sbClient();
    return tutteLeRighe((da, a) => sb.from('sturline_prenotazioni').select('*')
      .order('arrivo', { ascending: true }).order('id', { ascending: true }).range(da, a))
      .catch(e => { throw traduci(e); });
  },

  async get(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from('sturline_prenotazioni').select('*').eq('id', id).maybeSingle();
    if (error) throw traduci(error);
    return data;
  },

  async save(rec) {
    const sb = await sbClient();
    const r = rigaPrenotazione(rec);
    if (!r.famiglia) throw new Error('Scrivi il nome della famiglia.');
    if (!r.arrivo) throw new Error('Indica il giorno di arrivo.');
    if (r.partenza && r.partenza <= r.arrivo) throw new Error('La partenza deve essere dopo l’arrivo.');
    if (!rec.id) {
      const { data, error } = await sb.from('sturline_prenotazioni').insert(r).select().single();
      if (error) throw traduci(error);
      return data;
    }
    let q = sb.from('sturline_prenotazioni').update({ ...r, updated_at: nowISO() }).eq('id', rec.id);
    if (rec.updated_at) q = q.eq('updated_at', rec.updated_at);
    const { data, error } = await q.select().maybeSingle();
    if (error) throw traduci(error);
    if (!data) throw new Error('La prenotazione è stata modificata o eliminata da un altro utente: ricarica la pagina.');
    return data;
  },

  async remove(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from('sturline_prenotazioni').delete().eq('id', id).select('id');
    if (error) throw traduci(error);
    if (!data?.length) throw new Error(NON_ELIMINABILE);
  },
};
