-- Plateform v2 — fondamenta cloud (prompt v2 §3.2, §5, §12).
-- Il cloud è l'autorità per configurazione, utenti, ruoli e moduli.
-- Il servizio (tavoli, conti, pagamenti) vive sull'hub e arriva qui come eventi.
--
-- Regole:
--  * RLS attiva e forzata su ogni tabella, nessuna policy permissiva.
--  * I privilegi vengono SOLO dalla tabella public.members, mai dai metadati
--    modificabili dall'utente (raw_user_meta_data).
--  * Le scritture amministrative richiedono MFA (aal2).
--  * audit_log è append-only: niente UPDATE/DELETE per nessun ruolo applicativo.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tipi
-- ---------------------------------------------------------------------------
create type public.staff_role as enum (
  'SUPER_ADMIN', 'ADMIN', 'KITCHEN_ADMIN', 'KITCHEN', 'PASS',
  'WAITER', 'RUNNER', 'HOST', 'CASHIER'
);

create type public.module_key as enum (
  'COURSES', 'PASS', 'QR_ORDERING', 'QR_BILL_REQUEST', 'RESERVATIONS',
  'TAKEAWAY', 'COUNTER_PICKUP', 'TABLE_SERVICE', 'TIPS', 'CARD_AND_SATISPAY',
  'INVENTORY', 'RECIPES', 'HACCP', 'SHIFTS', 'TIME_CLOCK', 'REVIEWS',
  'PRINT_KITCHEN_TICKET', 'PRINT_PRE_BILL', 'PRINT_RECEIPT',
  'PRINT_PICKUP_NUMBER', 'PRINT_DAY_CLOSE'
);

-- ---------------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 120),
  timezone text not null default 'Europe/Rome',
  created_at timestamptz not null default now()
);
create index venues_organization_id_idx on public.venues (organization_id);

-- Un profilo per persona e per organizzazione. venue_ids NULL = tutta la catena.
create table public.members (
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  roles public.staff_role[] not null check (cardinality(roles) between 1 and 9),
  venue_ids uuid[],
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, organization_id)
);
create index members_organization_id_idx on public.members (organization_id);

create table public.venue_modules (
  venue_id uuid not null references public.venues (id) on delete cascade,
  module public.module_key not null,
  enabled boolean not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (venue_id, module)
);

-- Snapshot di configurazione pubblicati all'hub: versioni immutabili.
create table public.config_snapshots (
  venue_id uuid not null references public.venues (id) on delete cascade,
  version integer not null check (version > 0),
  payload jsonb not null,
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now(),
  primary key (venue_id, version)
);

-- Dispositivi associati all'hub (telefoni, casse, cucina, agente di stampa).
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  kind text not null check (kind in ('PHONE', 'TABLET', 'PC', 'PRINT_AGENT')),
  paired_by uuid references auth.users (id) on delete set null,
  paired_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index devices_venue_id_idx on public.devices (venue_id);

-- Hub di sede e fencing (prompt §3.3).
create table public.hubs (
  venue_id uuid primary key references public.venues (id) on delete cascade,
  hub_generation integer not null default 1 check (hub_generation > 0),
  software_version text,
  last_seen_at timestamptz
);

-- Eventi dell'outbox dell'hub. Scritti solo dal servizio di sync (service_role).
create table public.hub_events (
  venue_id uuid not null references public.venues (id) on delete cascade,
  seq bigint not null check (seq > 0),
  hub_generation integer not null,
  type text not null,
  payload jsonb not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (venue_id, seq)
);

-- Registro append-only (prompt §12).
create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  venue_id uuid references public.venues (id) on delete restrict,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index audit_log_org_at_idx on public.audit_log (organization_id, at desc);
create index audit_log_venue_id_idx on public.audit_log (venue_id);

-- ---------------------------------------------------------------------------
-- Funzioni di controllo (schema private, non esposto dall'API)
-- ---------------------------------------------------------------------------
create function private.my_roles(org uuid)
returns public.staff_role[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select m.roles from public.members m
      where m.user_id = (select auth.uid()) and m.organization_id = org and m.active),
    '{}'::public.staff_role[]);
$$;

create function private.is_member(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members m
    where m.user_id = (select auth.uid()) and m.organization_id = org and m.active);
$$;

create function private.is_org_admin(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.my_roles(org) && array['ADMIN','SUPER_ADMIN']::public.staff_role[];
$$;

create function private.is_super_admin(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select 'SUPER_ADMIN' = any(private.my_roles(org));
$$;

-- Accesso alla sede: membro attivo con scope sulla sede (o su tutta la catena).
create function private.can_access_venue(venue uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    join public.venues v on v.organization_id = m.organization_id
    where v.id = venue and m.user_id = (select auth.uid()) and m.active
      and (m.venue_ids is null or venue = any(m.venue_ids)));
$$;

create function private.is_venue_admin(venue uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    join public.venues v on v.organization_id = m.organization_id
    where v.id = venue and m.user_id = (select auth.uid()) and m.active
      and m.roles && array['ADMIN','SUPER_ADMIN']::public.staff_role[]
      and (m.venue_ids is null or venue = any(m.venue_ids)));
$$;

-- MFA: le scritture amministrative richiedono una sessione aal2.
create function private.mfa_ok()
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

create function private.venue_org(venue uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$ select v.organization_id from public.venues v where v.id = venue; $$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.venues enable row level security;
alter table public.members enable row level security;
alter table public.venue_modules enable row level security;
alter table public.config_snapshots enable row level security;
alter table public.devices enable row level security;
alter table public.hubs enable row level security;
alter table public.hub_events enable row level security;
alter table public.audit_log enable row level security;

revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select, update on public.organizations to authenticated;
grant select, insert, update on public.venues to authenticated;
grant select, insert, update on public.members to authenticated;
grant select, insert, update on public.venue_modules to authenticated;
grant select, insert on public.config_snapshots to authenticated;
grant select, insert, update on public.devices to authenticated;
grant select on public.hubs to authenticated;
grant select on public.hub_events to authenticated;
grant select on public.audit_log to authenticated;

-- organizations
create policy organizations_select on public.organizations for select to authenticated
  using ((select private.is_member(id)));
create policy organizations_update on public.organizations for update to authenticated
  using ((select private.is_org_admin(id)) and (select private.mfa_ok()))
  with check ((select private.is_org_admin(id)) and (select private.mfa_ok()));

-- venues
create policy venues_select on public.venues for select to authenticated
  using ((select private.can_access_venue(id)));
create policy venues_insert on public.venues for insert to authenticated
  with check ((select private.is_org_admin(organization_id)) and (select private.mfa_ok()));
create policy venues_update on public.venues for update to authenticated
  using ((select private.is_venue_admin(id)) and (select private.mfa_ok()))
  with check ((select private.is_venue_admin(id)) and (select private.mfa_ok()));

-- members: ognuno vede il proprio profilo, l'admin vede tutta l'organizzazione.
create policy members_select on public.members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_org_admin(organization_id)));
create policy members_insert on public.members for insert to authenticated
  with check ((select private.is_org_admin(organization_id)) and (select private.mfa_ok()));
create policy members_update on public.members for update to authenticated
  using ((select private.is_org_admin(organization_id)) and (select private.mfa_ok()))
  with check ((select private.is_org_admin(organization_id)) and (select private.mfa_ok()));

-- venue_modules
create policy venue_modules_select on public.venue_modules for select to authenticated
  using ((select private.can_access_venue(venue_id)));
create policy venue_modules_insert on public.venue_modules for insert to authenticated
  with check ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok()));
create policy venue_modules_update on public.venue_modules for update to authenticated
  using ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok()))
  with check ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok()));

-- config_snapshots: immutabili; si pubblica una nuova versione.
create policy config_snapshots_select on public.config_snapshots for select to authenticated
  using ((select private.can_access_venue(venue_id)));
create policy config_snapshots_insert on public.config_snapshots for insert to authenticated
  with check ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok())
    and published_by = (select auth.uid()));

-- devices
create policy devices_select on public.devices for select to authenticated
  using ((select private.is_venue_admin(venue_id)));
create policy devices_insert on public.devices for insert to authenticated
  with check ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok()));
create policy devices_update on public.devices for update to authenticated
  using ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok()))
  with check ((select private.is_venue_admin(venue_id)) and (select private.mfa_ok()));

-- hubs, hub_events: lettura per gli admin della sede; scrittura solo dal sync.
create policy hubs_select on public.hubs for select to authenticated
  using ((select private.is_venue_admin(venue_id)));
create policy hub_events_select on public.hub_events for select to authenticated
  using ((select private.is_venue_admin(venue_id)));

-- audit_log: lettura per gli admin dell'organizzazione; nessuna scrittura diretta.
create policy audit_log_select on public.audit_log for select to authenticated
  using ((select private.is_org_admin(organization_id)));

-- ---------------------------------------------------------------------------
-- Regole sui profili (oltre la RLS)
-- ---------------------------------------------------------------------------
create function private.members_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  -- Il servizio (service_role, migrazioni, bootstrap) non ha auth.uid().
  if caller is null then
    new.updated_at := now();
    return new;
  end if;
  if 'SUPER_ADMIN' = any(new.roles)
     and (tg_op = 'INSERT' or not 'SUPER_ADMIN' = any(old.roles))
     and not private.is_super_admin(new.organization_id) then
    raise exception 'solo il Super Admin assegna il ruolo SUPER_ADMIN'
      using errcode = '42501';
  end if;
  -- Un admin con scope su alcune sedi crea solo profili dentro quelle sedi.
  if not private.is_super_admin(new.organization_id) then
    declare scope uuid[];
    begin
      select m.venue_ids into scope from public.members m
        where m.user_id = caller and m.organization_id = new.organization_id;
      if scope is not null and (new.venue_ids is null or not new.venue_ids <@ scope) then
        raise exception 'puoi assegnare solo le tue sedi' using errcode = '42501';
      end if;
    end;
  end if;
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.organization_id <> old.organization_id then
      raise exception 'utente e organizzazione non si cambiano' using errcode = '42501';
    end if;
    if old.user_id = caller and (new.roles <> old.roles or new.active <> old.active
        or new.venue_ids is distinct from old.venue_ids) then
      raise exception 'non puoi cambiare i tuoi ruoli' using errcode = '42501';
    end if;
    if 'SUPER_ADMIN' = any(old.roles) and not private.is_super_admin(old.organization_id) then
      raise exception 'solo il Super Admin modifica un Super Admin' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger members_guard before insert or update on public.members
  for each row execute function private.members_guard();

-- ---------------------------------------------------------------------------
-- Audit automatico
-- ---------------------------------------------------------------------------
create function private.audit_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
  org uuid;
  venue uuid;
  entity_id text;
begin
  venue := nullif(rec ->> 'venue_id', '')::uuid;
  if tg_table_name = 'venues' then venue := (rec ->> 'id')::uuid; end if;
  org := coalesce(nullif(rec ->> 'organization_id', '')::uuid,
                  case when tg_table_name = 'organizations' then (rec ->> 'id')::uuid end,
                  private.venue_org(venue));
  entity_id := coalesce(rec ->> 'id', rec ->> 'user_id', rec ->> 'module',
                        rec ->> 'version');
  insert into public.audit_log (organization_id, venue_id, actor_id, action, entity, entity_id, details)
  values (
    org, venue, (select auth.uid()), lower(tg_op), tg_table_name, entity_id,
    case tg_op
      when 'UPDATE' then jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
      when 'DELETE' then jsonb_build_object('before', to_jsonb(old))
      else jsonb_build_object('after', case when tg_table_name = 'config_snapshots'
        then to_jsonb(new) - 'payload' else to_jsonb(new) end)
    end);
  return null;
end;
$$;

create trigger audit_organizations after insert or update or delete on public.organizations
  for each row execute function private.audit_row();
create trigger audit_venues after insert or update or delete on public.venues
  for each row execute function private.audit_row();
create trigger audit_members after insert or update or delete on public.members
  for each row execute function private.audit_row();
create trigger audit_venue_modules after insert or update or delete on public.venue_modules
  for each row execute function private.audit_row();
create trigger audit_config_snapshots after insert on public.config_snapshots
  for each row execute function private.audit_row();
create trigger audit_devices after insert or update or delete on public.devices
  for each row execute function private.audit_row();

-- Append-only anche per i ruoli privilegiati che bypassano la RLS.
create function private.audit_immutable()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception '% è in sola aggiunta: modifiche e cancellazioni non sono ammesse', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.audit_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_immutable();

-- Le versioni di configurazione pubblicate non si modificano.
create trigger config_snapshots_immutable before update or delete on public.config_snapshots
  for each row execute function private.audit_immutable();
