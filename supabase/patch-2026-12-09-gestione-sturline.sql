-- ============================================================
--  PATCH — Sezione Gestione Sturline (accoglienza nelle ville)
--  Data: 2026-12-09
--
--  Le due ville di Via Sturla ospitano le famiglie dei bambini seguiti
--  dal Gaslini. La sezione tiene le stanze (con i letti e quelle ferme)
--  e le prenotazioni: chi arriva, in quale stanza, da quando a quando.
--  L'id della sezione è «accoglienza»: «sturline» è già il Progetto
--  Sturline (le idee per il recupero delle ville), che resta com'è.
--
--  1. La sezione nel portale (permessi come le altre).
--  2. Le stanze: lette da chi ha accesso, modificate solo dall'admin
--     della sezione (letti, ferma/disponibile, note).
--  3. Le prenotazioni: legge e scrive chi ha accesso; cancella l'admin,
--     o chi l'ha appena inserita (primi 15 minuti). Una stanza non può
--     avere due prenotazioni sovrapposte (vincolo nel database, non solo
--     nella pagina), e in una stanza ferma non si prenota.
--  4. Autore, data di creazione, registro modifiche, sola visualizzazione.
--
--  Una prenotazione senza stanza è la «lista d'attesa»: la famiglia è
--  segnalata ma una stanza ancora non c'è.
--  La partenza può restare vuota: per una famiglia in ospedale spesso non
--  si sa quando finirà. Il giorno di partenza la stanza è già libera per
--  chi arriva (intervallo [arrivo, partenza)).
--
--  È idempotente.
-- ============================================================

-- 1. Sezione ---------------------------------------------------------------
insert into public.sezioni (id, etichetta, ordine) values
  ('accoglienza', 'Gestione Sturline', 12)
on conflict (id) do update set etichetta = excluded.etichetta, ordine = excluded.ordine;

-- Serve al vincolo «niente sovrapposizioni nella stessa stanza».
create extension if not exists btree_gist with schema extensions;

-- 2. Stanze ----------------------------------------------------------------
create table if not exists public.sturline_stanze (
  id text primary key check (id ~ '^[A-Z0-9]{1,8}$'),
  villa text not null check (btrim(villa) <> ''),
  nome text not null check (btrim(nome) <> ''),
  ordine integer not null default 0,
  letti integer check (letti is null or letti between 0 and 20),
  ferma boolean not null default false,
  note text,
  updated_at timestamptz not null default now()
);

alter table public.sturline_stanze enable row level security;
drop policy if exists sturline_stanze_read on public.sturline_stanze;
create policy sturline_stanze_read on public.sturline_stanze for select
  using (public.accede_a('accoglienza'));
drop policy if exists sturline_stanze_insert on public.sturline_stanze;
create policy sturline_stanze_insert on public.sturline_stanze for insert
  with check (public.e_admin_sezione('accoglienza'));
drop policy if exists sturline_stanze_update on public.sturline_stanze;
create policy sturline_stanze_update on public.sturline_stanze for update
  using (public.e_admin_sezione('accoglienza')) with check (public.e_admin_sezione('accoglienza'));

-- Le stanze di partenza (dall'elenco del 09/12/2026). Si inseriscono solo
-- se mancano: rieseguire la patch non cancella le modifiche fatte dall'app.
-- 2 A e 7 A sono ferme; i letti di 2 A non erano indicati. La villa B è
-- tutta ferma: i letti si scrivono quando le stanze riaprono.
insert into public.sturline_stanze (id, villa, nome, ordine, letti, ferma) values
  ('A',   'Villa A', 'A',     1, 4,    false),
  ('B',   'Villa A', 'B',     2, 3,    false),
  ('C',   'Villa A', 'C',     3, 3,    false),
  ('1A',  'Villa A', '1 A',   4, 3,    false),
  ('2A',  'Villa A', '2 A',   5, null, true),
  ('3A',  'Villa A', '3 A',   6, 2,    false),
  ('4A',  'Villa A', '4 A',   7, 2,    false),
  ('5A',  'Villa A', '5 A',   8, 2,    false),
  ('6A',  'Villa A', '6 A',   9, 3,    false),
  ('7A',  'Villa A', '7 A',  10, null, true),
  ('8A',  'Villa A', '8 A',  11, 3,    false),
  ('9A',  'Villa A', '9 A',  12, 2,    false),
  ('10A', 'Villa A', '10 A', 13, 3,    false),
  ('1B',  'Villa B', '1 B',  21, null, true),
  ('2B',  'Villa B', '2 B',  22, null, true),
  ('3B',  'Villa B', '3 B',  23, null, true),
  ('4B',  'Villa B', '4 B',  24, null, true),
  ('5B',  'Villa B', '5 B',  25, null, true),
  ('6B',  'Villa B', '6 B',  26, null, true),
  ('7B',  'Villa B', '7 B',  27, null, true)
on conflict (id) do nothing;

-- 3. Prenotazioni ----------------------------------------------------------
create table if not exists public.sturline_prenotazioni (
  id uuid primary key default gen_random_uuid(),
  -- null = lista d'attesa
  stanza_id text references public.sturline_stanze(id) on update cascade on delete restrict,
  famiglia text not null check (btrim(famiglia) <> ''),
  telefono text,
  persone integer not null default 1 check (persone between 1 and 20),
  paziente text,
  reparto text,
  arrivo date not null,
  partenza date check (partenza is null or partenza > arrivo),
  stato text not null default 'confermata'
    check (stato in ('da_confermare', 'confermata', 'annullata')),
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_sturline_pren_arrivo on public.sturline_prenotazioni(arrivo);
create index if not exists idx_sturline_pren_stanza on public.sturline_prenotazioni(stanza_id);

-- Due famiglie nella stessa stanza negli stessi giorni: le annullate e la
-- lista d'attesa non contano. Partenza vuota = fino a nuovo avviso.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sturline_pren_no_sovrapposte') then
    alter table public.sturline_prenotazioni add constraint sturline_pren_no_sovrapposte
      exclude using gist (stanza_id with =, daterange(arrivo, partenza, '[)') with &&)
      where (stanza_id is not null and stato <> 'annullata');
  end if;
end $$;

alter table public.sturline_prenotazioni enable row level security;
drop policy if exists sturline_pren_read on public.sturline_prenotazioni;
create policy sturline_pren_read on public.sturline_prenotazioni for select
  using (public.accede_a('accoglienza'));
drop policy if exists sturline_pren_insert on public.sturline_prenotazioni;
create policy sturline_pren_insert on public.sturline_prenotazioni for insert
  with check (public.accede_a('accoglienza'));
drop policy if exists sturline_pren_update on public.sturline_prenotazioni;
create policy sturline_pren_update on public.sturline_prenotazioni for update
  using (public.accede_a('accoglienza')) with check (public.accede_a('accoglienza'));
drop policy if exists sturline_pren_delete on public.sturline_prenotazioni;
create policy sturline_pren_delete on public.sturline_prenotazioni for delete
  using (public.e_admin_sezione('accoglienza')
         or (public.accede_a('accoglienza') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- In una stanza ferma non si prenota. Vale quando la stanza si sceglie o
-- si cambia: una prenotazione già fatta non si blocca se poi la stanza
-- viene fermata (la pagina la segnala, e si sposta a mano).
create or replace function public.trg_sturline_stanza_ferma()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.stanza_id is not null and new.stato <> 'annullata'
     and (tg_op = 'INSERT' or new.stanza_id is distinct from old.stanza_id)
     and exists (select 1 from public.sturline_stanze s where s.id = new.stanza_id and s.ferma) then
    raise exception 'La stanza % è ferma: non si può prenotare.', new.stanza_id
      using errcode = 'P0001';
  end if;
  return new;
end; $$;
drop trigger if exists on_sturline_pren_ferma on public.sturline_prenotazioni;
create trigger on_sturline_pren_ferma before insert or update on public.sturline_prenotazioni
  for each row execute procedure public.trg_sturline_stanza_ferma();

-- 4. Autore, creazione, registro, sola visualizzazione ----------------------
do $$
declare t text;
begin
  if to_regprocedure('public.trg_forza_autore()') is not null then
    drop trigger if exists on_sturline_prenotazioni_autore on public.sturline_prenotazioni;
    create trigger on_sturline_prenotazioni_autore before insert or update on public.sturline_prenotazioni
      for each row execute procedure public.trg_forza_autore();
  end if;
  if to_regprocedure('public.trg_blocca_creazione()') is not null then
    drop trigger if exists on_sturline_prenotazioni_creazione on public.sturline_prenotazioni;
    create trigger on_sturline_prenotazioni_creazione before insert or update on public.sturline_prenotazioni
      for each row execute procedure public.trg_blocca_creazione();
  end if;
  if to_regprocedure('public.trg_registro()') is not null then
    foreach t in array array['sturline_stanze', 'sturline_prenotazioni'] loop
      execute format('drop trigger if exists on_%1$s_registro on public.%1$I', t);
      execute format('create trigger on_%1$s_registro after insert or update or delete on public.%1$I
                      for each row execute procedure public.trg_registro()', t);
    end loop;
  end if;
  -- Il ruolo «lettore» (patch-2026-11-27-sola-lettura.sql) non scrive.
  if to_regprocedure('public.non_lettore(text)') is not null then
    foreach t in array array['sturline_stanze', 'sturline_prenotazioni'] loop
      execute format('drop policy if exists sola_lettura_ins on public.%I', t);
      execute format('drop policy if exists sola_lettura_upd on public.%I', t);
      execute format('drop policy if exists sola_lettura_del on public.%I', t);
      execute format('create policy sola_lettura_ins on public.%I as restrictive for insert to authenticated with check (public.non_lettore(%L))', t, 'accoglienza');
      execute format('create policy sola_lettura_upd on public.%I as restrictive for update to authenticated using (public.non_lettore(%L)) with check (public.non_lettore(%L))', t, 'accoglienza', 'accoglienza');
      execute format('create policy sola_lettura_del on public.%I as restrictive for delete to authenticated using (public.non_lettore(%L))', t, 'accoglienza');
    end loop;
  end if;
end $$;

-- ---------- Verifica ----------
--   select villa, nome, letti, ferma from public.sturline_stanze order by ordine;
--   select policyname, cmd from pg_policies where tablename like 'sturline_%' order by 1;
