// ============================================================
//  DATA LAYER della GIORNATA del Direttore (tabella piano_direttore).
//  Ognuno vede solo il proprio piano: lo fanno rispettare le RLS
//  (patch-2026-12-16-giornata-direttore.sql), e l'autore lo scrive il
//  database con il default auth.uid(). Qui non si ripete nessun controllo.
// ============================================================
import { impegni } from './store.js';

const nowISO = () => new Date().toISOString();
async function sbClient() { const { getSupabase } = await import('../../lib/supabase.js'); return getSupabase(); }

// Quanto indietro si guarda per le cose rimaste da fare. Oltre due
// settimane un'attività non fatta non è «rimasta indietro»: è stata
// lasciata cadere, e ripresentarla ogni giorno sarebbe solo rumore.
export const GIORNI_ARRETRATI = 14;

function pulisci(testo) {
  const t = String(testo || '').trim();
  if (!t) throw new Error('Scrivi che cosa c’è da fare.');
  return t.slice(0, 500);
}

export const piano = {
  // Le attività di un giorno, nell'ordine scelto a mano.
  async delGiorno(giorno) {
    const sb = await sbClient();
    const { data, error } = await sb.from('piano_direttore').select('*')
      .eq('giorno', giorno)
      .order('ordine').order('created_at')
      .limit(1000);
    if (error) throw error;
    return data;
  },

  // Le attività non fatte dei giorni prima di `giorno`, fino a
  // GIORNI_ARRETRATI indietro: quelle da riportare avanti.
  async arretrate(giorno, da) {
    const sb = await sbClient();
    const { data, error } = await sb.from('piano_direttore').select('*')
      .eq('fatto', false).lt('giorno', giorno).gte('giorno', da)
      .order('giorno').order('ordine')
      .limit(1000);
    if (error) throw error;
    return data;
  },

  async aggiungi({ giorno, testo, impegno_id = null, ordine = 0 }) {
    const sb = await sbClient();
    const { data, error } = await sb.from('piano_direttore')
      .insert({ giorno, testo: pulisci(testo), impegno_id, ordine })
      .select().single();
    if (error) throw error;
    return data;
  },

  async modifica(id, campi) {
    const sb = await sbClient();
    const riga = { updated_at: nowISO() };
    if ('testo' in campi) riga.testo = pulisci(campi.testo);
    if ('giorno' in campi) riga.giorno = campi.giorno;
    if ('ordine' in campi) riga.ordine = campi.ordine;
    if ('fatto' in campi) {
      riga.fatto = !!campi.fatto;
      riga.fatto_il = campi.fatto ? nowISO() : null;
    }
    const { data, error } = await sb.from('piano_direttore').update(riga).eq('id', id).select().maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Attività non trovata: forse è stata eliminata da un’altra finestra. Ricarica la pagina.');
    return data;
  },

  // Riscrive l'ordine di un giorno intero dopo uno spostamento. Sono poche
  // righe e si toccano solo quelle che cambiano posto.
  async riordina(voci) {
    const cambiate = voci.map((v, i) => ({ v, i })).filter(({ v, i }) => v.ordine !== i);
    await Promise.all(cambiate.map(({ v, i }) => piano.modifica(v.id, { ordine: i }).then(agg => Object.assign(v, agg))));
  },

  async elimina(id) {
    const sb = await sbClient();
    const { error } = await sb.from('piano_direttore').delete().eq('id', id);
    if (error) throw error;
  },

  // Gli impegni aperti, per sceglierne qualcuno da mettere nella giornata.
  async impegniAperti() {
    return (await impegni.list()).filter(i => !i.fatto);
  },

  segnaImpegno: (id, fatto) => impegni.segna(id, fatto),
};
