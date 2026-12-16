-- ============================================================
--  PATCH — La GIORNATA del Direttore: la to-do list di un giorno
--  Data: 2026-12-16
--  Da eseguire dopo patch-2026-10-19-idee-telegram.sql e
--  patch-2026-11-27-sola-lettura.sql (usa public.non_lettore).
--
--  Gli impegni dicono COSA c'è da fare e quanto pesa; la giornata dice
--  QUANDO lo faccio io: la sera si mettono in fila le cose di domani —
--  scritte al volo o prese dagli impegni — e durante il giorno si
--  spuntano. Una riga per attività, legata a un giorno.
--
--  A differenza degli impegni, che sono la scrivania condivisa della
--  direzione, il piano del giorno è di chi lo scrive: ognuno vede e
--  tocca solo il suo. L'agenda di domani di un collega non è un dato
--  della sezione, è il suo modo di organizzarsi.
--
--  È idempotente.
-- ============================================================

create table if not exists public.piano_direttore (
  id uuid primary key default gen_random_uuid(),
  -- Di chi è il piano. Lo mette il database (default + policy): dal
  -- browser non si può scrivere un piano a nome di un altro.
  utente_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  giorno date not null,
  testo text not null check (btrim(testo) <> '' and length(testo) <= 500),
  -- L'impegno da cui viene l'attività, se viene da lì. Spuntare l'attività
  -- non chiude l'impegno da solo: «lavorare al bilancio» oggi non vuol
  -- dire averlo finito. Lo propone la pagina, lo decide chi spunta.
  impegno_id uuid references public.impegni_direttore(id) on delete set null,
  -- L'ordine in cui le si vuole fare, deciso a mano: non c'è punteggio
  -- che sappia che la telefonata va fatta prima della riunione.
  ordine integer not null default 0,
  fatto boolean not null default false,
  fatto_il timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Si legge sempre per persona e per giorno (il giorno aperto, e i giorni
-- prima per le cose rimaste indietro).
create index if not exists idx_piano_dir_giorno on public.piano_direttore(utente_id, giorno);

comment on table public.piano_direttore is
  'Giornata del Direttore: le attività che ognuno si assegna per un giorno, da spuntare';

-- ---------- ROW LEVEL SECURITY ----------
-- Serve la sezione Direttore, e si vede e si tocca solo il proprio piano.
-- Niente finestra dei 15 minuti per eliminare: è la propria lista, e
-- togliere una voce che non serve più è il suo uso normale.
alter table public.piano_direttore enable row level security;

drop policy if exists piano_dir_read on public.piano_direttore;
create policy piano_dir_read on public.piano_direttore for select
  using (public.accede_a('direttore') and utente_id = auth.uid());
drop policy if exists piano_dir_insert on public.piano_direttore;
create policy piano_dir_insert on public.piano_direttore for insert
  with check (public.accede_a('direttore') and utente_id = auth.uid());
drop policy if exists piano_dir_update on public.piano_direttore;
create policy piano_dir_update on public.piano_direttore for update
  using (public.accede_a('direttore') and utente_id = auth.uid())
  with check (public.accede_a('direttore') and utente_id = auth.uid());
drop policy if exists piano_dir_delete on public.piano_direttore;
create policy piano_dir_delete on public.piano_direttore for delete
  using (public.accede_a('direttore') and utente_id = auth.uid());

-- La data di creazione la scrive il database, come per le altre tabelle
-- della sezione (patch-2026-11-30-sicurezza.sql).
do $$
begin
  if to_regprocedure('public.trg_blocca_creazione()') is not null then
    drop trigger if exists on_piano_direttore_creazione on public.piano_direttore;
    create trigger on_piano_direttore_creazione before insert or update on public.piano_direttore
      for each row execute procedure public.trg_blocca_creazione();
  end if;
  -- Il ruolo «lettore» (patch-2026-11-27-sola-lettura.sql) non scrive.
  if to_regprocedure('public.non_lettore(text)') is not null then
    drop policy if exists sola_lettura_ins on public.piano_direttore;
    drop policy if exists sola_lettura_upd on public.piano_direttore;
    drop policy if exists sola_lettura_del on public.piano_direttore;
    create policy sola_lettura_ins on public.piano_direttore as restrictive for insert to authenticated
      with check (public.non_lettore('direttore'));
    create policy sola_lettura_upd on public.piano_direttore as restrictive for update to authenticated
      using (public.non_lettore('direttore')) with check (public.non_lettore('direttore'));
    create policy sola_lettura_del on public.piano_direttore as restrictive for delete to authenticated
      using (public.non_lettore('direttore'));
  end if;
end $$;

-- ---------- VERIFICA ----------
-- Deve restituire la tabella con RLS attiva e sette policy (quattro sue,
-- tre della sola visualizzazione).
select c.relname as tabella,
       c.relrowsecurity as rls_attiva,
       count(p.polname)::text as policy
  from pg_class c
  left join pg_policy p on p.polrelid = c.oid
 where c.relname = 'piano_direttore'
 group by c.relname, c.relrowsecurity;
