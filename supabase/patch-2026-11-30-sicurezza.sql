-- ============================================================
--  PATCH — Cancellazioni, autori e registro dei pagamenti (30/11/2026)
--  Da eseguire nell'SQL Editor di Supabase del portale, dopo
--  patch-2026-11-15-revisione-esterna.sql (mai eseguita fino al 30/11) e
--  patch-2026-11-29-trasporti-cancellazione.sql. È idempotente: si può
--  rieseguire senza danni.
--
--  Tre correzioni, tutte dello stesso tipo: una regola che l'app rispetta
--  da sola ma che il database non imponeva, quindi aggirabile con una
--  chiamata diretta alle API.
--
--  1. CANCELLARE. Nove tabelle avevano una sola policy "for all" con
--     accede_a(...): l'operatore poteva anche eliminare, definitivamente,
--     righe scritte da altri. Ora:
--       - impostazioni di trasporti, assistenze, formazione (una riga di
--         configurazione): solo lettura, inserimento e modifica. L'app le
--         salva con un upsert, che è un INSERT ... ON CONFLICT DO UPDATE:
--         servono entrambe le policy. Cancellarle non serve a nessuno.
--       - rubriche clienti (assistenze, formazione), dipendenti e righe
--         degli straordinari, impegni e idee del Direttore, movimenti di
--         Analisi: eliminare è dell'admin della sezione; chi ha inserito la
--         riga può toglierla da sé nei primi 15 minuti (un doppione, un
--         errore di battitura), come già per scadenze e procedure.
--     Fino a oggi il cestino di queste pagine era visibile a ogni operatore
--     ed era usato: la finestra dei 15 minuti copre gli errori appena fatti,
--     il resto passa dall'admin (o, per un dipendente che se ne va, dalla
--     disattivazione, che resta di tutti).
--     La finestra si misura su created_at, che da qui in poi scrive il
--     database e non cambia più (trigger on_<tabella>_creazione), e
--     sull'autore, che scrive il database (punto 2; per le idee autore_id,
--     dal trigger on_idee_autore che c'era già).
--
--  2. AUTORE. trg_forza_autore (created_by = chi è collegato, in INSERT;
--     invariato in UPDATE) copriva solo le tabelle delle fatture. Si estende
--     a tutte le tabelle in cui created_by lo manda il browser. Le scritture
--     con la service role (auth.uid() nullo: import, ripristini) restano
--     libere di indicare l'autore, come prima. Per i preventivi di trasporto
--     anche created_by_email, ricavata dal token di accesso.
--
--  3. REGISTRO DEI PAGAMENTI. I trigger del registro modifiche dello
--     scadenziario (log_modifiche, log_modifiche_attive) registrano solo
--     aggiunte e rimozioni di pagamenti, incassi e righe delle note di
--     credito, ma le policy permettevano anche di MODIFICARLI: un importo
--     cambiato non lasciava traccia lì. L'app non li modifica mai (si
--     rimuove e si aggiunge di nuovo), quindi l'UPDATE si toglie dalle
--     policy invece di insegnarlo ai trigger.
--
--  Le policy RESTRICTIVE del ruolo «lettore» (patch-2026-11-27-sola-
--  lettura.sql) restano sopra a queste e non cambiano.
-- ============================================================


-- ------------------------------------------------------------
--  2. Autore delle righe scritto dal database
-- ------------------------------------------------------------
-- Stessa funzione di patch-2026-10-18-stato-e-autori.sql, riscritta qui
-- identica perché la patch sia completa da sola.
create or replace function public.trg_forza_autore()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  else
    new.created_by := old.created_by;
  end if;
  return new;
end; $$;

do $$
declare t text;
begin
  foreach t in array array[
    'fatture','pagamenti','note_credito','fatture_attive','incassi','note_credito_attive',
    'ritenute_versamenti',
    'preventivi','preventivi_assistenze','clienti_assistenze',
    'preventivi_formazione','clienti_formazione','corsi_formazione','dati_fatturazione',
    'dipendenti_straordinari','straordinari',
    'impegni_direttore',
    'centri_costo','movimenti_analisi'
  ] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists on_%1$s_autore on public.%1$I', t);
    execute format('create trigger on_%1$s_autore before insert or update on public.%1$I
                    for each row execute procedure public.trg_forza_autore()', t);
  end loop;
end $$;

revoke all on function public.trg_forza_autore() from public, anon, authenticated;

-- I preventivi di trasporto hanno anche l'email dell'autore (serviva per
-- quelli importati dal vecchio gestionale, i cui autori non esistono qui):
-- per quelli nuovi la scrive il database, dal token.
create or replace function public.trg_preventivi_autore_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by_email := auth.jwt() ->> 'email'; end if;
  else
    new.created_by_email := old.created_by_email;
  end if;
  return new;
end; $$;

drop trigger if exists on_preventivi_autore_email on public.preventivi;
create trigger on_preventivi_autore_email before insert or update on public.preventivi
  for each row execute procedure public.trg_preventivi_autore_email();

revoke all on function public.trg_preventivi_autore_email() from public, anon, authenticated;


-- ------------------------------------------------------------
--  1a. Data di creazione scritta dal database (serve ai 15 minuti)
-- ------------------------------------------------------------
-- Come trg_scadenze_creazione, ma le scritture con la service role (import,
-- ripristini) possono ancora indicare una data: per loro non c'è nessuna
-- finestra di cancellazione da proteggere.
create or replace function public.trg_blocca_creazione()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_at := now(); end if;
  else
    new.created_at := old.created_at;
  end if;
  return new;
end; $$;

do $$
declare t text;
begin
  foreach t in array array[
    'clienti_assistenze','clienti_formazione',
    'dipendenti_straordinari','straordinari',
    'impegni_direttore','idee_direttore',
    'movimenti_analisi'
  ] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists on_%1$s_creazione on public.%1$I', t);
    execute format('create trigger on_%1$s_creazione before insert or update on public.%1$I
                    for each row execute procedure public.trg_blocca_creazione()', t);
  end loop;
end $$;

revoke all on function public.trg_blocca_creazione() from public, anon, authenticated;


-- ------------------------------------------------------------
--  1b. Impostazioni: leggere, inserire (primo salvataggio), modificare
-- ------------------------------------------------------------
drop policy if exists imp_trasf_write on public.impostazioni_trasferte;
drop policy if exists imp_trasf_insert on public.impostazioni_trasferte;
create policy imp_trasf_insert on public.impostazioni_trasferte for insert
  with check (public.accede_a('trasporti'));
drop policy if exists imp_trasf_update on public.impostazioni_trasferte;
create policy imp_trasf_update on public.impostazioni_trasferte for update
  using (public.accede_a('trasporti')) with check (public.accede_a('trasporti'));

drop policy if exists imp_ass_write on public.impostazioni_assistenze;
drop policy if exists imp_ass_insert on public.impostazioni_assistenze;
create policy imp_ass_insert on public.impostazioni_assistenze for insert
  with check (public.accede_a('assistenze'));
drop policy if exists imp_ass_update on public.impostazioni_assistenze;
create policy imp_ass_update on public.impostazioni_assistenze for update
  using (public.accede_a('assistenze')) with check (public.accede_a('assistenze'));

drop policy if exists imp_form_write on public.impostazioni_formazione;
drop policy if exists imp_form_insert on public.impostazioni_formazione;
create policy imp_form_insert on public.impostazioni_formazione for insert
  with check (public.accede_a('formazione'));
drop policy if exists imp_form_update on public.impostazioni_formazione;
create policy imp_form_update on public.impostazioni_formazione for update
  using (public.accede_a('formazione')) with check (public.accede_a('formazione'));


-- ------------------------------------------------------------
--  1c. Dati di lavoro: elimina l'admin, o l'autore nei primi 15 minuti
-- ------------------------------------------------------------
-- Rubrica clienti delle assistenze
drop policy if exists clienti_ass_write on public.clienti_assistenze;
drop policy if exists clienti_ass_insert on public.clienti_assistenze;
create policy clienti_ass_insert on public.clienti_assistenze for insert
  with check (public.accede_a('assistenze'));
drop policy if exists clienti_ass_update on public.clienti_assistenze;
create policy clienti_ass_update on public.clienti_assistenze for update
  using (public.accede_a('assistenze')) with check (public.accede_a('assistenze'));
drop policy if exists clienti_ass_delete on public.clienti_assistenze;
create policy clienti_ass_delete on public.clienti_assistenze for delete
  using (public.e_admin_sezione('assistenze')
         or (public.accede_a('assistenze') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- Rubrica clienti della formazione
drop policy if exists clienti_form_write on public.clienti_formazione;
drop policy if exists clienti_form_insert on public.clienti_formazione;
create policy clienti_form_insert on public.clienti_formazione for insert
  with check (public.accede_a('formazione'));
drop policy if exists clienti_form_update on public.clienti_formazione;
create policy clienti_form_update on public.clienti_formazione for update
  using (public.accede_a('formazione')) with check (public.accede_a('formazione'));
drop policy if exists clienti_form_delete on public.clienti_formazione;
create policy clienti_form_delete on public.clienti_formazione for delete
  using (public.e_admin_sezione('formazione')
         or (public.accede_a('formazione') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- Dipendenti degli straordinari (chi va via si disattiva: è un UPDATE)
drop policy if exists dipendenti_str_write on public.dipendenti_straordinari;
drop policy if exists dipendenti_str_insert on public.dipendenti_straordinari;
create policy dipendenti_str_insert on public.dipendenti_straordinari for insert
  with check (public.accede_a('straordinari'));
drop policy if exists dipendenti_str_update on public.dipendenti_straordinari;
create policy dipendenti_str_update on public.dipendenti_straordinari for update
  using (public.accede_a('straordinari')) with check (public.accede_a('straordinari'));
drop policy if exists dipendenti_str_delete on public.dipendenti_straordinari;
create policy dipendenti_str_delete on public.dipendenti_straordinari for delete
  using (public.e_admin_sezione('straordinari')
         or (public.accede_a('straordinari') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- Righe degli straordinari
drop policy if exists straord_write on public.straordinari;
drop policy if exists straord_insert on public.straordinari;
create policy straord_insert on public.straordinari for insert
  with check (public.accede_a('straordinari'));
drop policy if exists straord_update on public.straordinari;
create policy straord_update on public.straordinari for update
  using (public.accede_a('straordinari')) with check (public.accede_a('straordinari'));
drop policy if exists straord_delete on public.straordinari;
create policy straord_delete on public.straordinari for delete
  using (public.e_admin_sezione('straordinari')
         or (public.accede_a('straordinari') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- Impegni del Direttore
drop policy if exists impegni_dir_write on public.impegni_direttore;
drop policy if exists impegni_dir_insert on public.impegni_direttore;
create policy impegni_dir_insert on public.impegni_direttore for insert
  with check (public.accede_a('direttore'));
drop policy if exists impegni_dir_update on public.impegni_direttore;
create policy impegni_dir_update on public.impegni_direttore for update
  using (public.accede_a('direttore')) with check (public.accede_a('direttore'));
drop policy if exists impegni_dir_delete on public.impegni_direttore;
create policy impegni_dir_delete on public.impegni_direttore for delete
  using (public.e_admin_sezione('direttore')
         or (public.accede_a('direttore') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- Idee del Direttore: l'autore è autore_id (trigger on_idee_autore)
drop policy if exists idee_dir_write on public.idee_direttore;
drop policy if exists idee_dir_insert on public.idee_direttore;
create policy idee_dir_insert on public.idee_direttore for insert
  with check (public.accede_a('direttore'));
drop policy if exists idee_dir_update on public.idee_direttore;
create policy idee_dir_update on public.idee_direttore for update
  using (public.accede_a('direttore')) with check (public.accede_a('direttore'));
drop policy if exists idee_dir_delete on public.idee_direttore;
create policy idee_dir_delete on public.idee_direttore for delete
  using (public.e_admin_sezione('direttore')
         or (public.accede_a('direttore') and autore_id = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- Movimenti di Analisi
drop policy if exists movimenti_analisi_write on public.movimenti_analisi;
drop policy if exists movimenti_analisi_insert on public.movimenti_analisi;
create policy movimenti_analisi_insert on public.movimenti_analisi for insert to authenticated
  with check (public.accede_a('analisi'));
drop policy if exists movimenti_analisi_update on public.movimenti_analisi;
create policy movimenti_analisi_update on public.movimenti_analisi for update to authenticated
  using (public.accede_a('analisi')) with check (public.accede_a('analisi'));
drop policy if exists movimenti_analisi_delete on public.movimenti_analisi;
create policy movimenti_analisi_delete on public.movimenti_analisi for delete to authenticated
  using (public.e_admin_sezione('analisi')
         or (public.accede_a('analisi') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));


-- ------------------------------------------------------------
--  3. Pagamenti, incassi e righe delle note di credito: niente UPDATE
-- ------------------------------------------------------------
-- Si registrano e si rimuovono; per correggerne uno lo si rimuove e lo si
-- aggiunge di nuovo, e il registro modifiche vede entrambe le cose.
drop policy if exists pagamenti_update on public.pagamenti;

drop policy if exists note_credito_righe_write on public.note_credito_righe;
drop policy if exists note_credito_righe_insert on public.note_credito_righe;
create policy note_credito_righe_insert on public.note_credito_righe for insert
  with check (public.puo_scrivere());
drop policy if exists note_credito_righe_delete on public.note_credito_righe;
create policy note_credito_righe_delete on public.note_credito_righe for delete
  using (public.puo_scrivere());

drop policy if exists incassi_write on public.incassi;
drop policy if exists incassi_insert on public.incassi;
create policy incassi_insert on public.incassi for insert
  with check (public.puo_scrivere());
drop policy if exists incassi_delete on public.incassi;
create policy incassi_delete on public.incassi for delete
  using (public.puo_scrivere());

drop policy if exists note_credito_attive_righe_write on public.note_credito_attive_righe;
drop policy if exists note_credito_attive_righe_insert on public.note_credito_attive_righe;
create policy note_credito_attive_righe_insert on public.note_credito_attive_righe for insert
  with check (public.puo_scrivere());
drop policy if exists note_credito_attive_righe_delete on public.note_credito_attive_righe;
create policy note_credito_attive_righe_delete on public.note_credito_attive_righe for delete
  using (public.puo_scrivere());

-- ---------- 4. Codice di collegamento Telegram ----------
-- patch-2026-11-15-revisione-esterna.sql non era mai stata eseguita (al
-- 30/11 mancavano limiti_anonimi, telegram_aggiornamenti e
-- centri_costo.link_scade_il) e va eseguita PRIMA di questa. Contiene però
-- una versione di genera_codice_telegram più vecchia di quella del 27/11
-- (patch-2026-11-27-sola-lettura.sql), che lasciava generare il codice anche
-- a chi ha il Direttore in sola visualizzazione. Qui si rimette quella giusta.
create or replace function public.genera_codice_telegram()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_byte bytea := substr(uuid_send(gen_random_uuid()), 1, 6) || substr(uuid_send(gen_random_uuid()), 10, 4);
  v_codice text := '';
  i integer;
begin
  if not public.puo_modificare('direttore') then
    raise exception 'Non autorizzato: serve l''accesso in modifica alla sezione Direttore.';
  end if;
  for i in 0..9 loop
    v_codice := v_codice || substr(v_alfabeto, (get_byte(v_byte, i) % 32) + 1, 1);
  end loop;
  insert into public.telegram_collegamenti (utente_id, codice, codice_scade)
  values (auth.uid(), v_codice, now() + interval '15 minutes')
  on conflict (utente_id) do update set codice = excluded.codice, codice_scade = excluded.codice_scade;
  return v_codice;
end; $$;
revoke all on function public.genera_codice_telegram() from public, anon;
grant execute on function public.genera_codice_telegram() to authenticated;
