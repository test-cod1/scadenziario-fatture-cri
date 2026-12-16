-- ============================================================
--  SCADENZIARIO FATTURE — schema Supabase
--  Esegui questo file nell'editor SQL di Supabase (SQL Editor > New query),
--  su un progetto dedicato (regione UE), come per gli altri progetti CRI.
-- ============================================================

-- ---------- PROFILI ----------
create table if not exists public.profili (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text,
  -- Ruolo DI PORTALE, da non confondere con il ruolo dentro una sezione (che
  -- sta in public.autorizzazioni): 'super_admin' governa utenti e permessi di
  -- tutto il portale, 'utente' accede solo alle sezioni che gli sono state
  -- assegnate. 'in_attesa' e' il ruolo di partenza di ogni profilo creato
  -- automaticamente: non legge e non scrive nulla finche' non viene abilitato,
  -- cosi' un'eventuale registrazione pubblica su Supabase non da' accesso a
  -- nulla.
  ruolo text not null default 'in_attesa' check (ruolo in ('super_admin','utente','in_attesa')),
  -- true per gli utenti creati da un admin con password provvisoria: l'app li
  -- costringe a impostarne una propria al primo accesso, prima di mostrare
  -- qualunque altra pagina.
  deve_cambiare_password boolean not null default false,
  created_at timestamptz default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profili (id, email, nome)
  values (new.id, new.email, split_part(new.email,'@',1))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Il flag "deve cambiare password" si spegne QUI, guardando la password vera,
-- e non su richiesta del client: prima lo azzerava l'app subito dopo il
-- cambio, ma la policy prof_update_self lasciava scrivere quella colonna a
-- chiunque sulla propria riga — bastava una PATCH per saltare l'obbligo
-- continuando a usare la password provvisoria comunicata dall'admin. Con il
-- trigger il flag cade solo quando l'hash della password cambia davvero.
create or replace function public.handle_password_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.profili set deve_cambiare_password = false where id = new.id;
  end if;
  return new;
end; $$;

drop trigger if exists on_auth_password_changed on auth.users;
create trigger on_auth_password_changed
  after update of encrypted_password on auth.users
  for each row execute procedure public.handle_password_changed();

-- ---------- SEZIONI DEL PORTALE ----------
-- L'elenco sta a database (e non solo nel codice) perche' le autorizzazioni vi
-- fanno riferimento con una chiave esterna: una sezione scritta male in un
-- insert viene rifiutata, invece di creare un permesso che non porta da
-- nessuna parte.
create table if not exists public.sezioni (
  id text primary key,
  etichetta text not null,
  ordine int not null default 0,
  -- true: la card in home non si vede a chi non è abilitato alla sezione
  -- (patch-2026-11-12-card-nascoste.sql). La decide il super admin.
  nascosta boolean not null default false
);
alter table public.sezioni add column if not exists nascosta boolean not null default false;

insert into public.sezioni (id, etichetta, ordine) values
  ('scadenziario', 'Scadenziario',          1),
  ('formazione',   'Formazione Esterna',    2),
  ('trasporti',    'Trasporti lunghi',      3),
  ('assistenze',   'Assistenze sanitarie',  4),
  ('straordinari', 'Straordinari',          5),
  ('direttore',    'Direttore',             6),
  ('analisi',      'Analisi',               7),
  ('scadenze',     'Scadenze',              8),
  ('patenti',      'Patenti',               9),
  ('sturline',     'Progetto Sturline',    10),
  ('procedure',    'Procedure',            11),
  ('accoglienza',  'Gestione Sturline',    12)
on conflict (id) do update set etichetta = excluded.etichetta, ordine = excluded.ordine;

-- ---------- AUTORIZZAZIONI (utente x sezione x ruolo) ----------
-- L'assenza di riga significa "nessun accesso": non serve un ruolo "nessuno",
-- e revocare un permesso e' una delete, non un valore speciale da gestire
-- ovunque.
create table if not exists public.autorizzazioni (
  utente_id uuid not null references auth.users(id) on delete cascade,
  sezione   text not null references public.sezioni(id) on delete cascade,
  ruolo     text not null default 'operatore' check (ruolo in ('lettore','operatore','admin')),
  assegnata_da uuid references auth.users(id),
  created_at   timestamptz not null default now(),
  primary key (utente_id, sezione)
);
create index if not exists idx_autorizzazioni_utente on public.autorizzazioni(utente_id);

-- ---------- CONSUMI DEGLI ENDPOINT A QUOTA ----------
-- Gemini (lettura AI delle fatture) e OpenRouteService (indirizzi e km dei
-- preventivi trasporti) hanno una quota gratuita giornaliera condivisa da
-- tutto il Comitato: l'autorizzazione di sezione dice CHI puo' spenderla,
-- questa tabella dice QUANTO. Il Worker incrementa il contatore prima di
-- ogni chiamata a pagamento e si ferma oltre il limite, cosi' un ciclo
-- sbagliato in una pagina non lascia gli altri senza servizio.
create table if not exists public.consumi_api (
  utente_id  uuid not null references auth.users(id) on delete cascade,
  giorno     date not null default current_date,
  endpoint   text not null,
  conteggio  integer not null default 0,
  primary key (utente_id, giorno, endpoint)
);

-- ---------- CONTROLLO ACCESSI ----------
create or replace function public.e_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profili where id = auth.uid() and ruolo = 'super_admin');
$$;

-- Ruolo dell'utente corrente nella sezione indicata: 'admin', 'operatore',
-- 'lettore' (sola visualizzazione, patch-2026-11-27-sola-lettura.sql) oppure NULL se non vi ha accesso. Il super admin e' admin ovunque.
--
-- Il primo ramo e' quello che fa valere la SOSPENSIONE: chi non ha un
-- profilo attivo non ha ruolo in nessuna sezione, quali che siano le
-- autorizzazioni scritte a suo nome (sospendere le lascia intatte di
-- proposito, per non doverle riassegnare a mano quando si riattiva).
-- Copre anche chi si e' registrato e non e' ancora stato abilitato, e chi
-- e' stato eliminato: senza riga in profili, qui la risposta e' NULL.
-- Tutte le policy del portale passano da questa funzione, quindi la
-- regola sta scritta una volta sola.
create or replace function public.ruolo_sezione(p_sezione text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when not exists (
      select 1 from public.profili p
       where p.id = auth.uid() and p.ruolo in ('super_admin', 'utente')
         -- password provvisoria non ancora cambiata: nessun ruolo, anche
         -- via API (patch-2026-09-27-sicurezza.sql)
         and not p.deve_cambiare_password
    ) then null
    when exists (
      select 1 from public.profili p
       where p.id = auth.uid() and p.ruolo = 'super_admin'
    ) then 'admin'
    else (select a.ruolo from public.autorizzazioni a
           where a.utente_id = auth.uid() and a.sezione = p_sezione)
  end;
$$;

create or replace function public.accede_a(p_sezione text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ruolo_sezione(p_sezione) is not null;
$$;

-- Chi può inserire, modificare e cancellare: operatore e admin, non il
-- lettore (patch-2026-11-27-sola-lettura.sql).
create or replace function public.puo_modificare(p_sezione text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.ruolo_sezione(p_sezione) in ('operatore', 'admin'), false);
$$;

-- Vera per tutti tranne il lettore della sezione: la usano le policy
-- restrictive «sola_lettura_*» in fondo al file.
create or replace function public.non_lettore(p_sezione text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ruolo_sezione(p_sezione) is distinct from 'lettore';
$$;

create or replace function public.e_admin_sezione(p_sezione text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ruolo_sezione(p_sezione) = 'admin';
$$;

-- Le tre funzioni storiche sono sinonimi di "...nella sezione scadenziario":
-- tutte le policy delle tabelle delle fatture le richiamano e non hanno
-- bisogno di sapere che attorno e' nato un portale con altre sezioni.
create or replace function public.puo_scrivere()
returns boolean language sql stable security definer set search_path = public as $$
  select public.puo_modificare('scadenziario');
$$;

-- La lettura è dello scadenziario soltanto. Fino al 10/11/2026 valeva anche
-- per la sezione Analisi, che leggeva le fatture; da
-- patch-2026-11-11-analisi-autonoma.sql Analisi ha movimenti propri.
create or replace function public.puo_leggere()
returns boolean language sql stable security definer set search_path = public as $$
  select public.accede_a('scadenziario');
$$;

create or replace function public.e_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.e_admin_sezione('scadenziario');
$$;

-- ---------- FATTURE ----------
create table if not exists public.fatture (
  id uuid primary key default gen_random_uuid(),
  fornitore text not null,
  numero_fattura text,
  data_fattura date,
  importo numeric(12,2) not null check (importo > 0),
  scadenza date,
  -- 'stornata' = chiusa da una nota di credito che copre da sola l'intero
  -- importo, non da un pagamento vero: se c'è di mezzo anche un pagamento
  -- reale la fattura resta 'pagata'. Vedi note_credito più sotto.
  stato text not null default 'da_pagare' check (stato in ('da_pagare','pagata_parziale','pagata','stornata')),
  metodo_pagamento text,          -- bonifico / riba / rid / contanti / altro
  note text,
  estratta_da_ai boolean default false,
  -- Partita IVA (o codice fiscale) del fornitore, letta dall'XML o dall'AI:
  -- riconosce lo stesso soggetto scritto in modi diversi (patch 2026-10-18).
  partita_iva text,
  -- 'f24' = rata di un modello F24 (imposte): non è una fattura, ma si paga
  -- a scadenza come una fattura e vive nello stesso scadenziario
  -- (patch 2026-11-07).
  tipo_documento text not null default 'fattura' check (tipo_documento in ('fattura','f24')),
  -- Ritenuta d'acconto trattenuta al fornitore e versata da noi con l'F24
  -- entro il 16 del mese dopo il pagamento (patch 2026-11-09). L'importo
  -- della fattura resta il netto da pagare; null = nessuna ritenuta.
  ritenuta numeric(12,2) constraint fatture_ritenuta_check check (ritenuta is null or ritenuta > 0),
  ritenuta_codice_tributo text,
  created_by uuid references auth.users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_fatture_partita_iva on public.fatture(partita_iva);
create index if not exists idx_fatture_data on public.fatture(data_fattura);
create index if not exists idx_fatture_scadenza on public.fatture(scadenza);
create index if not exists idx_fatture_stato on public.fatture(stato);
create index if not exists idx_fatture_fornitore on public.fatture(fornitore);

-- ---------- PAGAMENTI (acconti / rate) ----------
create table if not exists public.pagamenti (
  id uuid primary key default gen_random_uuid(),
  fattura_id uuid not null references public.fatture(id) on delete cascade,
  importo numeric(12,2) not null check (importo > 0),
  data_pagamento date not null,
  metodo text,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);
create index if not exists idx_pagamenti_fattura on public.pagamenti(fattura_id);

-- ---------- VERSAMENTI DELLE RITENUTE D'ACCONTO ----------
-- Un F24 per ogni mese di competenza (il mese dei pagamenti delle fatture
-- con ritenuta): dice quali mesi sono già stati versati (patch 2026-11-09).
create table if not exists public.ritenute_versamenti (
  id uuid primary key default gen_random_uuid(),
  mese date not null unique check (extract(day from mese) = 1),
  data_versamento date not null,
  importo numeric(12,2) not null check (importo >= 0),
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ---------- NOTE DI CREDITO ----------
-- Una nota di credito è un documento (testata) che può stornare PIÙ fatture
-- insieme, ciascuna per una quota diversa: capita spesso nella pratica. Per
-- questo ha una riga per ciascuna fattura stornata, come le fatture con i
-- loro pagamenti.
create table if not exists public.note_credito (
  id uuid primary key default gen_random_uuid(),
  numero text,
  data date not null,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.note_credito_righe (
  id uuid primary key default gen_random_uuid(),
  nota_credito_id uuid not null references public.note_credito(id) on delete cascade,
  fattura_id uuid not null references public.fatture(id) on delete cascade,
  importo numeric(12,2) not null check (importo > 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_ncr_nota on public.note_credito_righe(nota_credito_id);
create index if not exists idx_ncr_fattura on public.note_credito_righe(fattura_id);

-- Ricalcola automaticamente lo stato della fattura in base a pagamenti E note
-- di credito collegate. L'UPDATE viene eseguito SOLO se lo stato cambia
-- davvero: altrimenti farebbe scattare il trigger di audit generando una riga
-- 'modifica' fittizia accanto a ogni 'pagamento_aggiunto'/'pagamento_rimosso'.
create or replace function public.ricalcola_stato_fattura(p_fattura_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_importo  numeric(12,2);
  v_pagato   numeric(12,2);
  v_stornato numeric(12,2);
  v_stato    text;
begin
  select importo into v_importo from public.fatture where id = p_fattura_id;
  if v_importo is null then return; end if;
  select coalesce(sum(importo),0) into v_pagato   from public.pagamenti         where fattura_id = p_fattura_id;
  select coalesce(sum(importo),0) into v_stornato from public.note_credito_righe where fattura_id = p_fattura_id;
  v_stato := case
    when (v_pagato + v_stornato) <= 0          then 'da_pagare'
    when (v_pagato + v_stornato) <  v_importo  then 'pagata_parziale'
    when v_stornato >= v_importo               then 'stornata'
    else                                             'pagata'
  end;
  update public.fatture
     set stato = v_stato, updated_at = now()
   where id = p_fattura_id
     and stato is distinct from v_stato;
end; $$;

create or replace function public.trg_pagamenti_ricalcola()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.ricalcola_stato_fattura(old.fattura_id);
  else
    perform public.ricalcola_stato_fattura(new.fattura_id);
  end if;
  return null;
end; $$;

drop trigger if exists on_pagamento_change on public.pagamenti;
create trigger on_pagamento_change
  after insert or update or delete on public.pagamenti
  for each row execute procedure public.trg_pagamenti_ricalcola();

-- A differenza dei pagamenti, una riga di nota di credito può in teoria
-- cambiare fattura_id in un UPDATE: si ricalcolano entrambe le fatture
-- coinvolte, non solo quella nuova.
create or replace function public.trg_note_credito_righe_ricalcola()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.ricalcola_stato_fattura(old.fattura_id);
  elsif tg_op = 'UPDATE' then
    perform public.ricalcola_stato_fattura(new.fattura_id);
    if new.fattura_id is distinct from old.fattura_id then
      perform public.ricalcola_stato_fattura(old.fattura_id);
    end if;
  else
    perform public.ricalcola_stato_fattura(new.fattura_id);
  end if;
  return null;
end; $$;

drop trigger if exists on_nota_credito_riga_change on public.note_credito_righe;
create trigger on_nota_credito_riga_change
  after insert or update or delete on public.note_credito_righe
  for each row execute procedure public.trg_note_credito_righe_ricalcola();

-- Lo stato si ricalcola SEMPRE da pagamenti e note di credito, a ogni
-- INSERT e UPDATE: quello mandato dal client non conta. Prima lo faceva solo
-- al cambio d'importo, e un operatore (che i pagamenti non li può scrivere)
-- poteva segnare "pagata" una fattura con una PATCH sulla colonna stato.
-- Ricalcolarlo anche al cambio d'importo serve poi a non lasciare "pagata"
-- una fattura il cui importo è stato corretto verso l'alto.
create or replace function public.trg_fatture_stato()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_pagato numeric(12,2); v_stornato numeric(12,2);
begin
  select coalesce(sum(importo),0) into v_pagato
    from public.pagamenti where fattura_id = new.id;
  select coalesce(sum(importo),0) into v_stornato
    from public.note_credito_righe where fattura_id = new.id;
  new.stato := case
    when (v_pagato + v_stornato) <= 0           then 'da_pagare'
    when (v_pagato + v_stornato) <  new.importo then 'pagata_parziale'
    when v_stornato >= new.importo              then 'stornata'
    else                                              'pagata'
  end;
  return new;
end; $$;

drop trigger if exists on_fattura_importo_change on public.fatture;
drop trigger if exists on_fattura_stato on public.fatture;
create trigger on_fattura_stato
  before insert or update on public.fatture
  for each row execute procedure public.trg_fatture_stato();

-- updated_at va aggiornata a ogni modifica: il solo default now() la lasciava
-- ferma alla creazione, rendendola inutilizzabile.
create or replace function public.trg_fatture_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end; $$;

drop trigger if exists on_fatture_updated_at on public.fatture;
create trigger on_fatture_updated_at
  before update on public.fatture
  for each row execute procedure public.trg_fatture_updated_at();

-- ---------- IMPOSTAZIONI (riga singola, configurazione globale) ----------
create table if not exists public.impostazioni (
  id smallint primary key default 1 check (id = 1),   -- vincolo a una sola riga: è configurazione globale, non un elenco
  giorni_scadenza_default integer not null default 60 check (giorni_scadenza_default >= 0),
  updated_at timestamptz default now()
);
insert into public.impostazioni (id) values (1) on conflict (id) do nothing;

drop trigger if exists on_impostazioni_updated_at on public.impostazioni;
create trigger on_impostazioni_updated_at
  before update on public.impostazioni
  for each row execute procedure public.trg_fatture_updated_at();

-- ---------- LOG MODIFICHE (audit trail, sola lettura per admin) ----------
create table if not exists public.log_modifiche (
  id uuid primary key default gen_random_uuid(),
  fattura_id uuid,                -- niente FK: la riga deve restare leggibile anche dopo la cancellazione
  fornitore_snapshot text,
  numero_snapshot text,
  azione text not null check (azione in ('creazione','modifica','cancellazione','pagamento_aggiunto','pagamento_rimosso','nota_credito_aggiunta','nota_credito_rimossa')),
  dettagli jsonb,
  utente_id uuid,
  utente_email text,
  utente_nome text,
  created_at timestamptz default now()
);
create index if not exists idx_log_fattura on public.log_modifiche(fattura_id);
create index if not exists idx_log_created on public.log_modifiche(created_at desc);

create or replace function public.log_utente_info()
returns table(email text, nome text) language sql stable security definer set search_path = public as $$
  -- L'email dal token di accesso, non dal profilo: vedi
  -- patch-2026-09-27-sicurezza.sql.
  select coalesce(auth.jwt() ->> 'email', p.email), p.nome
    from public.profili p where p.id = auth.uid();
$$;

create or replace function public.trg_fatture_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_nome text;
begin
  select email, nome into v_email, v_nome from public.log_utente_info();
  if tg_op = 'INSERT' then
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.id, new.fornitore, new.numero_fattura, 'creazione', jsonb_build_object('nuovo', to_jsonb(new)), auth.uid(), v_email, v_nome);
  elsif tg_op = 'UPDATE' then
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.id, new.fornitore, new.numero_fattura, 'modifica', jsonb_build_object('prima', to_jsonb(old), 'dopo', to_jsonb(new)), auth.uid(), v_email, v_nome);
  elsif tg_op = 'DELETE' then
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (old.id, old.fornitore, old.numero_fattura, 'cancellazione', jsonb_build_object('rimosso', to_jsonb(old)), auth.uid(), v_email, v_nome);
  end if;
  return null;
end; $$;

drop trigger if exists on_fatture_log on public.fatture;
create trigger on_fatture_log
  after insert or update or delete on public.fatture
  for each row execute procedure public.trg_fatture_log();

create or replace function public.trg_pagamenti_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_nome text; v_fornitore text; v_numero text;
begin
  select email, nome into v_email, v_nome from public.log_utente_info();
  if tg_op = 'INSERT' then
    select fornitore, numero_fattura into v_fornitore, v_numero from public.fatture where id = new.fattura_id;
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.fattura_id, v_fornitore, v_numero, 'pagamento_aggiunto', jsonb_build_object('pagamento', to_jsonb(new)), auth.uid(), v_email, v_nome);
  elsif tg_op = 'DELETE' then
    select fornitore, numero_fattura into v_fornitore, v_numero from public.fatture where id = old.fattura_id;
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (old.fattura_id, v_fornitore, v_numero, 'pagamento_rimosso', jsonb_build_object('pagamento', to_jsonb(old)), auth.uid(), v_email, v_nome);
  end if;
  return null;
end; $$;

drop trigger if exists on_pagamenti_log on public.pagamenti;
create trigger on_pagamenti_log
  after insert or delete on public.pagamenti
  for each row execute procedure public.trg_pagamenti_log();

-- Una riga di log per ogni fattura toccata da una nota di credito (non una
-- per documento): risponde a "quali fatture si sono viste stornare" tanto
-- quanto "chi ha creato la nota", coerente con com'è organizzato il resto
-- del registro modifiche (sempre per fattura).
create or replace function public.trg_note_credito_righe_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_nome text; v_fornitore text; v_numero text; v_nc_numero text; v_nc_data date;
begin
  select email, nome into v_email, v_nome from public.log_utente_info();
  if tg_op = 'INSERT' then
    select fornitore, numero_fattura into v_fornitore, v_numero from public.fatture where id = new.fattura_id;
    select numero, data into v_nc_numero, v_nc_data from public.note_credito where id = new.nota_credito_id;
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.fattura_id, v_fornitore, v_numero, 'nota_credito_aggiunta',
      jsonb_build_object('importo', new.importo, 'nota_credito_numero', v_nc_numero, 'nota_credito_data', v_nc_data),
      auth.uid(), v_email, v_nome);
  elsif tg_op = 'DELETE' then
    select fornitore, numero_fattura into v_fornitore, v_numero from public.fatture where id = old.fattura_id;
    select numero, data into v_nc_numero, v_nc_data from public.note_credito where id = old.nota_credito_id;
    insert into public.log_modifiche (fattura_id, fornitore_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (old.fattura_id, v_fornitore, v_numero, 'nota_credito_rimossa',
      jsonb_build_object('importo', old.importo, 'nota_credito_numero', v_nc_numero, 'nota_credito_data', v_nc_data),
      auth.uid(), v_email, v_nome);
  end if;
  return null;
end; $$;

drop trigger if exists on_note_credito_righe_log on public.note_credito_righe;
create trigger on_note_credito_righe_log
  after insert or delete on public.note_credito_righe
  for each row execute procedure public.trg_note_credito_righe_log();

-- ---------- PROPOSTE DI PAGAMENTO ----------
-- L'operatore propone (importo, data prevista, metodo); solo l'admin può
-- confermarle (scrive il pagamento vero e proprio) o rifiutarle.
create table if not exists public.proposte_pagamento (
  id uuid primary key default gen_random_uuid(),
  fattura_id uuid not null references public.fatture(id) on delete cascade,
  importo numeric(12,2) not null check (importo > 0),
  data_prevista date,
  metodo text,
  note text,
  stato text not null default 'proposta' check (stato in ('proposta','confermata','rifiutata')),
  -- Nome/email salvati al momento della proposta (non solo l'id): restano
  -- leggibili anche se in futuro cambia il profilo, senza dover fare un
  -- embed su auth.users (non esposto da PostgREST).
  proposta_da uuid references auth.users(id),
  proposta_da_nome text,
  proposta_da_email text,
  decisa_da uuid references auth.users(id),
  decisa_da_nome text,
  decisa_il timestamptz,
  motivo_rifiuto text,
  pagamento_id uuid references public.pagamenti(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_proposte_fattura on public.proposte_pagamento(fattura_id);
create index if not exists idx_proposte_stato on public.proposte_pagamento(stato);

-- ============================================================
--  ROW LEVEL SECURITY
-- ============================================================
alter table public.profili           enable row level security;
alter table public.sezioni           enable row level security;
alter table public.autorizzazioni    enable row level security;
alter table public.consumi_api       enable row level security;
alter table public.fatture           enable row level security;
alter table public.pagamenti         enable row level security;
alter table public.note_credito       enable row level security;
alter table public.note_credito_righe enable row level security;
alter table public.proposte_pagamento enable row level security;
alter table public.ritenute_versamenti enable row level security;
alter table public.log_modifiche     enable row level security;
alter table public.impostazioni      enable row level security;

drop policy if exists prof_self on public.profili;
create policy prof_self on public.profili for select using (id = auth.uid());
drop policy if exists prof_admin_read on public.profili;
create policy prof_admin_read on public.profili for select using (public.e_super_admin());
-- Ciascuno corregge il proprio nome, ma non si tocca né il ruolo di portale né
-- il flag della password provvisoria: quest'ultimo lo spegne il trigger
-- on_auth_password_changed quando la password cambia sul serio (vedi sopra),
-- perché lasciarlo scrivere al client rendeva l'obbligo aggirabile con una
-- semplice PATCH.
drop policy if exists prof_update_self on public.profili;
create policy prof_update_self on public.profili for update
  using (id = auth.uid())
  -- Anche email e nome restano quelli che sono: li usa il registro
  -- modifiche (patch-2026-09-27-sicurezza.sql).
  with check (id = auth.uid() and (ruolo, deve_cambiare_password, email, nome) = (
    select p.ruolo, p.deve_cambiare_password, p.email, p.nome from public.profili p where p.id = auth.uid()));
-- Il super admin gestisce i profili dei colleghi dall'app (Impostazioni >
-- Utenti e autorizzazioni): abilitare chi è rimasto 'in_attesa', correggere un
-- nome. Non può però togliersi da solo il ruolo di super admin: senza questa
-- rete di sicurezza un clic distratto sull'ultimo super admin chiudeva fuori
-- tutti dalla gestione utenti, e si tornava per forza all'SQL Editor di
-- Supabase.
-- ...e non può nemmeno NOMINARE un altro super admin: il README lo dava già
-- per scontato ("quel ruolo si assegna solo dal database, altrimenti chi
-- gestisce gli utenti potrebbe auto-promuoversi"), ma la policy controllava
-- solo il caso dell'auto-declassamento — bastava una chiamata REST per
-- promuovere un complice, o sé stessi passando per un secondo account.
-- Conseguenza voluta: sulla riga di un altro super admin questa policy non
-- lascia passare alcun update, nemmeno del nome. Va bene: l'app non ne
-- propone (quelle righe non hanno né tendine né pulsante Sospendi) e un
-- ruolo che si assegna solo dall'SQL Editor si corregge nello stesso posto.
drop policy if exists prof_admin_update on public.profili;
create policy prof_admin_update on public.profili for update
  using (public.e_super_admin())
  with check (public.e_super_admin() and case
    when id = auth.uid() then ruolo = 'super_admin'   -- non ci si declassa da soli
    else ruolo <> 'super_admin'                        -- non si promuove nessuno
  end);

-- Le sezioni non sono un dato riservato (sono gli stessi nomi che si leggono
-- in home): l'elenco serve a chiunque abbia fatto il login per disegnare il
-- menu, comprese le card bloccate.
drop policy if exists sezioni_read on public.sezioni;
create policy sezioni_read on public.sezioni for select to authenticated using (true);

-- Il super admin spegne o riaccende la card di una sezione per chi non vi è
-- abilitato: può cambiare quella colonna e nient'altro.
revoke update on public.sezioni from authenticated;
grant update (nascosta) on public.sezioni to authenticated;
drop policy if exists sezioni_sa_update on public.sezioni;
create policy sezioni_sa_update on public.sezioni for update to authenticated
  using (public.e_super_admin()) with check (public.e_super_admin());

-- Ognuno legge i propri permessi (l'app li usa per capire cosa mostrare);
-- il super admin li legge e li scrive tutti.
drop policy if exists autor_self on public.autorizzazioni;
create policy autor_self on public.autorizzazioni for select using (utente_id = auth.uid());

-- Consumi: ognuno vede i propri (serve a capire un blocco per quota senza
-- aprire il database), il super admin vede tutto. Nessuno scrive da fuori:
-- l'unica scrittura passa da consuma_quota(), che e' security definer.
drop policy if exists consumi_self on public.consumi_api;
create policy consumi_self on public.consumi_api for select
  using (utente_id = auth.uid() or public.e_super_admin());

-- Incrementa il contatore di oggi e restituisce il valore raggiunto. Il
-- Worker la chiama col token dell'utente prima di spendere la quota: oltre
-- il limite risponde 429 e non chiama il servizio esterno. Incremento e
-- lettura nella stessa istruzione, altrimenti due schede aperte in
-- parallelo leggevano lo stesso numero e il tetto si aggirava.
create or replace function public.consuma_quota(p_endpoint text)
returns integer language sql volatile security definer set search_path = public as $$
  insert into public.consumi_api (utente_id, giorno, endpoint, conteggio)
  select auth.uid(), current_date, p_endpoint, 1
   -- solo i servizi con un tetto (functions/_lib/quota.js) e solo per chi
   -- ha un profilo attivo (patch-2026-09-27-sicurezza.sql)
   where p_endpoint in ('estrai-fattura', 'geocode', 'route', 'prezzo-eu', 'promemoria-prova')
     and exists (select 1 from public.profili p
                  where p.id = auth.uid() and p.ruolo in ('super_admin', 'utente'))
  on conflict (utente_id, giorno, endpoint)
    do update set conteggio = public.consumi_api.conteggio + 1
  returning conteggio;
$$;
revoke all on function public.consuma_quota(text) from public, anon;
grant execute on function public.consuma_quota(text) to authenticated;

-- Le righe vecchie non servono: si tengono due mesi, per poter guardare
-- indietro se qualcuno segnala di essere stato bloccato.
create or replace function public.pulisci_consumi_api()
returns void language sql volatile security definer set search_path = public as $$
  delete from public.consumi_api where giorno < current_date - 60;
$$;
-- Solo per chi amministra il database: non è una RPC.
revoke all on function public.pulisci_consumi_api() from public, anon, authenticated;
drop policy if exists autor_sa_read on public.autorizzazioni;
create policy autor_sa_read on public.autorizzazioni for select using (public.e_super_admin());
drop policy if exists autor_sa_write on public.autorizzazioni;
create policy autor_sa_write on public.autorizzazioni for all
  using (public.e_super_admin()) with check (public.e_super_admin());

drop policy if exists fatture_read on public.fatture;
create policy fatture_read on public.fatture for select using (public.puo_leggere());
drop policy if exists fatture_write on public.fatture;
create policy fatture_write on public.fatture for all
  using (public.puo_scrivere()) with check (public.puo_scrivere());

drop policy if exists pagamenti_read on public.pagamenti;
create policy pagamenti_read on public.pagamenti for select using (public.puo_leggere());
-- Registrare e rimuovere pagamenti è di chi ha accesso allo scadenziario,
-- operatore o admin (fino al 17/11/2026 solo l'admin: vedi
-- patch-2026-11-18-pagamenti-operatori.sql). created_by deve essere chi
-- scrive. Modificarli non può nessuno (patch-2026-11-30-sicurezza.sql):
-- l'app non lo fa, e il registro modifiche traccia solo aggiunte e
-- rimozioni; per correggere un pagamento lo si rimuove e lo si riaggiunge.
drop policy if exists pagamenti_write on public.pagamenti;
drop policy if exists pagamenti_insert on public.pagamenti;
create policy pagamenti_insert on public.pagamenti for insert
  with check (public.puo_scrivere() and created_by = auth.uid());
drop policy if exists pagamenti_update on public.pagamenti;
drop policy if exists pagamenti_delete on public.pagamenti;
create policy pagamenti_delete on public.pagamenti for delete
  using (public.puo_scrivere());

-- Un pagamento registrato direttamente chiude l'unica proposta ancora in
-- attesa per quella fattura (vedi pagamenti.add in js/data/store.js). È una
-- funzione e non un UPDATE dal client perché le RLS delle proposte lasciano
-- decidere solo l'admin: per l'operatore la proposta restava aperta, e
-- confermarla dopo faceva un pagamento doppio.
create or replace function public.chiudi_proposta_unica(p_pagamento_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_fattura uuid; v_ids uuid[]; v_nome text;
begin
  if not public.puo_scrivere() then raise exception 'Non autorizzato'; end if;
  select fattura_id into v_fattura from public.pagamenti
    where id = p_pagamento_id and created_by = auth.uid();
  if v_fattura is null then return null; end if;
  select array_agg(id) into v_ids from public.proposte_pagamento
    where fattura_id = v_fattura and stato = 'proposta';
  if coalesce(array_length(v_ids, 1), 0) <> 1 then return null; end if;
  select nome into v_nome from public.log_utente_info();
  update public.proposte_pagamento
     set stato = 'confermata', pagamento_id = p_pagamento_id,
         decisa_da = auth.uid(), decisa_da_nome = v_nome, decisa_il = now()
   where id = v_ids[1] and stato = 'proposta';
  return v_ids[1];
end; $$;
revoke execute on function public.chiudi_proposta_unica(uuid) from public, anon;
grant execute on function public.chiudi_proposta_unica(uuid) to authenticated;

-- Il versamento delle ritenute è un pagamento vero: lo segna solo l'admin.
drop policy if exists ritenute_versamenti_read on public.ritenute_versamenti;
create policy ritenute_versamenti_read on public.ritenute_versamenti for select using (public.puo_leggere());
drop policy if exists ritenute_versamenti_write on public.ritenute_versamenti;
create policy ritenute_versamenti_write on public.ritenute_versamenti for all
  using (public.e_admin()) with check (public.e_admin());

-- Le note di credito sono documenti ricevuti dai fornitori: anche
-- l'operatore può registrarle, come fa con le fatture e i pagamenti.
drop policy if exists note_credito_read on public.note_credito;
create policy note_credito_read on public.note_credito for select using (public.puo_leggere());
drop policy if exists note_credito_write on public.note_credito;
create policy note_credito_write on public.note_credito for all
  using (public.puo_scrivere()) with check (public.puo_scrivere());

drop policy if exists note_credito_righe_read on public.note_credito_righe;
create policy note_credito_righe_read on public.note_credito_righe for select using (public.puo_leggere());
-- Le righe si aggiungono e si tolgono, non si modificano: il registro
-- modifiche traccia solo quelle due cose (patch-2026-11-30-sicurezza.sql).
drop policy if exists note_credito_righe_write on public.note_credito_righe;
drop policy if exists note_credito_righe_insert on public.note_credito_righe;
create policy note_credito_righe_insert on public.note_credito_righe for insert
  with check (public.puo_scrivere());
drop policy if exists note_credito_righe_delete on public.note_credito_righe;
create policy note_credito_righe_delete on public.note_credito_righe for delete
  using (public.puo_scrivere());

-- Lettura: l'admin vede tutte le proposte, l'operatore solo le proprie, il
-- lettore (sola visualizzazione) tutte, senza poterle toccare.
drop policy if exists proposte_read on public.proposte_pagamento;
create policy proposte_read on public.proposte_pagamento for select
  using (public.e_admin()
         or public.ruolo_sezione('scadenziario') = 'lettore'
         or (proposta_da = auth.uid() and public.puo_leggere()));
-- Creazione: chiunque possa scrivere (admin/operatore) può proporre, ma solo
-- a proprio nome (non si può proporre "per conto di" un collega).
drop policy if exists proposte_insert on public.proposte_pagamento;
create policy proposte_insert on public.proposte_pagamento for insert
  with check (
    public.puo_scrivere() and proposta_da = auth.uid()
    and stato = 'proposta'
    and decisa_da is null and decisa_da_nome is null and decisa_il is null
    and motivo_rifiuto is null and pagamento_id is null
  );
-- Conferma/rifiuto: solo l'admin può cambiare stato/esito di una proposta.
drop policy if exists proposte_update_admin on public.proposte_pagamento;
create policy proposte_update_admin on public.proposte_pagamento for update
  using (public.e_admin()) with check (public.e_admin());
-- Ritiro: l'autore può cancellare una propria proposta finché è ancora in
-- attesa (non più se l'admin l'ha già confermata o rifiutata).
drop policy if exists proposte_delete_own on public.proposte_pagamento;
create policy proposte_delete_own on public.proposte_pagamento for delete
  using (proposta_da = auth.uid() and stato = 'proposta' and public.puo_scrivere());
drop policy if exists proposte_delete_admin on public.proposte_pagamento;
create policy proposte_delete_admin on public.proposte_pagamento for delete
  using (public.e_admin());

-- Il log è sola lettura per gli admin: nessuna policy di insert/update/delete
-- per il ruolo authenticated, quindi solo le funzioni trigger (security
-- definer) possono scriverci, mai un client anche in caso di bug lato app.
drop policy if exists log_admin_read on public.log_modifiche;
create policy log_admin_read on public.log_modifiche for select using (public.e_admin());

-- Le impostazioni le leggono tutti gli abilitati (servono per calcolare la
-- scadenza di default), ma solo gli admin possono modificarle. Niente insert/
-- delete: la riga è seminata dallo schema stesso e resta unica per il vincolo
-- id=1.
drop policy if exists impostazioni_read on public.impostazioni;
create policy impostazioni_read on public.impostazioni for select using (public.puo_leggere());
drop policy if exists impostazioni_write on public.impostazioni;
create policy impostazioni_write on public.impostazioni for update
  using (public.e_admin()) with check (public.e_admin());

-- ============================================================
--  FATTURE ATTIVE (emesse ai clienti) — sezione indipendente
-- ============================================================

-- ---------- FATTURE ATTIVE ----------
create table if not exists public.fatture_attive (
  id uuid primary key default gen_random_uuid(),
  cliente text not null,
  numero_fattura text,
  data_fattura date,
  importo numeric(12,2) not null check (importo > 0),
  -- 'stornata' = chiusa da una nota di credito emessa che copre da sola
  -- l'intero importo, non da un incasso vero: se c'è di mezzo anche un incasso
  -- reale la fattura resta 'incassata'. Vedi note_credito_attive più sotto.
  stato text not null default 'da_incassare' check (stato in ('da_incassare','incassata_parziale','incassata','stornata')),
  metodo_incasso text,          -- bonifico / riba / rid / contanti / altro
  note text,
  -- Data dell'ultimo sollecito di pagamento inviato al cliente: campo
  -- puramente informativo, aggiornato a mano da chi invia il sollecito.
  data_sollecito date,
  estratta_da_ai boolean default false,
  -- Partita IVA (o codice fiscale) del cliente: vedi la colonna gemella di fatture.
  partita_iva text,
  created_by uuid references auth.users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_fatture_attive_partita_iva on public.fatture_attive(partita_iva);
create index if not exists idx_fatture_attive_data on public.fatture_attive(data_fattura);
create index if not exists idx_fatture_attive_stato on public.fatture_attive(stato);
create index if not exists idx_fatture_attive_cliente on public.fatture_attive(cliente);

-- ---------- INCASSI (acconti / rate ricevute dal cliente) ----------
create table if not exists public.incassi (
  id uuid primary key default gen_random_uuid(),
  fattura_attiva_id uuid not null references public.fatture_attive(id) on delete cascade,
  importo numeric(12,2) not null check (importo > 0),
  data_incasso date not null,
  metodo text,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);
create index if not exists idx_incassi_fattura on public.incassi(fattura_attiva_id);

-- ---------- NOTE DI CREDITO EMESSE ----------
-- Come per le passive: una nota di credito (testata) può stornare più
-- fatture attive insieme, ciascuna per una quota diversa.
create table if not exists public.note_credito_attive (
  id uuid primary key default gen_random_uuid(),
  numero text,
  data date not null,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.note_credito_attive_righe (
  id uuid primary key default gen_random_uuid(),
  nota_credito_attiva_id uuid not null references public.note_credito_attive(id) on delete cascade,
  fattura_attiva_id uuid not null references public.fatture_attive(id) on delete cascade,
  importo numeric(12,2) not null check (importo > 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_ncar_nota on public.note_credito_attive_righe(nota_credito_attiva_id);
create index if not exists idx_ncar_fattura on public.note_credito_attive_righe(fattura_attiva_id);

-- Ricalcola lo stato della fattura attiva in base a incassi E note di
-- credito collegate. L'UPDATE avviene solo se lo stato cambia davvero,
-- altrimenti scatterebbe il trigger di audit generando una riga 'modifica'
-- fittizia accanto a ogni 'incasso_aggiunto'/'incasso_rimosso'.
create or replace function public.ricalcola_stato_fattura_attiva(p_fattura_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_importo  numeric(12,2);
  v_incassato numeric(12,2);
  v_stornato numeric(12,2);
  v_stato    text;
begin
  select importo into v_importo from public.fatture_attive where id = p_fattura_id;
  if v_importo is null then return; end if;
  select coalesce(sum(importo),0) into v_incassato from public.incassi                    where fattura_attiva_id = p_fattura_id;
  select coalesce(sum(importo),0) into v_stornato  from public.note_credito_attive_righe  where fattura_attiva_id = p_fattura_id;
  v_stato := case
    when (v_incassato + v_stornato) <= 0          then 'da_incassare'
    when (v_incassato + v_stornato) <  v_importo  then 'incassata_parziale'
    when v_stornato >= v_importo                  then 'stornata'
    else                                                'incassata'
  end;
  update public.fatture_attive
     set stato = v_stato, updated_at = now()
   where id = p_fattura_id
     and stato is distinct from v_stato;
end; $$;

create or replace function public.trg_incassi_ricalcola()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.ricalcola_stato_fattura_attiva(old.fattura_attiva_id);
  else
    perform public.ricalcola_stato_fattura_attiva(new.fattura_attiva_id);
  end if;
  return null;
end; $$;

drop trigger if exists on_incasso_change on public.incassi;
create trigger on_incasso_change
  after insert or update or delete on public.incassi
  for each row execute procedure public.trg_incassi_ricalcola();

create or replace function public.trg_note_credito_attive_righe_ricalcola()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.ricalcola_stato_fattura_attiva(old.fattura_attiva_id);
  elsif tg_op = 'UPDATE' then
    perform public.ricalcola_stato_fattura_attiva(new.fattura_attiva_id);
    if new.fattura_attiva_id is distinct from old.fattura_attiva_id then
      perform public.ricalcola_stato_fattura_attiva(old.fattura_attiva_id);
    end if;
  else
    perform public.ricalcola_stato_fattura_attiva(new.fattura_attiva_id);
  end if;
  return null;
end; $$;

drop trigger if exists on_nota_credito_attiva_riga_change on public.note_credito_attive_righe;
create trigger on_nota_credito_attiva_riga_change
  after insert or update or delete on public.note_credito_attive_righe
  for each row execute procedure public.trg_note_credito_attive_righe_ricalcola();

-- Se cambia l'importo della fattura, lo stato va ricalcolato confrontandolo
-- con incassi e note di credito già registrati (stessa ragione delle passive:
-- senza questo, correggendo l'importo di una fattura già incassata lo stato
-- resterebbe 'incassata' pur avendo un residuo).
create or replace function public.trg_fatture_attive_stato()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_incassato numeric(12,2); v_stornato numeric(12,2);
begin
  if new.importo is distinct from old.importo then
    select coalesce(sum(importo),0) into v_incassato
      from public.incassi where fattura_attiva_id = new.id;
    select coalesce(sum(importo),0) into v_stornato
      from public.note_credito_attive_righe where fattura_attiva_id = new.id;
    new.stato := case
      when (v_incassato + v_stornato) <= 0           then 'da_incassare'
      when (v_incassato + v_stornato) <  new.importo then 'incassata_parziale'
      when v_stornato >= new.importo                 then 'stornata'
      else                                                 'incassata'
    end;
  end if;
  return new;
end; $$;

drop trigger if exists on_fattura_attiva_importo_change on public.fatture_attive;
create trigger on_fattura_attiva_importo_change
  before update on public.fatture_attive
  for each row execute procedure public.trg_fatture_attive_stato();

drop trigger if exists on_fatture_attive_updated_at on public.fatture_attive;
create trigger on_fatture_attive_updated_at
  before update on public.fatture_attive
  for each row execute procedure public.trg_fatture_updated_at();  -- funzione generica già definita per le fatture passive

-- ---------- LOG MODIFICHE FATTURE ATTIVE (audit trail, sola lettura per admin) ----------
create table if not exists public.log_modifiche_attive (
  id uuid primary key default gen_random_uuid(),
  fattura_attiva_id uuid,          -- niente FK: la riga deve restare leggibile anche dopo la cancellazione
  cliente_snapshot text,
  numero_snapshot text,
  azione text not null check (azione in ('creazione','modifica','cancellazione','incasso_aggiunto','incasso_rimosso','nota_credito_aggiunta','nota_credito_rimossa')),
  dettagli jsonb,
  utente_id uuid,
  utente_email text,
  utente_nome text,
  created_at timestamptz default now()
);
create index if not exists idx_log_attive_fattura on public.log_modifiche_attive(fattura_attiva_id);
create index if not exists idx_log_attive_created on public.log_modifiche_attive(created_at desc);

create or replace function public.trg_fatture_attive_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_nome text;
begin
  select email, nome into v_email, v_nome from public.log_utente_info();  -- funzione generica già definita per le passive
  if tg_op = 'INSERT' then
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.id, new.cliente, new.numero_fattura, 'creazione', jsonb_build_object('nuovo', to_jsonb(new)), auth.uid(), v_email, v_nome);
  elsif tg_op = 'UPDATE' then
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.id, new.cliente, new.numero_fattura, 'modifica', jsonb_build_object('prima', to_jsonb(old), 'dopo', to_jsonb(new)), auth.uid(), v_email, v_nome);
  elsif tg_op = 'DELETE' then
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (old.id, old.cliente, old.numero_fattura, 'cancellazione', jsonb_build_object('rimosso', to_jsonb(old)), auth.uid(), v_email, v_nome);
  end if;
  return null;
end; $$;

drop trigger if exists on_fatture_attive_log on public.fatture_attive;
create trigger on_fatture_attive_log
  after insert or update or delete on public.fatture_attive
  for each row execute procedure public.trg_fatture_attive_log();

create or replace function public.trg_incassi_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_nome text; v_cliente text; v_numero text;
begin
  select email, nome into v_email, v_nome from public.log_utente_info();
  if tg_op = 'INSERT' then
    select cliente, numero_fattura into v_cliente, v_numero from public.fatture_attive where id = new.fattura_attiva_id;
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.fattura_attiva_id, v_cliente, v_numero, 'incasso_aggiunto', jsonb_build_object('incasso', to_jsonb(new)), auth.uid(), v_email, v_nome);
  elsif tg_op = 'DELETE' then
    select cliente, numero_fattura into v_cliente, v_numero from public.fatture_attive where id = old.fattura_attiva_id;
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (old.fattura_attiva_id, v_cliente, v_numero, 'incasso_rimosso', jsonb_build_object('incasso', to_jsonb(old)), auth.uid(), v_email, v_nome);
  end if;
  return null;
end; $$;

drop trigger if exists on_incassi_log on public.incassi;
create trigger on_incassi_log
  after insert or delete on public.incassi
  for each row execute procedure public.trg_incassi_log();

create or replace function public.trg_note_credito_attive_righe_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_nome text; v_cliente text; v_numero text; v_nc_numero text; v_nc_data date;
begin
  select email, nome into v_email, v_nome from public.log_utente_info();
  if tg_op = 'INSERT' then
    select cliente, numero_fattura into v_cliente, v_numero from public.fatture_attive where id = new.fattura_attiva_id;
    select numero, data into v_nc_numero, v_nc_data from public.note_credito_attive where id = new.nota_credito_attiva_id;
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (new.fattura_attiva_id, v_cliente, v_numero, 'nota_credito_aggiunta',
      jsonb_build_object('importo', new.importo, 'nota_credito_numero', v_nc_numero, 'nota_credito_data', v_nc_data),
      auth.uid(), v_email, v_nome);
  elsif tg_op = 'DELETE' then
    select cliente, numero_fattura into v_cliente, v_numero from public.fatture_attive where id = old.fattura_attiva_id;
    select numero, data into v_nc_numero, v_nc_data from public.note_credito_attive where id = old.nota_credito_attiva_id;
    insert into public.log_modifiche_attive (fattura_attiva_id, cliente_snapshot, numero_snapshot, azione, dettagli, utente_id, utente_email, utente_nome)
    values (old.fattura_attiva_id, v_cliente, v_numero, 'nota_credito_rimossa',
      jsonb_build_object('importo', old.importo, 'nota_credito_numero', v_nc_numero, 'nota_credito_data', v_nc_data),
      auth.uid(), v_email, v_nome);
  end if;
  return null;
end; $$;

drop trigger if exists on_note_credito_attive_righe_log on public.note_credito_attive_righe;
create trigger on_note_credito_attive_righe_log
  after insert or delete on public.note_credito_attive_righe
  for each row execute procedure public.trg_note_credito_attive_righe_log();

-- ============================================================
--  ROW LEVEL SECURITY
-- ============================================================
alter table public.fatture_attive           enable row level security;
alter table public.incassi                  enable row level security;
alter table public.note_credito_attive      enable row level security;
alter table public.note_credito_attive_righe enable row level security;
alter table public.log_modifiche_attive     enable row level security;

drop policy if exists fatture_attive_read on public.fatture_attive;
create policy fatture_attive_read on public.fatture_attive for select using (public.puo_leggere());
drop policy if exists fatture_attive_write on public.fatture_attive;
create policy fatture_attive_write on public.fatture_attive for all
  using (public.puo_scrivere()) with check (public.puo_scrivere());

-- A differenza dei pagamenti delle fatture passive (dove scrive solo
-- l'admin, tramite un flusso di proposte separato), qui non è previsto un
-- sistema di proposte: anche l'operatore registra direttamente gli incassi,
-- come già fa con le note di credito. Registrarli e rimuoverli, non
-- modificarli: il registro modifiche delle attive traccia solo quelle due
-- cose (patch-2026-11-30-sicurezza.sql). Vale anche per le righe delle note
-- di credito qui sotto.
drop policy if exists incassi_read on public.incassi;
create policy incassi_read on public.incassi for select using (public.puo_leggere());
drop policy if exists incassi_write on public.incassi;
drop policy if exists incassi_insert on public.incassi;
create policy incassi_insert on public.incassi for insert
  with check (public.puo_scrivere());
drop policy if exists incassi_delete on public.incassi;
create policy incassi_delete on public.incassi for delete
  using (public.puo_scrivere());

drop policy if exists note_credito_attive_read on public.note_credito_attive;
create policy note_credito_attive_read on public.note_credito_attive for select using (public.puo_leggere());
drop policy if exists note_credito_attive_write on public.note_credito_attive;
create policy note_credito_attive_write on public.note_credito_attive for all
  using (public.puo_scrivere()) with check (public.puo_scrivere());

drop policy if exists note_credito_attive_righe_read on public.note_credito_attive_righe;
create policy note_credito_attive_righe_read on public.note_credito_attive_righe for select using (public.puo_leggere());
drop policy if exists note_credito_attive_righe_write on public.note_credito_attive_righe;
drop policy if exists note_credito_attive_righe_insert on public.note_credito_attive_righe;
create policy note_credito_attive_righe_insert on public.note_credito_attive_righe for insert
  with check (public.puo_scrivere());
drop policy if exists note_credito_attive_righe_delete on public.note_credito_attive_righe;
create policy note_credito_attive_righe_delete on public.note_credito_attive_righe for delete
  using (public.puo_scrivere());

-- Sola lettura per gli admin, come il registro modifiche delle passive:
-- nessuna policy di insert/update/delete per authenticated, solo i trigger
-- (security definer) possono scriverci.
drop policy if exists log_attive_admin_read on public.log_modifiche_attive;
create policy log_attive_admin_read on public.log_modifiche_attive for select using (public.e_admin());

-- ============================================================
--  SEZIONE TRASPORTI (preventivi trasporti sanitari fuori Genova)
--  Arrivata nel portale dal gestionale preventivo-trasporti, che aveva un
--  progetto Supabase tutto suo. Vedi patch-2026-09-01-trasporti.sql (tabelle)
--  ed export-trasporti.sql (travaso dei dati dal vecchio progetto).
-- ============================================================
create table if not exists public.preventivi (
  id uuid primary key default gen_random_uuid(),
  titolo text,
  cliente text,
  data_servizio date,
  stato text not null default 'bozza' check (stato in ('bozza','inviato','confermato','annullato')),
  note text,
  tappe jsonb default '[]'::jsonb,        -- destinazioni [{label,lon,lat,iso2,iso3,paese}]
  andata_ritorno boolean default true,
  km_auto boolean default true,
  km_totali numeric(10,1),
  paese_dest text,                        -- ISO alpha-2 destinazione
  paese_dest_nome text,
  input jsonb,                            -- tutti i parametri di calcolo
  risultato jsonb,                        -- spesaReale, addebito, margine, ...
  created_by uuid references auth.users(id),
  -- Autore dei preventivi importati dal vecchio gestionale: la' gli utenti
  -- erano account di un ALTRO progetto Supabase e i loro id qui non esistono.
  created_by_email text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_prev_created on public.preventivi(created_at desc);
create index if not exists idx_prev_stato on public.preventivi(stato);

-- Parametri di calcolo, parco mezzi e prezzi carburante: una riga sola.
create table if not exists public.impostazioni_trasferte (
  id text primary key default 'default',
  dati jsonb not null,
  updated_at timestamptz default now()
);

-- Chi ha accesso alla sezione trasporti legge e scrive. Le impostazioni le
-- modifica anche l'operatore (sono i parametri del preventivo di tutti i
-- giorni, non una configurazione di sistema): era cosi' nel gestionale di
-- provenienza ed e' rimasto cosi'.
alter table public.preventivi             enable row level security;
alter table public.impostazioni_trasferte enable row level security;

drop policy if exists prev_read on public.preventivi;
create policy prev_read on public.preventivi for select using (public.accede_a('trasporti'));
-- Scrivere: chiunque acceda ai trasporti. Eliminare: solo l'admin della
-- sezione, come per assistenze e formazione (patch-2026-11-29-trasporti-cancellazione.sql).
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

drop policy if exists imp_trasf_read on public.impostazioni_trasferte;
create policy imp_trasf_read on public.impostazioni_trasferte for select using (public.accede_a('trasporti'));
-- Una riga sola di configurazione: si inserisce (l'app salva con un upsert,
-- cioè INSERT ... ON CONFLICT DO UPDATE) e si modifica, non si cancella
-- (patch-2026-11-30-sicurezza.sql). Lo stesso per assistenze e formazione.
drop policy if exists imp_trasf_write on public.impostazioni_trasferte;
drop policy if exists imp_trasf_insert on public.impostazioni_trasferte;
create policy imp_trasf_insert on public.impostazioni_trasferte for insert
  with check (public.accede_a('trasporti'));
drop policy if exists imp_trasf_update on public.impostazioni_trasferte;
create policy imp_trasf_update on public.impostazioni_trasferte for update
  using (public.accede_a('trasporti')) with check (public.accede_a('trasporti'));

-- ============================================================
--  NOTA: dopo aver eseguito lo schema, promuovi il tuo utente a super admin
--  (e' l'unico ruolo che non si assegna dall'app):
--    update public.profili set ruolo='super_admin' where email='tua@email';
--  Da li' in poi utenti e permessi si gestiscono dal portale, in
--  Impostazioni > Utenti e autorizzazioni. A mano si farebbe cosi':
--    update public.profili set ruolo='utente' where email='collega@cri.it';
--    insert into public.autorizzazioni (utente_id, sezione, ruolo)
--      select id, 'scadenziario', 'operatore' from public.profili
--      where email='collega@cri.it';
--
--  Ricorda inoltre di disattivare le iscrizioni pubbliche:
--    Authentication > Sign In / Providers > Allow new users to sign up = OFF
-- ============================================================

-- ============================================================
--  SEZIONE ASSISTENZE SANITARIE (generatore di preventivi)
--  Vedi patch-2026-09-02-assistenze.sql.
-- ============================================================
create table if not exists public.preventivi_assistenze (
  id uuid primary key default gen_random_uuid(),
  cliente text,
  cliente_indirizzo text,
  cliente_cf text,
  referente text,
  referente_email text,
  referente_telefono text,
  oggetto text,
  luogo text,
  data_documento date,
  stato text not null default 'bozza' check (stato in ('bozza','inviato','confermato','annullato')),
  -- Voci del tariffario usate in QUESTO preventivo, col prezzo del momento:
  -- [{id, nome, tipo: 'oraria'|'fissa', prezzo}]. Sono una copia, non un
  -- riferimento: un preventivo gia' inviato deve continuare a mostrare i
  -- prezzi con cui e' stato fatto anche se il tariffario cambia.
  voci jsonb not null default '[]'::jsonb,
  -- Calendario: una riga per turno. [{data, dalle, alle, qta: {voceId: n}, note}]
  calendario jsonb not null default '[]'::jsonb,
  -- Sconti: due campi indipendenti, utilizzabili anche insieme. La
  -- percentuale si calcola sul totale, l'importo fisso si toglie da quello
  -- che resta. La colonna 'totale' e' sempre il netto, cioe' quanto il
  -- cliente paga davvero.
  sconto_percentuale numeric(5,2) check (sconto_percentuale >= 0 and sconto_percentuale <= 100),
  sconto_valore numeric(12,2) check (sconto_valore >= 0),
  note text,
  totale numeric(12,2),
  created_by uuid references auth.users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_prev_ass_created on public.preventivi_assistenze(created_at desc);
create index if not exists idx_prev_ass_stato on public.preventivi_assistenze(stato);

-- Tariffario e testi fissi del documento: una riga sola.
create table if not exists public.impostazioni_assistenze (
  id text primary key default 'default',
  dati jsonb not null,
  updated_at timestamptz default now()
);

alter table public.preventivi_assistenze   enable row level security;
alter table public.impostazioni_assistenze enable row level security;

-- Leggere, inserire e modificare sono il lavoro di tutti i giorni e li fa
-- chiunque abbia accesso alla sezione; CANCELLARE no, resta agli admin: di un
-- preventivo eliminato non resta niente, e un operatore poteva buttare via
-- quello preparato da un collega. Il cestino nascosto nell'app è solo cortesia
-- verso l'utente, la regola che conta è questa.
--
-- Questo blocco era rimasto indietro rispetto a
-- patch-2026-09-03-assistenze-cancellazione.sql, che aveva già sostituito
-- l'unica policy "for all" con le tre separate: un database creato da zero con
-- questo file nasceva quindi SENZA la restrizione, e rieseguire schema.sql su
-- un database aggiornato la riapriva (le policy permissive si sommano, quindi
-- un "for all" rimesso qui avrebbe ridato il permesso di cancellare anche
-- accanto a prev_ass_delete).
drop policy if exists prev_ass_read on public.preventivi_assistenze;
create policy prev_ass_read on public.preventivi_assistenze for select using (public.accede_a('assistenze'));
-- La vecchia policy unica: si toglie sempre, anche su un database nuovo dove
-- non è mai esistita, così un file eseguito due volte non lascia in giro un
-- permesso più largo di quello voluto.
drop policy if exists prev_ass_write on public.preventivi_assistenze;
drop policy if exists prev_ass_insert on public.preventivi_assistenze;
create policy prev_ass_insert on public.preventivi_assistenze for insert
  with check (public.accede_a('assistenze'));
drop policy if exists prev_ass_update on public.preventivi_assistenze;
create policy prev_ass_update on public.preventivi_assistenze for update
  using (public.accede_a('assistenze')) with check (public.accede_a('assistenze'));
drop policy if exists prev_ass_delete on public.preventivi_assistenze;
create policy prev_ass_delete on public.preventivi_assistenze for delete
  using (public.e_admin_sezione('assistenze'));

-- Tariffario e testi del documento li modifica chiunque abbia accesso alla
-- sezione, operatori compresi: sono i parametri con cui si fanno i preventivi
-- tutti i giorni, non una configurazione di sistema — stessa scelta fatta per
-- le impostazioni dei trasporti, e diversa da quelle dello SCADENZIARIO (dove
-- servono i permessi di admin). E' voluto, ma non era scritto da nessuna
-- parte: se un domani il tariffario deve diventare materia da soli admin,
-- basta sostituire accede_a('assistenze') con e_admin_sezione('assistenze')
-- nelle policy di inserimento e modifica qui sotto e aggiungere il controllo
-- del ruolo in js/assistenze/views/impostazioni.js. Cancellare la riga non
-- lo può nessuno (patch-2026-11-30-sicurezza.sql).
drop policy if exists imp_ass_read on public.impostazioni_assistenze;
create policy imp_ass_read on public.impostazioni_assistenze for select using (public.accede_a('assistenze'));
drop policy if exists imp_ass_write on public.impostazioni_assistenze;
drop policy if exists imp_ass_insert on public.impostazioni_assistenze;
create policy imp_ass_insert on public.impostazioni_assistenze for insert
  with check (public.accede_a('assistenze'));
drop policy if exists imp_ass_update on public.impostazioni_assistenze;
create policy imp_ass_update on public.impostazioni_assistenze for update
  using (public.accede_a('assistenze')) with check (public.accede_a('assistenze'));

-- ============================================================
--  ELIMINAZIONE DI UN UTENTE — chiavi esterne verso auth.users
--  (equivalente di supabase/patch-2026-09-05-elimina-utente.sql, tenuto
--  qui in fondo perché deve girare dopo la creazione di TUTTE le tabelle)
--
--  Le colonne che indicano chi ha inserito una riga (created_by, e
--  analoghe: proposta_da, decisa_da, richiesto_da, assegnata_da) puntano
--  ad auth.users. Lasciate senza regola di cancellazione impedirebbero di
--  eliminare un utente che abbia mai inserito qualcosa — cioè chiunque —
--  facendo fallire /api/elimina-utente con una violazione di chiave
--  esterna. Portandole a ON DELETE SET NULL l'account si può cancellare e
--  i dati restano tutti: perdono soltanto l'indicazione dell'autore.
--
--  Restano fuori, di proposito, profili.id e autorizzazioni.utente_id
--  (già ON DELETE CASCADE: profilo e permessi devono sparire con
--  l'account) e i log, che non hanno chiave esterna e conservano email e
--  nome come testo.
-- ============================================================
do $$
declare r record;
begin
  for r in
    select c.conname,
           c.conrelid::regclass::text as tabella,
           a.attname                  as colonna
      from pg_constraint c
      join pg_attribute a
        on a.attrelid = c.conrelid
       and a.attnum   = c.conkey[1]
     where c.contype      = 'f'
       and c.confrelid    = 'auth.users'::regclass
       and c.connamespace = 'public'::regnamespace
       and array_length(c.conkey, 1) = 1
       and c.confdeltype in ('a', 'r')
       and not a.attnotnull
  loop
    execute format('alter table %s drop constraint %I', r.tabella, r.conname);
    execute format(
      'alter table %s add constraint %I foreign key (%I) references auth.users(id) on delete set null',
      r.tabella, r.conname, r.colonna);
  end loop;
end $$;

-- ============================================================
--  RUBRICA DEI CLIENTI DELLE ASSISTENZE SANITARIE
--  Vedi patch-2026-09-03-assistenze-rubrica.sql. Mancava in questo file: su
--  un database creato da zero la sezione assistenze funzionava, ma "Scegli
--  dalla rubrica" e "Salva in rubrica" rispondevano con un errore, perche' la
--  tabella non veniva mai creata.
-- ============================================================
create table if not exists public.clienti_assistenze (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cf text,                       -- codice fiscale o partita IVA
  indirizzo text,
  referente text,
  referente_email text,
  referente_telefono text,
  note text,                     -- promemoria interni, non finiscono nel documento
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create unique index if not exists idx_clienti_ass_nome
  on public.clienti_assistenze (lower(btrim(nome)));

alter table public.clienti_assistenze enable row level security;
drop policy if exists clienti_ass_read on public.clienti_assistenze;
create policy clienti_ass_read on public.clienti_assistenze for select
  using (public.accede_a('assistenze'));
-- Eliminare una scheda è dell'admin; chi l'ha appena inserita può toglierla
-- nei primi 15 minuti (patch-2026-11-30-sicurezza.sql). Lo stesso vale per
-- la rubrica della formazione, i dipendenti e gli straordinari, gli impegni
-- e le idee del Direttore, i movimenti di Analisi: autore e data di
-- creazione li scrive il database (trigger on_<tabella>_autore e
-- on_<tabella>_creazione), quindi la finestra non si allunga dal browser.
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

-- ============================================================
--  SEZIONE FORMAZIONE ESTERNA (generatore di preventivi per i corsi)
--  Vedi patch-2026-09-06-formazione.sql.
-- ============================================================
create table if not exists public.preventivi_formazione (
  id uuid primary key default gen_random_uuid(),
  cliente text,
  cliente_indirizzo text,
  cliente_cf text,
  referente text,
  referente_email text,
  referente_telefono text,
  -- Il protocollo lo scrive chi prepara il documento, quando serve: la
  -- numerazione la tiene il registro di protocollo del Comitato, non l'app.
  protocollo text,
  oggetto text,
  data_documento date,
  stato text not null default 'bozza' check (stato in ('bozza','inviato','confermato','annullato')),
  -- I corsi proposti, copiati dal catalogo con i valori del momento:
  -- [{id, nome, durata, attestato, sigla, discenti, listino, prezzo}].
  -- 'listino' e' il prezzo pieno, 'prezzo' quello riservato al cliente.
  righe jsonb not null default '[]'::jsonb,
  -- La maggiorazione di trasferta entra nel totale solo con sede_tipo='cliente'.
  sede_tipo text not null default 'nostra' check (sede_tipo in ('nostra','cliente')),
  sede text,
  trasferta numeric(12,2) check (trasferta >= 0),
  -- 'nessuno' non stampa nulla, 'esente' e 'soggetto' stampano la frase
  -- configurata in Impostazioni; con 'soggetto' l'IVA si calcola sul netto.
  regime_iva text not null default 'nessuno' check (regime_iva in ('nessuno','esente','soggetto')),
  sconto_percentuale numeric(5,2) check (sconto_percentuale >= 0 and sconto_percentuale <= 100),
  sconto_valore numeric(12,2) check (sconto_valore >= 0),
  note text,
  totale numeric(12,2),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_prev_form_created on public.preventivi_formazione(created_at desc);
create index if not exists idx_prev_form_stato on public.preventivi_formazione(stato);

create table if not exists public.clienti_formazione (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cf text,
  indirizzo text,
  referente text,
  referente_email text,
  referente_telefono text,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create unique index if not exists idx_clienti_form_nome
  on public.clienti_formazione (lower(btrim(nome)));

create table if not exists public.impostazioni_formazione (
  id text primary key default 'default',
  dati jsonb not null,
  updated_at timestamptz default now()
);

alter table public.preventivi_formazione   enable row level security;
alter table public.clienti_formazione      enable row level security;
alter table public.impostazioni_formazione enable row level security;

-- Cancellare un preventivo resta agli admin di sezione, come nelle
-- assistenze; il resto lo fa chiunque abbia accesso alla sezione.
drop policy if exists prev_form_read on public.preventivi_formazione;
create policy prev_form_read on public.preventivi_formazione for select
  using (public.accede_a('formazione'));
drop policy if exists prev_form_insert on public.preventivi_formazione;
create policy prev_form_insert on public.preventivi_formazione for insert
  with check (public.accede_a('formazione'));
drop policy if exists prev_form_update on public.preventivi_formazione;
create policy prev_form_update on public.preventivi_formazione for update
  using (public.accede_a('formazione')) with check (public.accede_a('formazione'));
drop policy if exists prev_form_delete on public.preventivi_formazione;
create policy prev_form_delete on public.preventivi_formazione for delete
  using (public.e_admin_sezione('formazione'));

drop policy if exists clienti_form_read on public.clienti_formazione;
create policy clienti_form_read on public.clienti_formazione for select
  using (public.accede_a('formazione'));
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

drop policy if exists imp_form_read on public.impostazioni_formazione;
create policy imp_form_read on public.impostazioni_formazione for select
  using (public.accede_a('formazione'));
drop policy if exists imp_form_write on public.impostazioni_formazione;
drop policy if exists imp_form_insert on public.impostazioni_formazione;
create policy imp_form_insert on public.impostazioni_formazione for insert
  with check (public.accede_a('formazione'));
drop policy if exists imp_form_update on public.impostazioni_formazione;
create policy imp_form_update on public.impostazioni_formazione for update
  using (public.accede_a('formazione')) with check (public.accede_a('formazione'));

-- ------------------------------------------------------------------
--  Registro dei corsi effettuati (vedi patch-2026-11-02-corsi-formazione.sql):
--  una riga per edizione, con date, docenti e partecipanti.
-- ------------------------------------------------------------------
create table if not exists public.corsi_formazione (
  id uuid primary key default gen_random_uuid(),

  -- Il preventivo da cui nasce, se c'è. Eliminato il preventivo il corso
  -- resta: è successo davvero, e le statistiche non devono perderlo.
  preventivo_id uuid references public.preventivi_formazione(id) on delete set null,

  -- Il corso, COPIATO dal catalogo (o dalla riga del preventivo) come nei
  -- preventivi: rinominare un corso in Impostazioni non deve riscrivere il
  -- registro di quelli già tenuti. 'ore' è un numero, a differenza di
  -- 'durata' che è testo da documento ("16 ore"): serve a sommare le ore
  -- di formazione erogate.
  corso_id text,
  corso_nome text not null,
  sigla text,
  durata text,
  ore numeric(6,2) check (ore >= 0),
  rinnovo_anni integer check (rinnovo_anni > 0),

  cliente text,

  -- Un corso da 16 ore si tiene in più giornate: inizio e fine. La fine
  -- vuota vuol dire giornata unica.
  data_inizio date,
  data_fine date,
  constraint corsi_form_date check (data_fine is null or data_inizio is null or data_fine >= data_inizio),

  sede_tipo text not null default 'nostra' check (sede_tipo in ('nostra','cliente')),
  sede text,
  docenti text,

  -- 'programmato' finché non si è tenuto, poi 'svolto'. Solo gli svolti
  -- entrano nelle statistiche.
  stato text not null default 'programmato' check (stato in ('programmato','svolto','annullato')),

  -- Quante persone: 'discenti' è il numero che conta (i presenti, a corso
  -- svolto). Con l'elenco nominativo compilato l'app lo ricava da lì; senza,
  -- si scrive a mano — non sempre l'azienda manda i nomi.
  --   partecipanti: [{cognome, nome, cf, esito}]   esito: idoneo | non_idoneo | assente
  discenti integer check (discenti >= 0),
  partecipanti jsonb not null default '[]'::jsonb,

  -- Quanto vale questa edizione, IVA esclusa: la sua parte del preventivo
  -- (vedi corsiDaPreventivo in js/formazione/corsi.js). Serve a dire quanto
  -- rende ogni tipo di corso.
  importo numeric(12,2) check (importo >= 0),

  note text,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_corsi_form_data on public.corsi_formazione(data_inizio desc);
create index if not exists idx_corsi_form_prev on public.corsi_formazione(preventivo_id);

-- ---------- ROW LEVEL SECURITY ----------
-- Come per i preventivi: il lavoro quotidiano lo fa chiunque abbia accesso
-- alla sezione, cancellare resta agli admin. Dentro ci sono nomi e codici
-- fiscali dei partecipanti: chi non ha la sezione non li vede.
alter table public.corsi_formazione enable row level security;

drop policy if exists corsi_form_read on public.corsi_formazione;
create policy corsi_form_read on public.corsi_formazione for select
  using (public.accede_a('formazione'));
drop policy if exists corsi_form_insert on public.corsi_formazione;
create policy corsi_form_insert on public.corsi_formazione for insert
  with check (public.accede_a('formazione'));
drop policy if exists corsi_form_update on public.corsi_formazione;
create policy corsi_form_update on public.corsi_formazione for update
  using (public.accede_a('formazione')) with check (public.accede_a('formazione'));
drop policy if exists corsi_form_delete on public.corsi_formazione;
create policy corsi_form_delete on public.corsi_formazione for delete
  using (public.e_admin_sezione('formazione'));

-- ------------------------------------------------------------------
--  Dati di fatturazione chiesti ai clienti col preventivo (vedi
--  patch-2026-11-02-dati-fatturazione.sql). Comune a tutte le sezioni con
--  preventivi: il modulo pubblico scrive qui tramite /api/dati-fatturazione.
-- ------------------------------------------------------------------
create table if not exists public.dati_fatturazione (
  id uuid primary key default gen_random_uuid(),

  -- Di quale sezione e di quale preventivo. Niente chiave esterna: il
  -- preventivo sta in una tabella diversa per ogni sezione.
  sezione text not null check (sezione in ('formazione','assistenze','trasporti')),
  preventivo_id uuid not null,

  -- Il codice nel link: 32 byte casuali (43 caratteri base64url). Chi lo ha
  -- può solo leggere l'intestazione del preventivo e mandare i dati di
  -- fatturazione, nient'altro. Rigenerarlo invalida il link vecchio.
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{43}$'),
  scade_il timestamptz not null default (now() + interval '120 days'),
  revocato boolean not null default false,

  -- Quello che il cliente ha mandato, già controllato dal server (vedi
  -- js/lib/datiFatturazione.mjs). Ogni nuovo invio sostituisce il
  -- precedente: il cliente può correggersi finché il link vale.
  dati jsonb,
  inviato_il timestamptz,
  invii integer not null default 0,

  -- Quando un operatore ha riportato i dati nel preventivo o in rubrica:
  -- un invio successivo a questa data è una correzione da guardare.
  acquisiti_il timestamptz,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),

  -- Un link per preventivo.
  unique (sezione, preventivo_id)
);

alter table public.dati_fatturazione enable row level security;

-- Ognuno vede e gestisce i link della propria sezione; eliminarli resta
-- all'admin della sezione.
drop policy if exists dati_fatt_read on public.dati_fatturazione;
create policy dati_fatt_read on public.dati_fatturazione for select
  using (public.accede_a(sezione));
drop policy if exists dati_fatt_insert on public.dati_fatturazione;
create policy dati_fatt_insert on public.dati_fatturazione for insert
  with check (public.accede_a(sezione));
drop policy if exists dati_fatt_update on public.dati_fatturazione;
create policy dati_fatt_update on public.dati_fatturazione for update
  using (public.accede_a(sezione)) with check (public.accede_a(sezione));
drop policy if exists dati_fatt_delete on public.dati_fatturazione;
create policy dati_fatt_delete on public.dati_fatturazione for delete
  using (public.e_admin_sezione(sezione));

-- ============================================================
--  SEZIONE STRAORDINARI
--  Registro delle ore in piu' richieste ai dipendenti dalla centrale
--  operativa. Sostituisce il foglio mensile "ELENCO DIPENDENTI-ORARI
--  MESE", dove lo straordinario era una riga "EXTRA" scritta a mano nel
--  tabellone dei turni, senza chi l'avesse chiesta ne' perche', con i
--  recuperi come numeri negativi in mezzo agli altri e i totali da
--  sommare a occhio.
--
--  Le righe si scrivono a cose fatte, a fine turno: non c'e' uno stato
--  da far avanzare, e una riga sbagliata si corregge o si elimina.
--  Qui sta la forma definitiva, quella che nasce su un database nuovo:
--  su un database gia' in uso ci si arriva con
--  patch-2026-09-05-straordinari.sql e le tre patch dello stesso giorno
--  che l'hanno rifinita (dipendenti, rimozione-reperibilita,
--  straordinari-senza-stato).
-- ============================================================

-- ---------- ANAGRAFICA DEI DIPENDENTI ----------
-- Serve a scegliere un nome da un elenco invece di riscriverlo ogni volta,
-- e a nient'altro: non è una copia del personale dell'ente. Aveva anche
-- matricola, telefono e ore settimanali di contratto, ripresi dal foglio
-- mensile; sono stati tolti il 05/09/2026 perché non entravano in nessun
-- calcolo e restavano da compilare per niente.
create table if not exists public.dipendenti_straordinari (
  id uuid primary key default gen_random_uuid(),

  cognome text not null,
  nome text,

  -- Chi va via non si cancella (i suoi straordinari restano nello storico):
  -- si disattiva, e sparisce dagli elenchi di scelta.
  attivo boolean not null default true,
  note text,

  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Due schede per la stessa persona renderebbero i totali mensili sbagliati
-- senza che nulla lo segnali: cognome+nome è unico, senza distinzione fra
-- maiuscole e minuscole né spazi in più agli estremi.
create unique index if not exists idx_dipendenti_str_nominativo
  on public.dipendenti_straordinari (lower(btrim(cognome)), lower(btrim(coalesce(nome, ''))));
create index if not exists idx_dipendenti_str_attivo on public.dipendenti_straordinari(attivo);

-- ---------- RIGHE DI STRAORDINARIO ----------
create table if not exists public.straordinari (
  id uuid primary key default gen_random_uuid(),

  dipendente_id uuid not null references public.dipendenti_straordinari(id) on delete restrict,
  -- Il nominativo è COPIATO qui, come i dati del cliente nei preventivi delle
  -- assistenze: correggere un cognome in anagrafica non deve riscrivere i
  -- registri dei mesi già chiusi e già mandati all'ufficio personale.
  dipendente_nome text not null,

  data date not null,
  -- Orari indicativi dello straordinario: servono a ricostruire cos'è
  -- successo, ma NON sono il calcolo — le ore valide sono quelle in `ore`,
  -- che l'app propone dagli orari e chi registra può correggere (un rientro
  -- arrotondato, una frazione concordata a voce).
  dalle time,
  alle time,
  ore numeric(5,2) not null check (ore > 0 and ore <= 24),

  -- Il segno lo dà il tipo, non il numero: nel foglio di carta i recuperi
  -- erano ore negative in mezzo alle altre, e bastava un meno dimenticato per
  -- falsare il totale del mese. Qui le ore sono sempre positive e il saldo lo
  -- calcola l'app (straordinari − recuperi).
  tipo text not null default 'straordinario'
    check (tipo in ('straordinario','recupero','cambio_turno')),

  causale text,          -- perché: emergenza, copertura turno, servizio programmato…
  servizio text,         -- riferimento operativo: mezzo, convenzione, evento

  note text,

  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_straord_data on public.straordinari(data desc);
create index if not exists idx_straord_dipendente on public.straordinari(dipendente_id, data desc);

-- ---------- IMPOSTAZIONI (causali e soglie) ----------
create table if not exists public.impostazioni_straordinari (
  id text primary key default 'default',
  dati jsonb not null,
  updated_at timestamptz default now()
);

-- ---------- ROW LEVEL SECURITY DELLA SEZIONE ----------
-- Chi ha accesso alla sezione legge e scrive: è il responsabile della
-- centrale operativa che registra, e distinguere fra lettura e scrittura per
-- chi è già stato abilitato non proteggerebbe nulla. Eliminare è invece
-- dell'admin di sezione, o di chi ha inserito la riga nei primi 15 minuti
-- (patch-2026-11-30-sicurezza.sql): una riga eliminata sparisce dai totali
-- del mese senza lasciare traccia nel registro. Le impostazioni
-- (causali e soglie) restano invece al solo admin di sezione: sono le regole
-- con cui si legge tutto il registro, non un dato di giornata.
-- L'eliminazione di un dipendente con straordinari a suo carico la impedisce la
-- chiave esterna (on delete restrict), non un permesso.
alter table public.dipendenti_straordinari      enable row level security;
alter table public.straordinari              enable row level security;
alter table public.impostazioni_straordinari enable row level security;

drop policy if exists dipendenti_str_read on public.dipendenti_straordinari;
create policy dipendenti_str_read on public.dipendenti_straordinari for select
  using (public.accede_a('straordinari'));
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

drop policy if exists straord_read on public.straordinari;
create policy straord_read on public.straordinari for select
  using (public.accede_a('straordinari'));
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

drop policy if exists imp_straord_read on public.impostazioni_straordinari;
create policy imp_straord_read on public.impostazioni_straordinari for select
  using (public.accede_a('straordinari'));
drop policy if exists imp_straord_write on public.impostazioni_straordinari;
create policy imp_straord_write on public.impostazioni_straordinari for all
  using (public.e_admin_sezione('straordinari')) with check (public.e_admin_sezione('straordinari'));

comment on table public.dipendenti_straordinari is
  'Dipendenti a cui si possono richiedere straordinari: solo il nominativo, serve a scegliere un nome da un elenco';
comment on table public.straordinari is
  'Registro degli straordinari richiesti ai dipendenti dalla centrale operativa';

-- ============================================================
--  SEZIONE DIRETTORE
--  Gli impegni della direzione: cosa fare, quanto urgente, quanto
--  importante, entro quando. Urgenza e importanza restano due colonne
--  separate perche' sono due cose diverse — la riunione di domani preme
--  molto e puo' contare poco — e l'ordine in cui compaiono lo calcola
--  l'app (js/direttore/calc.js), non il database: dipende da quanti
--  giorni mancano alla scadenza, quindi cambia da solo ogni giorno.
--  Vedi patch-2026-09-11-impegni-direttore.sql.
-- ============================================================

create table if not exists public.impegni_direttore (
  id uuid primary key default gen_random_uuid(),

  titolo text not null check (btrim(titolo) <> ''),
  dettagli text,

  -- Tre livelli, non un numero libero: un campo aperto avrebbe prodotto
  -- una scala diversa ogni mese, e l'ordinamento avrebbe smesso di voler
  -- dire qualcosa.
  urgenza    text not null default 'media' check (urgenza    in ('alta', 'media', 'bassa')),
  importanza text not null default 'media' check (importanza in ('alta', 'media', 'bassa')),

  -- Può mancare, ed è un'informazione: "va fatto, ma non entro una data".
  -- Un default a oggi avrebbe spinto in cima all'elenco ogni cosa appena
  -- scritta, che è il contrario di quello che serve.
  scadenza date,

  fatto boolean not null default false,
  fatto_il timestamptz,

  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- L'elenco si apre sempre sulle cose da fare: l'indice segue quella
-- lettura, non l'ordine di inserimento.
create index if not exists idx_impegni_dir_aperti on public.impegni_direttore(fatto, scadenza);

comment on table public.impegni_direttore is
  'Impegni della direzione: cosa fare, quanto urgente, quanto importante, entro quando';

-- ---------- ROW LEVEL SECURITY ----------
-- Gli impegni sono condivisi fra chi ha accesso alla sezione, come i dati
-- di tutte le altre sezioni del portale: Direttore è la scrivania della
-- direzione, non l'agenda privata di una persona. Chi non ha la sezione
-- non vede nulla, e da patch-2026-09-05-sospensione-e-quote.sql questo
-- vale anche per chi è stato sospeso, non solo nel browser.
alter table public.impegni_direttore enable row level security;

drop policy if exists impegni_dir_read on public.impegni_direttore;
create policy impegni_dir_read on public.impegni_direttore for select
  using (public.accede_a('direttore'));
-- Eliminare: l'admin della sezione, o chi l'ha scritto nei primi 15 minuti
-- (patch-2026-11-30-sicurezza.sql).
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


-- ============================================================
--  SEZIONE ANALISI — CENTRI DI COSTO
--  (patch-2026-09-15-centri-di-costo.sql, poi
--   patch-2026-11-11-analisi-autonoma.sql)
--  Quanto è costata e quanto ha reso una singola attività. Analisi tiene
--  i suoi movimenti, staccati dallo scadenziario: nessuna lettura e
--  nessun legame con le tabelle delle fatture.
-- ============================================================

-- L'anagrafica delle attività: un piano dei conti, tenuto dall'admin di
-- Analisi. Se il nome fosse un testo libero, dopo un anno ci sarebbero tre
-- grafie della stessa attività e tre conti al posto di uno.
create table if not exists public.centri_costo (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descrizione text,
  inizio date,
  fine date,
  chiuso boolean not null default false,
  -- Il link di sola lettura per chi non ha il portale
  -- (patch-2026-11-11-link-centri.sql e -link-brevi.sql): null = nessun link
  -- attivo. Forma: «automedica-Xk3pQ9aZb2», vedi js/lib/linkCentri.mjs.
  link_token text constraint centri_costo_link_token_forma
    check (link_token is null or link_token ~ '^[A-Za-z0-9_-]{10,60}$'),
  link_creato_il timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists ux_centri_costo_nome
  on public.centri_costo (lower(btrim(nome)));
create unique index if not exists ux_centri_costo_link_token
  on public.centri_costo (link_token) where link_token is not null;

comment on table public.centri_costo is
  'Attività seguite dalla sezione Analisi: ognuna ha i suoi movimenti in movimenti_analisi';

-- Entrate e uscite di un centro. L'importo è sempre positivo: il verso lo
-- dice `tipo`.
create table if not exists public.movimenti_analisi (
  id uuid primary key default gen_random_uuid(),
  centro_id uuid not null references public.centri_costo(id) on delete cascade,
  tipo text not null check (tipo in ('entrata','uscita')),
  data date,
  controparte text,
  documento text,
  descrizione text,
  -- Carburante, Assicurazione, Manutenzione…: testo libero, raggruppato
  -- ignorando maiuscole e spazi (patch-2026-11-11-categorie-movimenti.sql).
  categoria text,
  importo numeric(12,2) not null check (importo > 0),
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_movimenti_analisi_centro on public.movimenti_analisi(centro_id);
create index if not exists idx_movimenti_analisi_data on public.movimenti_analisi(data);

comment on table public.movimenti_analisi is
  'Entrate e uscite di un centro di costo, registrate in Analisi: nessun legame con lo scadenziario';

-- Leggere e registrare movimenti è di chi ha la sezione; creare e chiudere
-- i centri è dell'admin di Analisi.
alter table public.centri_costo      enable row level security;
alter table public.movimenti_analisi enable row level security;

drop policy if exists centri_costo_read on public.centri_costo;
create policy centri_costo_read on public.centri_costo for select to authenticated
  using (public.accede_a('analisi'));
drop policy if exists centri_costo_write on public.centri_costo;
create policy centri_costo_write on public.centri_costo for all to authenticated
  using (public.e_admin_sezione('analisi')) with check (public.e_admin_sezione('analisi'));

drop policy if exists movimenti_analisi_read on public.movimenti_analisi;
create policy movimenti_analisi_read on public.movimenti_analisi for select to authenticated
  using (public.accede_a('analisi'));
-- Eliminare un movimento: l'admin di Analisi, o chi l'ha registrato nei
-- primi 15 minuti (patch-2026-11-30-sicurezza.sql).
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
--  Totali di pagamenti e incassi per periodo (dashboard dello
--  scadenziario): la somma la fa Postgres invece del browser. SECURITY
--  INVOKER, quindi passa dalle stesse policy RLS della lettura diretta.
--  Arrivate con patch-2026-09-27-somme-periodo.sql.
-- ------------------------------------------------------------
create or replace function public.somma_pagamenti(p_da date, p_a date)
returns numeric language sql stable set search_path = public as $$
  select coalesce(sum(importo), 0) from public.pagamenti
  where data_pagamento between p_da and p_a;
$$;

create or replace function public.somma_incassi(p_da date, p_a date)
returns numeric language sql stable set search_path = public as $$
  select coalesce(sum(importo), 0) from public.incassi
  where data_incasso between p_da and p_a;
$$;

-- Solo per chi ha fatto l'accesso: per un anonimo le policy non
-- restituirebbero comunque righe, ma non c'è motivo di esporgli la funzione.
revoke execute on function public.somma_pagamenti(date, date) from public, anon;
revoke execute on function public.somma_incassi(date, date) from public, anon;
grant execute on function public.somma_pagamenti(date, date) to authenticated;
grant execute on function public.somma_incassi(date, date) to authenticated;

-- Le funzioni che ricalcolano lo stato delle fatture le chiamano solo i
-- trigger, che girano già come proprietario: via RPC non servono a nessuno
-- (patch-2026-09-27-sicurezza.sql).
revoke all on function public.ricalcola_stato_fattura(uuid) from public, anon, authenticated;
revoke all on function public.ricalcola_stato_fattura_attiva(uuid) from public, anon, authenticated;

-- ============================================================
--  Autori e decisori scritti dal database, non dal client
--  (vedi patch-2026-10-18-stato-e-autori.sql)
-- ============================================================
create or replace function public.trg_proposte_autori()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- service role: import, ripristino
  if tg_op = 'INSERT' then
    new.proposta_da := auth.uid();
    select p.nome into new.proposta_da_nome from public.profili p where p.id = auth.uid();
    new.proposta_da_email := coalesce(auth.jwt() ->> 'email', new.proposta_da_email);
  else
    new.proposta_da := old.proposta_da;
    new.proposta_da_nome := old.proposta_da_nome;
    new.proposta_da_email := old.proposta_da_email;
    if new.stato is distinct from old.stato then
      new.decisa_da := auth.uid();
      select p.nome into new.decisa_da_nome from public.profili p where p.id = auth.uid();
      new.decisa_il := now();
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists on_proposta_autori on public.proposte_pagamento;
create trigger on_proposta_autori
  before insert or update on public.proposte_pagamento
  for each row execute procedure public.trg_proposte_autori();

-- 3. Autore delle righe ---------------------------------------------------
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

-- Tutte le tabelle in cui created_by lo manda il browser (estese da
-- patch-2026-11-30-sicurezza.sql: prima erano solo quelle delle fatture).
-- Scadenze e procedure hanno il loro blocco più sotto; le idee del
-- Direttore usano autore_id, col trigger on_idee_autore.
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
revoke all on function public.trg_proposte_autori() from public, anon, authenticated;

-- ============================================================
--  Registro modifiche unico (vedi patch-2026-10-18-registro.sql)
-- ============================================================
create table if not exists public.registro (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  tabella text not null,
  riga_id text,
  azione text not null check (azione in ('inserimento','modifica','cancellazione')),
  campi text[],          -- per le modifiche: i campi cambiati
  prima jsonb,
  dopo jsonb,
  utente_id uuid,
  utente_email text,
  utente_nome text
);
create index if not exists idx_registro_created on public.registro(created_at desc);
create index if not exists idx_registro_riga on public.registro(tabella, riga_id);
create index if not exists idx_registro_utente on public.registro(utente_id);

alter table public.registro enable row level security;
drop policy if exists registro_sa_read on public.registro;
create policy registro_sa_read on public.registro for select using (public.e_super_admin());

create or replace function public.pulisci_registro()
returns void language sql security definer set search_path = public as $$
  delete from public.registro where created_at < now() - interval '3 years';
$$;

create or replace function public.trg_registro()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prima jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_dopo  jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_riga  jsonb := coalesce(v_dopo, v_prima);
  v_campi text[];
  v_email text; v_nome text;
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_campi
      from jsonb_object_keys(v_dopo) k
     where k <> 'updated_at' and (v_prima -> k) is distinct from (v_dopo -> k);
    if v_campi is null then return null; end if;
  end if;

  select email, nome into v_email, v_nome from public.log_utente_info();

  insert into public.registro (tabella, riga_id, azione, campi, prima, dopo, utente_id, utente_email, utente_nome)
  values (
    tg_table_name,
    coalesce(v_riga ->> 'id', concat_ws(':', v_riga ->> 'utente_id', v_riga ->> 'sezione')),
    case tg_op when 'INSERT' then 'inserimento' when 'UPDATE' then 'modifica' else 'cancellazione' end,
    v_campi, v_prima, v_dopo, auth.uid(), v_email, v_nome
  );

  -- Pulizia: solo quando c'è davvero qualcosa di scaduto (con l'indice su
  -- created_at il controllo costa una lettura).
  if exists (select 1 from public.registro where created_at < now() - interval '3 years') then
    perform public.pulisci_registro();
  end if;
  return null;
end; $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profili','autorizzazioni',
    'fatture','pagamenti','note_credito','note_credito_righe','impostazioni','proposte_pagamento','ritenute_versamenti',
    'fatture_attive','incassi','note_credito_attive','note_credito_attive_righe',
    'preventivi','impostazioni_trasferte',
    'preventivi_assistenze','clienti_assistenze','impostazioni_assistenze',
    'preventivi_formazione','clienti_formazione','impostazioni_formazione','corsi_formazione','dati_fatturazione',
    'dipendenti_straordinari','straordinari','impostazioni_straordinari',
    'impegni_direttore','centri_costo','movimenti_analisi'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists on_%1$s_registro on public.%1$I', t);
      execute format('create trigger on_%1$s_registro after insert or update or delete on public.%1$I
                      for each row execute procedure public.trg_registro()', t);
    end if;
  end loop;
end $$;

revoke all on function public.trg_registro() from public, anon, authenticated;
revoke all on function public.pulisci_registro() from public, anon, authenticated;

-- ============================================================
--  Registro accessi (vedi patch-2026-11-27-registro-accessi.sql)
-- ============================================================
create table if not exists public.registro_accessi (
  id bigint generated always as identity primary key,
  sessione_id uuid unique,
  utente_id uuid,
  utente_email text,
  utente_nome text,
  inizio timestamptz not null default now(),
  attivita timestamptz,
  fine timestamptz,
  dispositivo text          -- lo user agent del browser
);
create index if not exists idx_accessi_inizio on public.registro_accessi(inizio desc);
create index if not exists idx_accessi_utente on public.registro_accessi(utente_id);

alter table public.registro_accessi enable row level security;
drop policy if exists accessi_sa_read on public.registro_accessi;
create policy accessi_sa_read on public.registro_accessi for select using (public.e_super_admin());

create or replace function public.pulisci_registro_accessi()
returns void language sql security definer set search_path = public as $$
  delete from public.registro_accessi where inizio < now() - interval '1 year';
$$;

-- Le colonne di auth.sessions si leggono dal jsonb e non per nome: cambiano
-- tra versioni di Supabase Auth, e un nome sparito farebbe fallire il trigger.
create or replace function public.trg_accessi_sessioni()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  v_utente uuid;
begin
  begin
    if tg_op = 'INSERT' then
      v := to_jsonb(new);
      v_utente := (v ->> 'user_id')::uuid;
      insert into public.registro_accessi (sessione_id, utente_id, utente_email, utente_nome, inizio, attivita, dispositivo)
      select (v ->> 'id')::uuid, v_utente, u.email, p.nome,
             coalesce((v ->> 'created_at')::timestamptz, now()), coalesce((v ->> 'created_at')::timestamptz, now()),
             left(v ->> 'user_agent', 500)
        from auth.users u left join public.profili p on p.id = u.id
       where u.id = v_utente
      on conflict (sessione_id) do nothing;
      if exists (select 1 from public.registro_accessi where inizio < now() - interval '1 year') then
        perform public.pulisci_registro_accessi();
      end if;
    elsif tg_op = 'UPDATE' then
      v := to_jsonb(new);
      update public.registro_accessi
         set attivita = greatest(attivita, coalesce((v ->> 'refreshed_at')::timestamptz, (v ->> 'updated_at')::timestamptz, now()))
       where sessione_id = (v ->> 'id')::uuid;
    else
      update public.registro_accessi set fine = now()
       where sessione_id = (to_jsonb(old) ->> 'id')::uuid and fine is null;
    end if;
  exception when others then
    raise warning 'registro_accessi: %', sqlerrm;
  end;
  return null;
end; $$;

drop trigger if exists on_sessione_registro_accessi on auth.sessions;
create trigger on_sessione_registro_accessi
  after insert or update or delete on auth.sessions
  for each row execute procedure public.trg_accessi_sessioni();

revoke all on function public.trg_accessi_sessioni() from public, anon, authenticated;
revoke all on function public.pulisci_registro_accessi() from public, anon, authenticated;

-- ============================================================
--  Promemoria email facoltativi (vedi patch-2026-10-18-promemoria.sql,
--  che contiene anche il timer pg_cron da attivare a mano)
-- ============================================================
create table if not exists public.notifiche_preferenze (
  utente_id uuid primary key references auth.users(id) on delete cascade,
  attive boolean not null default false,
  frequenza text not null default 'settimanale' check (frequenza in ('giornaliera', 'settimanale')),
  giorni_anticipo integer not null default 7 check (giorni_anticipo between 1 and 60),
  fatture_passive boolean not null default true,
  crediti_attive boolean not null default true,
  impegni boolean not null default true,
  ultimo_invio date,
  updated_at timestamptz not null default now()
);

alter table public.notifiche_preferenze enable row level security;
drop policy if exists notifiche_proprie_read on public.notifiche_preferenze;
create policy notifiche_proprie_read on public.notifiche_preferenze for select
  using (utente_id = auth.uid() or public.e_super_admin());
drop policy if exists notifiche_proprie_insert on public.notifiche_preferenze;
create policy notifiche_proprie_insert on public.notifiche_preferenze for insert
  with check (utente_id = auth.uid());
drop policy if exists notifiche_proprie_update on public.notifiche_preferenze;
create policy notifiche_proprie_update on public.notifiche_preferenze for update
  using (utente_id = auth.uid()) with check (utente_id = auth.uid());
drop policy if exists notifiche_proprie_delete on public.notifiche_preferenze;
create policy notifiche_proprie_delete on public.notifiche_preferenze for delete
  using (utente_id = auth.uid());

-- ============================================================
--  Sezione Scadenze (vedi patch-2026-10-19-scadenze.sql; la riga in
--  public.sezioni è nell'elenco in cima)
-- ============================================================
create table if not exists public.scadenze (
  id uuid primary key default gen_random_uuid(),
  titolo text not null check (btrim(titolo) <> ''),
  categoria text not null default 'Altro',
  data_scadenza date not null,
  -- Ogni quanto si ripete: segnandola fatta nasce la successiva.
  ricorrenza text not null default 'nessuna'
    check (ricorrenza in ('nessuna','mensile','bimestrale','trimestrale','semestrale','annuale','biennale','triennale','quinquennale')),
  -- Quanti giorni prima comincia a "chiamare" (pagina e promemoria email).
  preavviso_giorni integer not null default 30 check (preavviso_giorni between 0 and 365),
  riferimento text,          -- targa, n. di polizza, contratto, fornitore…
  responsabile text,
  importo numeric(12,2) check (importo is null or importo >= 0),
  note text,
  fatta boolean not null default false,
  fatta_il timestamptz,
  -- La scadenza da cui questa è nata (ricorrenze): serve ad annullare.
  precedente_id uuid references public.scadenze(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_scadenze_aperte on public.scadenze(fatta, data_scadenza);
create index if not exists idx_scadenze_categoria on public.scadenze(categoria);

alter table public.scadenze enable row level security;
drop policy if exists scadenze_read on public.scadenze;
create policy scadenze_read on public.scadenze for select
  using (public.accede_a('scadenze'));
drop policy if exists scadenze_insert on public.scadenze;
create policy scadenze_insert on public.scadenze for insert
  with check (public.accede_a('scadenze'));
drop policy if exists scadenze_update on public.scadenze;
create policy scadenze_update on public.scadenze for update
  using (public.accede_a('scadenze')) with check (public.accede_a('scadenze'));
-- Cancella l'admin della sezione; chi l'ha appena creata può toglierla
-- nei primi 15 minuti (un errore di battitura, o l'"Annulla" dopo una
-- spunta che ha fatto nascere la scadenza successiva).
drop policy if exists scadenze_delete on public.scadenze;
create policy scadenze_delete on public.scadenze for delete
  using (public.e_admin_sezione('scadenze')
         or (public.accede_a('scadenze') and created_by = auth.uid()
             and created_at > now() - interval '15 minutes'));

-- La data di creazione la scrive il database e non cambia più: la regola
-- dei "primi 15 minuti" per cancellare si basa su questa, e un client che
-- potesse riscriverla potrebbe cancellare quando vuole.
create or replace function public.trg_scadenze_creazione()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_at := now();
  else new.created_at := old.created_at;
  end if;
  return new;
end; $$;
drop trigger if exists on_scadenze_creazione on public.scadenze;
create trigger on_scadenze_creazione before insert or update on public.scadenze
  for each row execute procedure public.trg_scadenze_creazione();

-- 3. Autore, registro, promemoria ------------------------------------------
do $$
begin
  if to_regprocedure('public.trg_forza_autore()') is not null then
    drop trigger if exists on_scadenze_autore on public.scadenze;
    create trigger on_scadenze_autore before insert or update on public.scadenze
      for each row execute procedure public.trg_forza_autore();
  end if;
  if to_regprocedure('public.trg_registro()') is not null then
    drop trigger if exists on_scadenze_registro on public.scadenze;
    create trigger on_scadenze_registro after insert or update or delete on public.scadenze
      for each row execute procedure public.trg_registro();
  end if;
  if to_regclass('public.notifiche_preferenze') is not null then
    alter table public.notifiche_preferenze add column if not exists scadenze boolean not null default true;
  end if;
end $$;

-- ============================================================
--  Idee del Direttore e collegamenti Telegram
--  (vedi patch-2026-10-19-idee-telegram.sql)
-- ============================================================
create table if not exists public.idee_direttore (
  id uuid primary key default gen_random_uuid(),
  testo text not null check (btrim(testo) <> '' and length(testo) <= 4000),
  stato text not null default 'nuova'
    check (stato in ('nuova', 'in_valutazione', 'approvata', 'scartata', 'realizzata')),
  origine text not null default 'portale' check (origine in ('portale', 'telegram')),
  autore_id uuid references auth.users(id) on delete set null,
  autore_nome text,
  -- L'impegno nato da questa idea, se c'è.
  impegno_id uuid references public.impegni_direttore(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_idee_dir_stato on public.idee_direttore(stato, created_at desc);

alter table public.idee_direttore enable row level security;
drop policy if exists idee_dir_read on public.idee_direttore;
create policy idee_dir_read on public.idee_direttore for select
  using (public.accede_a('direttore'));
-- Eliminare: l'admin della sezione, o l'autore nei primi 15 minuti
-- (patch-2026-11-30-sicurezza.sql).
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

-- Autore: dal portale è chi è collegato, e non si cambia dopo. Dal webhook
-- Telegram (service role, auth.uid() nullo) lo scrive il webhook stesso.
create or replace function public.trg_idee_autore()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.autore_id := auth.uid();
      select p.nome into new.autore_nome from public.profili p where p.id = auth.uid();
      new.origine := 'portale';
    end if;
  else
    new.autore_id := old.autore_id;
    new.autore_nome := old.autore_nome;
    new.origine := old.origine;
    new.created_at := old.created_at;
  end if;
  return new;
end; $$;
drop trigger if exists on_idee_autore on public.idee_direttore;
create trigger on_idee_autore before insert or update on public.idee_direttore
  for each row execute procedure public.trg_idee_autore();
revoke all on function public.trg_idee_autore() from public, anon, authenticated;

-- ============================================================
--  Giornata del Direttore: la to-do list di un giorno
--  (vedi patch-2026-12-16-giornata-direttore.sql)
--  Ognuno vede e tocca solo il proprio piano: gli impegni sono la
--  scrivania condivisa, la giornata è come ci si organizza.
-- ============================================================
create table if not exists public.piano_direttore (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  giorno date not null,
  testo text not null check (btrim(testo) <> '' and length(testo) <= 500),
  -- L'impegno da cui viene l'attività: spuntarla non chiude l'impegno.
  impegno_id uuid references public.impegni_direttore(id) on delete set null,
  ordine integer not null default 0,
  fatto boolean not null default false,
  fatto_il timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_piano_dir_giorno on public.piano_direttore(utente_id, giorno);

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

-- Data di creazione scritta dal database (patch-2026-11-30-sicurezza.sql):
-- la finestra dei 15 minuti per eliminare si misura su questa, e un client
-- che potesse riscriverla cancellerebbe quando vuole. Come
-- trg_scadenze_creazione, ma con la service role (import, ripristini) la data
-- mandata resta. Qui e non accanto alle singole tabelle perché le idee
-- nascono solo ora.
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
    'impegni_direttore','idee_direttore','piano_direttore',
    'movimenti_analisi'
  ] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists on_%1$s_creazione on public.%1$I', t);
    execute format('create trigger on_%1$s_creazione before insert or update on public.%1$I
                    for each row execute procedure public.trg_blocca_creazione()', t);
  end loop;
end $$;

revoke all on function public.trg_blocca_creazione() from public, anon, authenticated;

-- 2. Collegamenti Telegram -------------------------------------------------
create table if not exists public.telegram_collegamenti (
  utente_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint unique,
  telegram_nome text,
  codice text unique,
  codice_scade timestamptz,
  collegato_il timestamptz
);

alter table public.telegram_collegamenti enable row level security;
drop policy if exists telegram_propri_read on public.telegram_collegamenti;
create policy telegram_propri_read on public.telegram_collegamenti for select
  using (utente_id = auth.uid());
drop policy if exists telegram_propri_delete on public.telegram_collegamenti;
create policy telegram_propri_delete on public.telegram_collegamenti for delete
  using (utente_id = auth.uid());
-- Nessuna policy di insert/update: si scrive solo con la funzione qui
-- sotto (il codice) e con la service role (l'abbinamento della chat).

-- Codice monouso per collegare il proprio Telegram: 8 caratteri, valido 15
-- minuti. Solo chi ha accesso al Direttore. Generarne uno nuovo invalida il
-- precedente; il collegamento già fatto resta finché non si scollega.
create or replace function public.genera_codice_telegram()
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_codice text;
begin
  if not public.puo_modificare('direttore') then
    raise exception 'Non autorizzato: serve l''accesso in modifica alla sezione Direttore.';
  end if;
  v_codice := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.telegram_collegamenti (utente_id, codice, codice_scade)
  values (auth.uid(), v_codice, now() + interval '15 minutes')
  on conflict (utente_id) do update set codice = excluded.codice, codice_scade = excluded.codice_scade;
  return v_codice;
end; $$;
revoke all on function public.genera_codice_telegram() from public, anon;
grant execute on function public.genera_codice_telegram() to authenticated;

-- 3. Registro modifiche (se c'è) --------------------------------------------
do $$
begin
  if to_regprocedure('public.trg_registro()') is not null then
    drop trigger if exists on_idee_direttore_registro on public.idee_direttore;
    create trigger on_idee_direttore_registro after insert or update or delete on public.idee_direttore
      for each row execute procedure public.trg_registro();
  end if;
end $$;

-- ============================================================
--  PATENTI (patch-2026-11-06-patenti.sql): le richieste che i volontari
--  mandano dal modulo pubblico patenti.html, via /api/patenti.
-- ============================================================
create table if not exists public.richieste_patenti (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> '' and length(nome) <= 80),
  cognome text not null check (btrim(cognome) <> '' and length(cognome) <= 80),
  patente smallint not null check (patente between 1 and 8),
  percorso text not null check (percorso in ('diretta','pratica','esame')),
  -- Nuova patente o rinnovo (patch-2026-11-07-patenti-tipo.sql); null per
  -- le richieste arrivate prima che il modulo lo chiedesse.
  tipo text check (tipo is null or tipo in ('nuova','rinnovo')),
  -- I documenti che il volontario ha confermato di aver caricato su Gaia.
  documenti_gaia text[] not null default '{}',
  -- Avanzamento, lo segna la segreteria.
  stato text not null default 'nuova' check (stato in ('nuova','in_lavorazione','completata')),
  note text check (note is null or length(note) <= 2000),
  -- Impronta (non l'indirizzo) di chi ha inviato: serve solo a fermare
  -- chi usasse il modulo per riempire il database.
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index if not exists richieste_patenti_ip on public.richieste_patenti (ip_hash, created_at);
create index if not exists richieste_patenti_data on public.richieste_patenti (created_at desc);

alter table public.richieste_patenti enable row level security;

-- Chi ha accesso alla sezione legge e aggiorna (stato e note); eliminare
-- resta all'admin. L'inserimento lo fa solo il server.
drop policy if exists richieste_patenti_read on public.richieste_patenti;
create policy richieste_patenti_read on public.richieste_patenti for select
  using (public.accede_a('patenti'));
drop policy if exists richieste_patenti_update on public.richieste_patenti;
create policy richieste_patenti_update on public.richieste_patenti for update
  using (public.accede_a('patenti')) with check (public.accede_a('patenti'));
drop policy if exists richieste_patenti_delete on public.richieste_patenti;
create policy richieste_patenti_delete on public.richieste_patenti for delete
  using (public.e_admin_sezione('patenti'));

-- Dal portale si cambiano solo stato e note: i dati del volontario restano
-- quelli che ha mandato lui.
revoke update on public.richieste_patenti from authenticated;
grant update (stato, note, updated_at, updated_by) on public.richieste_patenti to authenticated;

-- Chi ha modificato la richiesta lo scrive il database, non il browser
-- (patch-2026-11-07-patenti-autore.sql).
create or replace function public.trg_richieste_patenti_autore()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  return new;
end; $$;

drop trigger if exists on_richieste_patenti_autore on public.richieste_patenti;
create trigger on_richieste_patenti_autore
  before update on public.richieste_patenti
  for each row execute procedure public.trg_richieste_patenti_autore();

-- Nel registro modifiche, come le altre tabelle di lavoro.
do $$
begin
  if to_regprocedure('public.trg_registro()') is not null then
    drop trigger if exists on_richieste_patenti_registro on public.richieste_patenti;
    create trigger on_richieste_patenti_registro after insert or update or delete on public.richieste_patenti
      for each row execute procedure public.trg_registro();
  end if;
end $$;

comment on table public.richieste_patenti is
  'Richieste di emissione o rinnovo delle patenti CRI, inviate dai volontari dal modulo pubblico';

-- ============================================================
--  Sezione Procedure (vedi patch-2026-11-28-procedure.sql; la riga in
--  public.sezioni è nell'elenco in cima, la rete «sola visualizzazione»
--  nel blocco del lettore più sotto)
-- ============================================================
-- Le card della sezione (patch-2026-11-28-procedure-card.sql): una card può
-- contenere sottocard e procedure.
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

do $$
begin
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
  -- La card in cui sta, e i passi spuntati (la procedura è una to do list).
  cartella_id uuid references public.procedure_cartelle(id) on delete restrict,
  passi_fatti jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_procedure_cartella on public.procedure_operative(cartella_id);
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

do $$
begin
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

-- ============================================================
--  Revisione esterna del 15/11/2026 (patch-2026-11-15-revisione-esterna.sql)
-- ============================================================

-- ---------- 1. Limiti per gli anonimi ----------
create table if not exists public.limiti_anonimi (
  chiave    text not null,
  finestra  timestamptz not null,
  conteggio integer not null default 0,
  primary key (chiave, finestra)
);
comment on table public.limiti_anonimi is
  'Tentativi per impronta di indirizzo (o per nome) sugli endpoint pubblici: accesso per nome, link dei centri';
-- Nessuna policy: con la RLS attiva e nessuna regola, via API non la legge
-- né la scrive nessuno. L'unica scrittura passa dalla funzione qui sotto.
alter table public.limiti_anonimi enable row level security;

-- Incrementa il contatore della finestra in corso (di p_finestra_secondi
-- secondi) e restituisce il valore raggiunto, in un'unica istruzione: due
-- richieste in parallelo non leggono lo stesso numero. Le righe di più di
-- due giorni si cancellano qui, così la tabella resta piccola da sola.
create or replace function public.consuma_limite_anonimo(p_chiave text, p_finestra_secondi integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_finestra timestamptz;
  v_conteggio integer;
begin
  if p_chiave is null or length(p_chiave) > 200 or p_finestra_secondi is null
     or p_finestra_secondi < 1 or p_finestra_secondi > 86400 then
    raise exception 'Parametri non validi';
  end if;
  v_finestra := to_timestamp(floor(extract(epoch from now()) / p_finestra_secondi) * p_finestra_secondi);
  insert into public.limiti_anonimi (chiave, finestra, conteggio)
  values (p_chiave, v_finestra, 1)
  on conflict (chiave, finestra) do update set conteggio = public.limiti_anonimi.conteggio + 1
  returning conteggio into v_conteggio;
  if random() < 0.02 then
    delete from public.limiti_anonimi where finestra < now() - interval '2 days';
  end if;
  return v_conteggio;
end; $$;
revoke all on function public.consuma_limite_anonimo(text, integer) from public, anon, authenticated;
grant execute on function public.consuma_limite_anonimo(text, integer) to service_role;

-- ---------- 2. Codice Telegram più lungo ----------
-- 10 caratteri dall'alfabeto senza 0/O e 1/I (32 simboli: 256 è multiplo
-- di 32, quindi nessun simbolo esce più spesso degli altri). I byte casuali
-- vengono da gen_random_uuid(), scartando quelli fissi di versione e variante.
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

-- ---------- 3. Aggiornamenti Telegram già ricevuti ----------
create table if not exists public.telegram_aggiornamenti (
  update_id   bigint primary key,
  ricevuto_il timestamptz not null default now()
);
alter table public.telegram_aggiornamenti enable row level security;
-- Si tengono una settimana: Telegram rimanda un aggiornamento per al
-- massimo qualche ora.
create or replace function public.pulisci_telegram_aggiornamenti()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if random() < 0.05 then
    delete from public.telegram_aggiornamenti where ricevuto_il < now() - interval '7 days';
  end if;
  return new;
end; $$;
revoke all on function public.pulisci_telegram_aggiornamenti() from public, anon, authenticated;
drop trigger if exists telegram_aggiornamenti_pulizia on public.telegram_aggiornamenti;
create trigger telegram_aggiornamenti_pulizia after insert on public.telegram_aggiornamenti
  for each row execute function public.pulisci_telegram_aggiornamenti();

-- ---------- 5. Scadenza dei link dei centri di costo ----------
-- null = nessuna scadenza (i link creati prima restano così finché non si
-- cambiano). Dal giorno dopo la data il link non apre più il conto.
alter table public.centri_costo add column if not exists link_scade_il date;

-- ============================================================
--  Sezione Gestione Sturline (vedi patch-2026-12-09-gestione-sturline.sql;
--  la riga in public.sezioni è nell'elenco in cima al file)
-- ============================================================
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

-- Autore, creazione, registro (la rete del lettore è nel blocco in fondo) ----------------------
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
end $$;

-- ============================================================
--  SOLA VISUALIZZAZIONE (patch-2026-11-27-sola-lettura.sql)
--  Il ruolo di sezione 'lettore' vede tutto e non scrive nulla: tre
--  policy RESTRICTIVE per tabella, in AND con quelle di scrittura.
-- ============================================================
-- ---------- 3. Rete restrictive su tutte le tabelle di sezione ----------
do $$
declare
  r record;
  v_cond text;
begin
  for r in
    select * from (values
      ('fatture', 'scadenziario'), ('pagamenti', 'scadenziario'),
      ('ritenute_versamenti', 'scadenziario'), ('note_credito', 'scadenziario'),
      ('note_credito_righe', 'scadenziario'), ('proposte_pagamento', 'scadenziario'),
      ('impostazioni', 'scadenziario'), ('fatture_attive', 'scadenziario'),
      ('incassi', 'scadenziario'), ('note_credito_attive', 'scadenziario'),
      ('note_credito_attive_righe', 'scadenziario'),
      ('preventivi', 'trasporti'), ('impostazioni_trasferte', 'trasporti'),
      ('preventivi_assistenze', 'assistenze'), ('impostazioni_assistenze', 'assistenze'),
      ('clienti_assistenze', 'assistenze'),
      ('preventivi_formazione', 'formazione'), ('clienti_formazione', 'formazione'),
      ('impostazioni_formazione', 'formazione'), ('corsi_formazione', 'formazione'),
      ('dati_fatturazione', null),
      ('dipendenti_straordinari', 'straordinari'), ('straordinari', 'straordinari'),
      ('impostazioni_straordinari', 'straordinari'),
      ('impegni_direttore', 'direttore'), ('idee_direttore', 'direttore'),
      ('piano_direttore', 'direttore'),
      ('centri_costo', 'analisi'), ('movimenti_analisi', 'analisi'),
      ('scadenze', 'scadenze'),
      ('richieste_patenti', 'patenti'),
      ('procedure_operative', 'procedure'), ('procedure_cartelle', 'procedure'),
      ('sturline_stanze', 'accoglienza'), ('sturline_prenotazioni', 'accoglienza')
    ) as t(tabella, sezione)
  loop
    if to_regclass('public.' || r.tabella) is null then continue; end if;
    -- dati_fatturazione è condivisa: la sezione sta nella colonna della riga.
    v_cond := case when r.sezione is null then 'public.non_lettore(sezione)'
                   else format('public.non_lettore(%L)', r.sezione) end;
    execute format('drop policy if exists sola_lettura_ins on public.%I', r.tabella);
    execute format('drop policy if exists sola_lettura_upd on public.%I', r.tabella);
    execute format('drop policy if exists sola_lettura_del on public.%I', r.tabella);
    execute format('create policy sola_lettura_ins on public.%I as restrictive for insert to authenticated with check (%s)', r.tabella, v_cond);
    execute format('create policy sola_lettura_upd on public.%I as restrictive for update to authenticated using (%s) with check (%s)', r.tabella, v_cond, v_cond);
    execute format('create policy sola_lettura_del on public.%I as restrictive for delete to authenticated using (%s)', r.tabella, v_cond);
  end loop;
end $$;
