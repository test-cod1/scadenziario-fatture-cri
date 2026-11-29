// ============================================================
//  DATA LAYER della sezione SCADENZE
//  I permessi li fanno rispettare le RLS (supabase/patch-2026-10-19-
//  scadenze.sql): qui non si ripete nessun controllo. L'autore lo scrive
//  il database, non questo file.
// ============================================================
import { successiva, giornoBaseDi } from '../calc.js';

// Giorno di partenza di una ricorrenza, letto risalendo la catena delle
// scadenze precedenti. Serve solo se la data è l'ultimo giorno di un mese
// corto (28, 29, 30): altrimenti il giorno non è mai stato accorciato.
async function giornoBaseCatena(sb, s) {
  const iso = s?.data_scadenza;
  if (!iso || !s.precedente_id) return null;
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7), g = +iso.slice(8, 10);
  if (g >= 31 || g !== new Date(y, m, 0).getDate()) return null;
  const catena = [s];
  let cur = s;
  for (let passi = 0; passi < 60 && cur.precedente_id; passi++) {
    const { data } = await sb.from('scadenze').select('id, data_scadenza, precedente_id').eq('id', cur.precedente_id).maybeSingle();
    if (!data) break;
    catena.push(data);
    cur = data;
  }
  return giornoBaseDi(s, catena);
}

const nowISO = () => new Date().toISOString();
async function sbClient() { const { getSupabase } = await import('../../lib/supabase.js'); return getSupabase(); }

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

// Solo le colonne che la pagina può scrivere: id, autore e date di
// sistema non partono mai dal browser.
function riga(rec) {
  const importo = rec.importo === '' || rec.importo == null ? null : Number(rec.importo);
  return {
    titolo: String(rec.titolo || '').trim(),
    categoria: String(rec.categoria || '').trim() || 'Altro',
    data_scadenza: rec.data_scadenza,
    ricorrenza: rec.ricorrenza || 'nessuna',
    preavviso_giorni: Math.min(365, Math.max(0, Math.round(Number(rec.preavviso_giorni) || 0))),
    riferimento: String(rec.riferimento || '').trim() || null,
    responsabile: String(rec.responsabile || '').trim() || null,
    importo: Number.isFinite(importo) ? importo : null,
    note: String(rec.note || '').trim() || null,
    fatta: !!rec.fatta,
    fatta_il: rec.fatta ? (rec.fatta_il || nowISO()) : null,
    precedente_id: rec.precedente_id || null,
  };
}

export const scadenze = {
  async list() {
    const sb = await sbClient();
    return tutteLeRighe((da, a) => sb.from('scadenze').select('*')
      .order('data_scadenza', { ascending: true }).order('id', { ascending: true }).range(da, a));
  },

  async get(id) {
    const sb = await sbClient();
    // maybeSingle: una scadenza eliminata (o un indirizzo sbagliato) torna
    // null e la scheda dice «non trovata», invece di un errore tecnico.
    const { data, error } = await sb.from('scadenze').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },

  // `updated_at` della riga aperta: se nel frattempo l'ha cambiata un
  // collega, l'aggiornamento non trova nulla e si avvisa invece di
  // sovrascrivere (come negli impegni e nelle fatture).
  async save(rec) {
    const sb = await sbClient();
    const r = riga(rec);
    if (!r.titolo) throw new Error('Scrivi che cosa scade.');
    if (!r.data_scadenza) throw new Error('Indica la data di scadenza.');
    if (!rec.id) {
      const { data, error } = await sb.from('scadenze').insert(r).select().single();
      if (error) throw error;
      return data;
    }
    let q = sb.from('scadenze').update({ ...r, updated_at: nowISO() }).eq('id', rec.id);
    if (rec.updated_at) q = q.eq('updated_at', rec.updated_at);
    const { data, error } = await q.select().maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La scadenza è stata modificata o eliminata da un altro utente: ricarica la pagina.');
    return data;
  },

  // Segna fatta (o da fare). Per una ricorrente segnata fatta nasce anche
  // la successiva; ritorna { aggiornata, nuova, creata } così l'elenco si
  // aggiorna e il pulsante "Annulla" sa cosa togliere: `creata` è vero solo
  // se la successiva è nata in questa chiamata. Una già esistente e riusata
  // può essere stata modificata da un collega: l'Annulla non la cancella.
  async segna(s, fatta) {
    const sb = await sbClient();
    const { data: aggiornata, error } = await sb.from('scadenze')
      .update({ fatta, fatta_il: fatta ? nowISO() : null, updated_at: nowISO() })
      .eq('id', s.id).select().single();
    if (error) throw error;
    let nuova = null, creata = false;
    if (fatta) {
      // Una mensile partita dal 31 e passata da febbraio vale il 28: la
      // successiva deve tornare al 31, non restare al 28 per sempre. Il giorno
      // di partenza è quello della prima scadenza della catena, che si legge
      // risalendo precedente_id (solo quando la data è un fine mese accorciato).
      const prossima = successiva(aggiornata, await giornoBaseCatena(sb, aggiornata));
      if (prossima) {
        // Una successiva già nata (fatta → annullata → rifatta) non si duplica.
        const { data: gia } = await sb.from('scadenze').select('*').eq('precedente_id', s.id).limit(1);
        if (gia?.length) nuova = gia[0];
        else {
          const { data, error: e2 } = await sb.from('scadenze').insert(riga(prossima)).select().single();
          if (e2) throw e2;
          nuova = data;
          creata = true;
        }
      }
    }
    return { aggiornata, nuova, creata };
  },

  async remove(id) {
    const sb = await sbClient();
    const { data, error } = await sb.from('scadenze').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Eliminazione non consentita: solo un admin della sezione può eliminare una scadenza.');
  },
};
