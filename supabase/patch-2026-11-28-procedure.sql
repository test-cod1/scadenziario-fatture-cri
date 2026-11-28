-- ============================================================
--  PATCH — Sezione Procedure
--  Data: 2026-11-28
--
--  Il manuale delle procedure del Comitato: come si fa una cosa, passo
--  per passo, chi se ne occupa e quali documenti servono. Una procedura
--  si scrive una volta e la consulta chiunque abbia accesso alla sezione,
--  invece di restare nella testa di chi l'ha sempre fatta.
--
--  1. La sezione nel portale (permessi come le altre: Lettore/Operatore/Admin).
--  2. La tabella `procedure_operative`, con le sue policy: legge chi ha
--     accesso alla sezione; scrive l'operatore o l'admin; cancella l'admin,
--     o chi l'ha appena creata (primi 15 minuti).
--  3. La rete «sola visualizzazione» (come in patch-2026-11-27-sola-
--     lettura.sql, che ora elenca anche questa tabella), autore e registro
--     modifiche.
--
--  È idempotente.
-- ============================================================

-- 1. Sezione ---------------------------------------------------------------
insert into public.sezioni (id, etichetta, ordine) values
  ('procedure', 'Procedure', 11)
on conflict (id) do update set etichetta = excluded.etichetta, ordine = excluded.ordine;

-- 2. Tabella ---------------------------------------------------------------
create table if not exists public.procedure_operative (
  id uuid primary key default gen_random_uuid(),
  titolo text not null check (btrim(titolo) <> ''),
  categoria text not null default 'Altro',
  -- A cosa serve e quando si applica, in due righe.
  scopo text,
  -- I passi, uno per riga: la pagina li numera.
  passi text,
  responsabile text,
  -- Moduli, documenti, link, normativa di riferimento: uno per riga.
  documenti text,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_procedure_categoria on public.procedure_operative(categoria);

alter table public.procedure_operative enable row level security;
drop policy if exists procedure_read on public.procedure_operative;
create policy procedure_read on public.procedure_operative for select
  using (public.accede_a('procedure'));
drop policy if exists procedure_insert on public.procedure_operative;
create policy procedure_insert on public.procedure_operative for insert
  with check (public.accede_a('procedure'));
drop policy if exists procedure_update on public.procedure_operative;
create policy procedure_update on public.procedure_operative for update
  using (public.accede_a('procedure')) with check (public.accede_a('procedure'));
-- Cancella l'admin della sezione; chi l'ha appena creata può toglierla
-- nei primi 15 minuti (un doppione, un errore di battitura).
drop policy if exists procedure_delete on public.procedure_operative;
create policy procedure_delete on public.procedure_operative for delete
  using (public.e_admin_sezione('procedure')
         or (public.accede_a('procedure') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- La data di creazione la scrive il database e non cambia più: la regola
-- dei "primi 15 minuti" per cancellare si basa su questa.
create or replace function public.trg_procedure_creazione()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_at := now();
  else new.created_at := old.created_at;
  end if;
  return new;
end; $$;
drop trigger if exists on_procedure_creazione on public.procedure_operative;
create trigger on_procedure_creazione before insert or update on public.procedure_operative
  for each row execute procedure public.trg_procedure_creazione();

-- 3. Sola visualizzazione, autore, registro --------------------------------
do $$
begin
  if to_regprocedure('public.non_lettore(text)') is not null then
    drop policy if exists sola_lettura_ins on public.procedure_operative;
    drop policy if exists sola_lettura_upd on public.procedure_operative;
    drop policy if exists sola_lettura_del on public.procedure_operative;
    create policy sola_lettura_ins on public.procedure_operative as restrictive for insert to authenticated
      with check (public.non_lettore('procedure'));
    create policy sola_lettura_upd on public.procedure_operative as restrictive for update to authenticated
      using (public.non_lettore('procedure')) with check (public.non_lettore('procedure'));
    create policy sola_lettura_del on public.procedure_operative as restrictive for delete to authenticated
      using (public.non_lettore('procedure'));
  end if;
  if to_regprocedure('public.trg_forza_autore()') is not null then
    drop trigger if exists on_procedure_autore on public.procedure_operative;
    create trigger on_procedure_autore before insert or update on public.procedure_operative
      for each row execute procedure public.trg_forza_autore();
  end if;
  if to_regprocedure('public.trg_registro()') is not null then
    drop trigger if exists on_procedure_registro on public.procedure_operative;
    create trigger on_procedure_registro after insert or update or delete on public.procedure_operative
      for each row execute procedure public.trg_registro();
  end if;
end $$;
