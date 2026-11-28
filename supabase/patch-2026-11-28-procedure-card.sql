-- ============================================================
--  PATCH — Procedure: card, sottocard e passi da spuntare
--  Data: 2026-11-28 (dopo patch-2026-11-28-procedure.sql)
--
--  1. Le card della sezione (`procedure_cartelle`), come quelle della home:
--     una card può contenere sottocard e procedure. Nascono «Mezzi» e,
--     dentro, «Messa in pista».
--  2. Ogni procedura sta in una card (`cartella_id`) e funziona come una
--     to do list: `passi_fatti` tiene i passi spuntati, con chi e quando.
--  3. Rete «sola visualizzazione», autore e registro anche per le card.
--
--  È idempotente.
-- ============================================================

-- 1. Card ------------------------------------------------------------------
create table if not exists public.procedure_cartelle (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  -- La card che la contiene; nessuna = card principale della sezione.
  -- Non si elimina una card che ha ancora sottocard o procedure.
  genitore_id uuid references public.procedure_cartelle(id) on delete restrict,
  colore text not null default '#86198f' check (colore ~ '^#[0-9a-fA-F]{6}$'),
  ordine integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_procedure_cartelle_genitore on public.procedure_cartelle(genitore_id);

alter table public.procedure_cartelle enable row level security;
drop policy if exists procedure_cartelle_read on public.procedure_cartelle;
create policy procedure_cartelle_read on public.procedure_cartelle for select
  using (public.accede_a('procedure'));
drop policy if exists procedure_cartelle_insert on public.procedure_cartelle;
create policy procedure_cartelle_insert on public.procedure_cartelle for insert
  with check (public.accede_a('procedure'));
drop policy if exists procedure_cartelle_update on public.procedure_cartelle;
create policy procedure_cartelle_update on public.procedure_cartelle for update
  using (public.accede_a('procedure')) with check (public.accede_a('procedure'));
drop policy if exists procedure_cartelle_delete on public.procedure_cartelle;
create policy procedure_cartelle_delete on public.procedure_cartelle for delete
  using (public.e_admin_sezione('procedure'));

-- Le prime due card: Mezzi e, dentro, Messa in pista.
insert into public.procedure_cartelle (nome, colore, ordine)
select 'Mezzi', '#1e40af', 1
where not exists (select 1 from public.procedure_cartelle where genitore_id is null and nome = 'Mezzi');
insert into public.procedure_cartelle (nome, genitore_id, colore, ordine)
select 'Messa in pista', m.id, '#0f766e', 1
from public.procedure_cartelle m
where m.genitore_id is null and m.nome = 'Mezzi'
  and not exists (select 1 from public.procedure_cartelle s where s.genitore_id = m.id and s.nome = 'Messa in pista');

-- 2. Procedure nelle card, passi da spuntare -------------------------------
alter table public.procedure_operative
  add column if not exists cartella_id uuid references public.procedure_cartelle(id) on delete restrict;
-- [{ "passo": "testo del passo", "il": "2026-11-28T10:00:00Z", "da": "Mario Rossi" }, …]
alter table public.procedure_operative
  add column if not exists passi_fatti jsonb not null default '[]'::jsonb;
create index if not exists idx_procedure_cartella on public.procedure_operative(cartella_id);

-- 3. Sola visualizzazione, autore, registro --------------------------------
do $$
begin
  if to_regprocedure('public.non_lettore(text)') is not null then
    drop policy if exists sola_lettura_ins on public.procedure_cartelle;
    drop policy if exists sola_lettura_upd on public.procedure_cartelle;
    drop policy if exists sola_lettura_del on public.procedure_cartelle;
    create policy sola_lettura_ins on public.procedure_cartelle as restrictive for insert to authenticated
      with check (public.non_lettore('procedure'));
    create policy sola_lettura_upd on public.procedure_cartelle as restrictive for update to authenticated
      using (public.non_lettore('procedure')) with check (public.non_lettore('procedure'));
    create policy sola_lettura_del on public.procedure_cartelle as restrictive for delete to authenticated
      using (public.non_lettore('procedure'));
  end if;
  if to_regprocedure('public.trg_forza_autore()') is not null then
    drop trigger if exists on_procedure_cartelle_autore on public.procedure_cartelle;
    create trigger on_procedure_cartelle_autore before insert or update on public.procedure_cartelle
      for each row execute procedure public.trg_forza_autore();
  end if;
  if to_regprocedure('public.trg_registro()') is not null then
    drop trigger if exists on_procedure_cartelle_registro on public.procedure_cartelle;
    create trigger on_procedure_cartelle_registro after insert or update or delete on public.procedure_cartelle
      for each row execute procedure public.trg_registro();
  end if;
end $$;
