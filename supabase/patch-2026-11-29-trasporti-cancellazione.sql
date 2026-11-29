-- ============================================================
--  PATCH — La cancellazione dei preventivi di trasporto agli admin
--  Da eseguire nell'SQL Editor di Supabase del portale, dopo
--  patch-2026-09-01-trasporti.sql.
--
--  Come era successo per le assistenze (patch-2026-09-03-assistenze-
--  cancellazione.sql), una sola policy "for all" (prev_write) dava lettura,
--  scrittura E cancellazione a chiunque avesse accesso alla sezione: un
--  operatore poteva eliminare definitivamente il preventivo preparato da un
--  altro, e di un preventivo eliminato non resta niente. Inserire e
--  modificare restano il lavoro di tutti i giorni; eliminare passa all'admin
--  della sezione trasporti, come in assistenze e formazione.
--
--  L'app nasconde il cestino a chi non è admin, ma quello è solo un modo di
--  non mettere in mano un pulsante che non funziona: la regola che conta è
--  questa qui. Le policy RESTRICTIVE del ruolo «lettore»
--  (patch-2026-11-27-sola-lettura.sql) restano sopra a queste e non cambiano.
--  È idempotente.
-- ============================================================

drop policy if exists prev_write on public.preventivi;

drop policy if exists prev_insert on public.preventivi;
create policy prev_insert on public.preventivi for insert
  with check (public.accede_a('trasporti'));

drop policy if exists prev_update on public.preventivi;
create policy prev_update on public.preventivi for update
  using (public.accede_a('trasporti')) with check (public.accede_a('trasporti'));

drop policy if exists prev_delete on public.preventivi;
create policy prev_delete on public.preventivi for delete
  using (public.e_admin_sezione('trasporti'));

-- La policy di lettura (prev_read) resta invariata, come quelle delle
-- impostazioni (imp_trasf_*): i parametri del preventivo li tocca anche
-- l'operatore.
