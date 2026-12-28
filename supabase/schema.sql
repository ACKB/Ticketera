-- =============================================================================
-- Ticketera — Complete PostgreSQL / Supabase Schema
-- Open-Source / White-Label SAP Support Ticketing System
-- =============================================================================
-- Conventions:
--   - UUID primary keys via gen_random_uuid() (pgcrypto)
--   - Timestamps stored in UTC (timestamptz)
--   - Full-Text Search uses PostgreSQL 'spanish' configuration with GIN indexes
--   - Multi-currency (PEN, USD, CLP, etc.) & multi-timezone support
--   - Strict RLS: consultants cannot edit time_entries or ticket billable/real hours
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. ENUM / DOMAIN TYPES
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('admin', 'dispatcher', 'consultant', 'client');
  end if;

  if not exists (select 1 from pg_type where typname = 'ticket_type') then
    create type public.ticket_type as enum ('REQ', 'FUNC', 'GUIA');
  end if;

  if not exists (select 1 from pg_type where typname = 'message_type') then
    create type public.message_type as enum ('text', 'meeting_poll', 'system');
  end if;

  if not exists (select 1 from pg_type where typname = 'time_entry_type') then
    create type public.time_entry_type as enum ('meeting', 'manual');
  end if;
end $$;

-- =============================================================================
-- 2. UTILITY FUNCTIONS (updated_at, meeting rounding, current user helpers)
-- =============================================================================

-- Automatically keep updated_at current on row updates
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Round meeting duration in minutes to the nearest 0.5h (30 min) multiple.
-- Examples: 60 -> 1.0, 75 -> 1.5, 100 -> 1.5
create or replace function public.round_meeting_minutes_to_half_hour(p_minutes integer)
returns numeric(6,2)
language plpgsql
immutable
as $$
begin
  if p_minutes is null or p_minutes <= 0 then
    return 0;
  end if;
  return greatest(0.5, round(p_minutes::numeric / 30.0) * 0.5);
end;
$$;

-- =============================================================================
-- 3. CORE TABLES
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 3.1 app_settings: White-label branding, default currency, prefix & work hours
-- -----------------------------------------------------------------------------
create table if not exists public.app_settings (
  id uuid primary key default gen_random_uuid(),
  company_name text not null default 'Ticketera',
  logo_url text,
  primary_color text not null default '#2563EB',
  ticket_prefix text not null default 'TK',
  default_currency text not null default 'USD',
  default_timezone text not null default 'America/Lima',
  default_work_start_time time not null default '09:00',
  default_work_end_time time not null default '18:00',
  default_work_days smallint[] not null default array[1,2,3,4,5]::smallint[], -- ISO: 1=Mon .. 7=Sun
  setup_completed boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3.2 workflow_statuses: Configurable ticket states (SAP preset seeded below)
-- -----------------------------------------------------------------------------
create table if not exists public.workflow_statuses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  description text,
  color text not null default '#64748B',
  sort_order integer not null default 0,
  is_default boolean not null default false,
  is_closed boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_workflow_statuses_updated_at on public.workflow_statuses;
create trigger trg_workflow_statuses_updated_at
  before update on public.workflow_statuses
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3.3 sap_modules: Editable SAP modules (CO, FI, MM, SD, PP, ABAP, BASIS, etc.)
-- -----------------------------------------------------------------------------
create table if not exists public.sap_modules (
  code text primary key,
  name text not null,
  description text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 3.4 organizations: Client portfolios (e.g., Metalpren PE, Metalpren CL, NGR)
-- -----------------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  currency text not null default 'USD',
  timezone text not null default 'America/Lima',
  hourly_rate numeric(10,2) not null default 0 check (hourly_rate >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_organizations_updated_at on public.organizations;
create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3.5 users: Profiles, roles, rates, work schedules & email-less recovery
-- -----------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  company text,
  job_title text,
  role public.user_role not null default 'client',
  organization_id uuid references public.organizations(id) on delete set null,
  currency text not null default 'USD',
  hourly_rate numeric(10,2) not null default 0 check (hourly_rate >= 0),
  timezone text not null default 'America/Lima',
  work_start_time time not null default '09:00',
  work_end_time time not null default '18:00',
  work_days smallint[] not null default array[1,2,3,4,5]::smallint[],
  modules text[] not null default array[]::text[],
  -- Access recovery when a consultant loses access to their email (/admin/users)
  temp_password_hash text,
  magic_access_token text unique,
  magic_access_expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_users_role on public.users(role);
create index if not exists idx_users_org on public.users(organization_id);
create index if not exists idx_users_modules_gin on public.users using gin(modules);

-- Optional normalized M:N assignment tables (kept alongside users.organization_id & users.modules)
create table if not exists public.user_organization_assignments (
  user_id uuid not null references public.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, organization_id)
);

create index if not exists idx_user_org_assignments_org on public.user_organization_assignments(organization_id);

create table if not exists public.user_modules (
  user_id uuid not null references public.users(id) on delete cascade,
  module_code text not null references public.sap_modules(code) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, module_code)
);

create index if not exists idx_user_modules_module on public.user_modules(module_code);

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Helper functions referencing public.users (created after public.users exists)
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.users where id = auth.uid();
$$;

create or replace function public.is_admin_or_dispatcher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('admin', 'dispatcher'), false);
$$;

create or replace function public.current_user_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.users where id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 3.6 tickets: Core support tickets with archive flag & Spanish FTS vector
-- -----------------------------------------------------------------------------
create sequence if not exists public.ticket_code_seq start 1001;

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null default '',
  ticket_type public.ticket_type not null default 'REQ',
  module_code text references public.sap_modules(code) on delete set null,
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status_id uuid not null references public.workflow_statuses(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  assigned_to uuid references public.users(id) on delete set null,
  created_by uuid not null references public.users(id) on delete restrict,
  parent_ticket_id uuid references public.tickets(id) on delete set null,
  estimated_hours numeric(8,2) not null default 0 check (estimated_hours >= 0),
  hours_actual numeric(8,2) not null default 0 check (hours_actual >= 0),
  hours_billable numeric(8,2) not null default 0 check (hours_billable >= 0),
  billable_hours numeric(8,2) not null default 0 check (billable_hours >= 0),
  real_hours numeric(8,2) not null default 0 check (real_hours >= 0),
  approval_status text not null default 'pending_review' check (approval_status in ('pending_review', 'approved', 'adjusted')),
  is_archived boolean not null default false,
  search_vector tsvector,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_tickets_org_archived on public.tickets(organization_id, is_archived);
create index if not exists idx_tickets_status on public.tickets(status_id);
create index if not exists idx_tickets_priority on public.tickets(priority);
create index if not exists idx_tickets_assigned on public.tickets(assigned_to);
create index if not exists idx_tickets_parent on public.tickets(parent_ticket_id);
create index if not exists idx_tickets_approval_status on public.tickets(approval_status);
create index if not exists idx_tickets_search_vector_gin on public.tickets using gin(search_vector);

-- Generate ticket code from app_settings.ticket_prefix if not provided
create or replace function public.generate_ticket_code()
returns trigger
language plpgsql
as $$
declare
  v_prefix text;
begin
  if new.code is null or btrim(new.code) = '' then
    select coalesce(ticket_prefix, 'TK') into v_prefix
    from public.app_settings
    order by created_at asc
    limit 1;
    v_prefix := coalesce(v_prefix, 'TK');
    new.code := v_prefix || '-' || nextval('public.ticket_code_seq')::text;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tickets_generate_code on public.tickets;
create trigger trg_tickets_generate_code
  before insert on public.tickets
  for each row execute function public.generate_ticket_code();

-- Keep tickets.is_archived synchronized with workflow_statuses.is_closed
create or replace function public.sync_ticket_archived_flag()
returns trigger
language plpgsql
as $$
declare
  v_is_closed boolean;
begin
  select is_closed into v_is_closed
  from public.workflow_statuses
  where id = new.status_id;

  new.is_archived := coalesce(v_is_closed, false);
  return new;
end;
$$;

drop trigger if exists trg_tickets_sync_archived on public.tickets;
create trigger trg_tickets_sync_archived
  before insert or update of status_id on public.tickets
  for each row execute function public.sync_ticket_archived_flag();

-- Spanish FTS vector trigger for tickets
create or replace function public.update_tickets_search_vector()
returns trigger
language plpgsql
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('spanish', coalesce(new.code, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(new.module_code, '')), 'B') ||
    setweight(to_tsvector('spanish', coalesce(new.description, '')), 'C');
  return new;
end;
$$;

drop trigger if exists trg_tickets_search_vector on public.tickets;
create trigger trg_tickets_search_vector
  before insert or update of code, title, description, module_code on public.tickets
  for each row execute function public.update_tickets_search_vector();

drop trigger if exists trg_tickets_updated_at on public.tickets;
create trigger trg_tickets_updated_at
  before update on public.tickets
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3.7 ticket_participants: Users following or collaborating on a ticket
-- -----------------------------------------------------------------------------
create table if not exists public.ticket_participants (
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  added_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (ticket_id, user_id)
);

create index if not exists idx_ticket_participants_user on public.ticket_participants(user_id);

-- -----------------------------------------------------------------------------
-- 3.8 ticket_messages: Chat messages, /reunion polls & system notices
-- -----------------------------------------------------------------------------
create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete restrict,
  message_type public.message_type not null default 'text',
  body text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  search_vector tsvector,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ticket_messages_ticket_created on public.ticket_messages(ticket_id, created_at);
create index if not exists idx_ticket_messages_search_vector_gin on public.ticket_messages using gin(search_vector);

create or replace function public.update_ticket_messages_search_vector()
returns trigger
language plpgsql
as $$
begin
  new.search_vector := to_tsvector('spanish', coalesce(new.body, ''));
  return new;
end;
$$;

drop trigger if exists trg_ticket_messages_search_vector on public.ticket_messages;
create trigger trg_ticket_messages_search_vector
  before insert or update of body on public.ticket_messages
  for each row execute function public.update_ticket_messages_search_vector();

drop trigger if exists trg_ticket_messages_updated_at on public.ticket_messages;
create trigger trg_ticket_messages_updated_at
  before update on public.ticket_messages
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3.9 ticket_attachments: File metadata + extracted text for Spanish FTS
-- -----------------------------------------------------------------------------
create table if not exists public.ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  message_id uuid references public.ticket_messages(id) on delete set null,
  uploaded_by uuid not null references public.users(id) on delete restrict,
  file_name text not null,
  storage_path text not null,
  storage_provider text not null default 'onedrive' check (storage_provider in ('gdrive', 'onedrive', 'supabase', 'r2')),
  external_item_id text,
  web_url text,
  mime_type text,
  size_bytes bigint check (size_bytes >= 0),
  extracted_text text not null default '',
  search_vector tsvector,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ticket_attachments_ticket on public.ticket_attachments(ticket_id);
create index if not exists idx_ticket_attachments_provider_external on public.ticket_attachments(storage_provider, external_item_id) where external_item_id is not null;
create index if not exists idx_ticket_attachments_search_vector_gin on public.ticket_attachments using gin(search_vector);

create or replace function public.update_ticket_attachments_search_vector()
returns trigger
language plpgsql
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('spanish', coalesce(new.file_name, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(new.extracted_text, '')), 'B');
  return new;
end;
$$;

drop trigger if exists trg_ticket_attachments_search_vector on public.ticket_attachments;
create trigger trg_ticket_attachments_search_vector
  before insert or update of file_name, extracted_text on public.ticket_attachments
  for each row execute function public.update_ticket_attachments_search_vector();

-- Private Supabase Storage bucket (used when STORAGE_PROVIDER=supabase or as zero-config fallback)
insert into storage.buckets (id, name, public, file_size_limit)
values ('ticketera-attachments', 'ticketera-attachments', false, 52428800)
on conflict (id) do update
set file_size_limit = excluded.file_size_limit;

-- -----------------------------------------------------------------------------
-- 3.10 meetings: Microsoft Teams meeting metadata, rounded hours & transcript
-- -----------------------------------------------------------------------------
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  created_by uuid not null references public.users(id) on delete restrict,
  title text not null,
  teams_meeting_id text,
  join_url text,
  scheduled_start_utc timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes >= 0),
  rounded_hours numeric(6,2) not null default 1.0 check (rounded_hours >= 0),
  transcript text not null default '',
  search_vector tsvector,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_meetings_ticket on public.meetings(ticket_id);
create index if not exists idx_meetings_start on public.meetings(scheduled_start_utc);
create index if not exists idx_meetings_search_vector_gin on public.meetings using gin(search_vector);

-- Auto-compute rounded_hours from duration_minutes on insert/update
create or replace function public.sync_meeting_rounded_hours()
returns trigger
language plpgsql
as $$
begin
  new.rounded_hours := public.round_meeting_minutes_to_half_hour(new.duration_minutes);
  return new;
end;
$$;

drop trigger if exists trg_meetings_rounded_hours on public.meetings;
create trigger trg_meetings_rounded_hours
  before insert or update of duration_minutes on public.meetings
  for each row execute function public.sync_meeting_rounded_hours();

create or replace function public.update_meetings_search_vector()
returns trigger
language plpgsql
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('spanish', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(new.transcript, '')), 'B');
  return new;
end;
$$;

drop trigger if exists trg_meetings_search_vector on public.meetings;
create trigger trg_meetings_search_vector
  before insert or update of title, transcript on public.meetings
  for each row execute function public.update_meetings_search_vector();

drop trigger if exists trg_meetings_updated_at on public.meetings;
create trigger trg_meetings_updated_at
  before update on public.meetings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3.11 meeting_availability_slots: /reunion multi-day UTC availability picks
-- -----------------------------------------------------------------------------
create table if not exists public.meeting_availability_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  message_id uuid not null references public.ticket_messages(id) on delete cascade,
  slot_start_utc timestamptz not null,
  slot_end_utc timestamptz not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint chk_slot_range check (slot_end_utc > slot_start_utc)
);

create index if not exists idx_availability_message on public.meeting_availability_slots(message_id);
create index if not exists idx_availability_ticket_user on public.meeting_availability_slots(ticket_id, user_id);
create index if not exists idx_availability_range on public.meeting_availability_slots(slot_start_utc, slot_end_utc);

-- -----------------------------------------------------------------------------
-- 3.12 time_entries: Consultants insert own hours_actual as pending_review;
--      ONLY admin / dispatcher edit hours_billable, approve, or adjust entries.
-- -----------------------------------------------------------------------------
create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete restrict,
  logged_by uuid not null references public.users(id) on delete restrict,
  entry_type public.time_entry_type not null default 'manual',
  work_type text not null default 'analysis' check (work_type in ('analysis', 'development', 'testing', 'meeting', 'support', 'documentation')),
  raw_minutes integer not null default 0 check (raw_minutes >= 0),
  estimated_hours numeric(8,2) not null default 0 check (estimated_hours >= 0),
  hours_actual numeric(8,2) not null default 0 check (hours_actual >= 0),
  hours_billable numeric(8,2) not null default 0 check (hours_billable >= 0),
  billable_hours numeric(8,2) not null default 0 check (billable_hours >= 0),
  real_hours numeric(8,2) not null default 0 check (real_hours >= 0),
  approval_status text not null default 'pending_review' check (approval_status in ('pending_review', 'approved', 'adjusted')),
  approved boolean not null default false,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  adjustment_reason text,
  currency text not null default 'USD',
  notes text,
  work_date date not null default current_date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_time_entries_ticket on public.time_entries(ticket_id);
create index if not exists idx_time_entries_user_date on public.time_entries(user_id, work_date);
create index if not exists idx_time_entries_approval_status on public.time_entries(approval_status);

drop trigger if exists trg_time_entries_updated_at on public.time_entries;
create trigger trg_time_entries_updated_at
  before update on public.time_entries
  for each row execute function public.set_updated_at();

-- =============================================================================
-- 4. BUSINESS LOGIC TRIGGER: Reply to a Closed Ticket -> Spawn Linked Ticket
-- =============================================================================
-- When a client inserts a message on a ticket whose workflow status has
-- is_closed = true, automatically create a new open ticket linked via
-- parent_ticket_id = old_ticket.id and re-route the message to the new ticket.

create or replace function public.handle_reply_to_closed_ticket()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender_role public.user_role;
  v_old_ticket public.tickets%rowtype;
  v_is_closed boolean;
  v_open_status_id uuid;
  v_new_ticket_id uuid;
begin
  select role into v_sender_role
  from public.users
  where id = new.sender_id;

  -- Only auto-spawn for client replies (excluding system notices)
  if v_sender_role <> 'client' or new.message_type = 'system' then
    return new;
  end if;

  select * into v_old_ticket
  from public.tickets
  where id = new.ticket_id;

  if not found then
    return new;
  end if;

  select is_closed into v_is_closed
  from public.workflow_statuses
  where id = v_old_ticket.status_id;

  if coalesce(v_is_closed, false) then
    -- Pick the default open status (fallback to lowest sort_order non-closed)
    select id into v_open_status_id
    from public.workflow_statuses
    where is_closed = false
    order by is_default desc, sort_order asc
    limit 1;

    if v_open_status_id is null then
      return new;
    end if;

    insert into public.tickets (
      title,
      description,
      ticket_type,
      module_code,
      status_id,
      organization_id,
      assigned_to,
      created_by,
      parent_ticket_id
    ) values (
      'Seguimiento: ' || v_old_ticket.title,
      coalesce(new.body, ''),
      v_old_ticket.ticket_type,
      v_old_ticket.module_code,
      v_open_status_id,
      v_old_ticket.organization_id,
      v_old_ticket.assigned_to,
      new.sender_id,
      v_old_ticket.id
    ) returning id into v_new_ticket_id;

    -- Carry over existing participants
    insert into public.ticket_participants (ticket_id, user_id, added_by)
    select v_new_ticket_id, tp.user_id, new.sender_id
    from public.ticket_participants tp
    where tp.ticket_id = v_old_ticket.id
    on conflict do nothing;

    -- Re-attach the incoming client message to the newly created ticket
    new.ticket_id := v_new_ticket_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reply_to_closed_ticket on public.ticket_messages;
create trigger trg_reply_to_closed_ticket
  before insert on public.ticket_messages
  for each row execute function public.handle_reply_to_closed_ticket();

-- =============================================================================
-- 5. GUARD & SYNC TRIGGERS: 3-value hours model & consultant privacy
-- =============================================================================
-- Consultants and clients can NEVER modify estimated_hours, hours_billable,
-- billable_hours, hours_actual, real_hours, or approval_status directly on
-- public.tickets. Only admin / dispatcher (or service_role) may change them.

create or replace function public.sync_ticket_hour_aliases()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.hours_actual, 0) = 0 and coalesce(new.real_hours, 0) > 0 then
      new.hours_actual := new.real_hours;
    else
      new.real_hours := coalesce(new.hours_actual, 0);
    end if;

    if coalesce(new.hours_billable, 0) = 0 and coalesce(new.billable_hours, 0) > 0 then
      new.hours_billable := new.billable_hours;
    else
      new.billable_hours := coalesce(new.hours_billable, 0);
    end if;
  else
    if new.hours_actual is distinct from old.hours_actual then
      new.real_hours := new.hours_actual;
    elsif new.real_hours is distinct from old.real_hours then
      new.hours_actual := new.real_hours;
    end if;

    if new.hours_billable is distinct from old.hours_billable then
      new.billable_hours := new.hours_billable;
    elsif new.billable_hours is distinct from old.billable_hours then
      new.hours_billable := new.billable_hours;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tickets_sync_hour_aliases on public.tickets;
create trigger trg_tickets_sync_hour_aliases
  before insert or update on public.tickets
  for each row execute function public.sync_ticket_hour_aliases();

create or replace function public.protect_ticket_hours()
returns trigger
language plpgsql
as $$
begin
  -- Allow service_role / migrations (when auth.uid() is null)
  if auth.uid() is null then
    return new;
  end if;

  if (new.estimated_hours is distinct from old.estimated_hours
      or new.hours_actual is distinct from old.hours_actual
      or new.hours_billable is distinct from old.hours_billable
      or new.billable_hours is distinct from old.billable_hours
      or new.real_hours is distinct from old.real_hours
      or new.approval_status is distinct from old.approval_status)
     and not public.is_admin_or_dispatcher() then
    raise exception 'Only admin or dispatcher can modify ticket hours or approval_status';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_ticket_hours on public.tickets;
create trigger trg_protect_ticket_hours
  before update on public.tickets
  for each row execute function public.protect_ticket_hours();

-- Sync time_entries hour aliases & approval boolean, and enforce consultant guard
create or replace function public.sync_and_guard_time_entry()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.hours_actual, 0) = 0 and coalesce(new.real_hours, 0) > 0 then
      new.hours_actual := new.real_hours;
    else
      new.real_hours := coalesce(new.hours_actual, 0);
    end if;

    if coalesce(new.hours_billable, 0) = 0 and coalesce(new.billable_hours, 0) > 0 then
      new.hours_billable := new.billable_hours;
    else
      new.billable_hours := coalesce(new.hours_billable, 0);
    end if;

    -- Keep legacy approved boolean in sync with approval_status
    if new.approval_status in ('approved', 'adjusted') then
      new.approved := true;
    elsif new.approved = true and new.approval_status = 'pending_review' then
      new.approval_status := 'approved';
    else
      new.approved := false;
    end if;

    -- Consultants may ONLY log their own hours_actual as pending_review with zero billable hours
    if auth.uid() is not null and not public.is_admin_or_dispatcher() then
      if public.current_user_role() <> 'consultant'
         or new.user_id <> auth.uid()
         or new.logged_by <> auth.uid()
         or new.approval_status <> 'pending_review'
         or new.approved = true
         or coalesce(new.hours_billable, 0) <> 0
         or coalesce(new.billable_hours, 0) <> 0 then
        raise exception 'Consultants can only submit their own pending_review hours_actual without billable hours';
      end if;
    end if;
  else
    -- UPDATE: only admin / dispatcher / service_role may modify time entries
    if auth.uid() is not null and not public.is_admin_or_dispatcher() then
      raise exception 'Only admin or dispatcher can modify or approve time_entries';
    end if;

    if new.hours_actual is distinct from old.hours_actual then
      new.real_hours := new.hours_actual;
    elsif new.real_hours is distinct from old.real_hours then
      new.hours_actual := new.real_hours;
    end if;

    if new.hours_billable is distinct from old.hours_billable then
      new.billable_hours := new.hours_billable;
    elsif new.billable_hours is distinct from old.billable_hours then
      new.hours_billable := new.billable_hours;
    end if;

    if new.approval_status is distinct from old.approval_status then
      new.approved := new.approval_status in ('approved', 'adjusted');
    elsif new.approved is distinct from old.approved then
      new.approval_status := case when new.approved then 'approved' else 'pending_review' end;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_time_entries_sync_and_guard on public.time_entries;
create trigger trg_time_entries_sync_and_guard
  before insert or update on public.time_entries
  for each row execute function public.sync_and_guard_time_entry();

-- =============================================================================
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

alter table public.app_settings enable row level security;
alter table public.workflow_statuses enable row level security;
alter table public.sap_modules enable row level security;
alter table public.organizations enable row level security;
alter table public.users enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_participants enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_attachments enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_availability_slots enable row level security;
alter table public.time_entries enable row level security;

-- app_settings: readable by authenticated users; writable only by admin
create policy "app_settings_read_all" on public.app_settings
  for select to authenticated using (true);
create policy "app_settings_write_admin" on public.app_settings
  for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- workflow_statuses: readable by all authenticated; writable only by admin
create policy "workflow_statuses_read_all" on public.workflow_statuses
  for select to authenticated using (true);
create policy "workflow_statuses_write_admin" on public.workflow_statuses
  for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- sap_modules: readable by all authenticated; writable only by admin
create policy "sap_modules_read_all" on public.sap_modules
  for select to authenticated using (true);
create policy "sap_modules_write_admin" on public.sap_modules
  for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- organizations: internal staff see all; clients see only their own org
create policy "organizations_select" on public.organizations
  for select to authenticated
  using (
    public.current_user_role() in ('admin', 'dispatcher', 'consultant')
    or id = public.current_user_org_id()
  );
create policy "organizations_write_admin" on public.organizations
  for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- users: internal staff see all; clients see self & same org; only admin manages
create policy "users_select" on public.users
  for select to authenticated
  using (
    public.current_user_role() in ('admin', 'dispatcher', 'consultant')
    or id = auth.uid()
    or organization_id = public.current_user_org_id()
  );
create policy "users_update_self_or_admin" on public.users
  for update to authenticated
  using (id = auth.uid() or public.current_user_role() = 'admin')
  with check (id = auth.uid() or public.current_user_role() = 'admin');
create policy "users_insert_delete_admin" on public.users
  for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- tickets: admin/dispatcher full access; consultants see assigned/participating;
-- clients see their organization's tickets. (Hours edits guarded by trigger.)
create policy "tickets_select" on public.tickets
  for select to authenticated
  using (
    public.is_admin_or_dispatcher()
    or (public.current_user_role() = 'consultant' and (
          assigned_to = auth.uid()
          or exists (
            select 1 from public.ticket_participants tp
            where tp.ticket_id = tickets.id and tp.user_id = auth.uid()
          )
        ))
    or (public.current_user_role() = 'client' and organization_id = public.current_user_org_id())
  );
create policy "tickets_insert" on public.tickets
  for insert to authenticated
  with check (
    public.is_admin_or_dispatcher()
    or (public.current_user_role() = 'client' and organization_id = public.current_user_org_id() and created_by = auth.uid())
  );
create policy "tickets_update" on public.tickets
  for update to authenticated
  using (
    public.is_admin_or_dispatcher()
    or (public.current_user_role() = 'consultant' and assigned_to = auth.uid())
  )
  with check (
    public.is_admin_or_dispatcher()
    or (public.current_user_role() = 'consultant' and assigned_to = auth.uid())
  );
create policy "tickets_delete_admin" on public.tickets
  for delete to authenticated
  using (public.current_user_role() = 'admin');

-- ticket_participants
create policy "ticket_participants_select" on public.ticket_participants
  for select to authenticated using (true);
create policy "ticket_participants_write" on public.ticket_participants
  for all to authenticated
  using (public.is_admin_or_dispatcher() or public.current_user_role() = 'consultant')
  with check (public.is_admin_or_dispatcher() or public.current_user_role() = 'consultant');

-- ticket_messages: readable/insertable by users who can access the ticket
create policy "ticket_messages_select" on public.ticket_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.tickets t
      where t.id = ticket_messages.ticket_id
    )
  );
create policy "ticket_messages_insert" on public.ticket_messages
  for insert to authenticated
  with check (sender_id = auth.uid());

-- ticket_attachments
create policy "ticket_attachments_select" on public.ticket_attachments
  for select to authenticated
  using (
    exists (
      select 1 from public.tickets t
      where t.id = ticket_attachments.ticket_id
    )
  );
create policy "ticket_attachments_insert" on public.ticket_attachments
  for insert to authenticated
  with check (uploaded_by = auth.uid());

-- meetings
create policy "meetings_select" on public.meetings
  for select to authenticated
  using (
    exists (
      select 1 from public.tickets t
      where t.id = meetings.ticket_id
    )
  );
create policy "meetings_write" on public.meetings
  for all to authenticated
  using (public.is_admin_or_dispatcher() or public.current_user_role() = 'consultant')
  with check (public.is_admin_or_dispatcher() or public.current_user_role() = 'consultant');

-- meeting_availability_slots: users manage their own slots; all ticket viewers can read
create policy "availability_slots_select" on public.meeting_availability_slots
  for select to authenticated using (true);
create policy "availability_slots_insert_own" on public.meeting_availability_slots
  for insert to authenticated
  with check (user_id = auth.uid());
create policy "availability_slots_delete_own" on public.meeting_availability_slots
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin_or_dispatcher());

-- time_entries: Consultants may read their own entries and INSERT pending_review
-- hours_actual (with 0 billable hours) ONLY on assigned/participating tickets.
-- ONLY admin and dispatcher can set hours_billable, approve, adjust, update, or delete.
-- Clients may read only approved/adjusted entries for their organization.
drop policy if exists "time_entries_select" on public.time_entries;
drop policy if exists "time_entries_write_manager_only" on public.time_entries;
drop policy if exists "time_entries_insert_consultant_own" on public.time_entries;
drop policy if exists "time_entries_insert_manager" on public.time_entries;
drop policy if exists "time_entries_update_manager" on public.time_entries;
drop policy if exists "time_entries_delete_manager" on public.time_entries;

create policy "time_entries_select" on public.time_entries
  for select to authenticated
  using (
    public.is_admin_or_dispatcher()
    or (public.current_user_role() = 'consultant' and user_id = auth.uid())
    or (
      public.current_user_role() = 'client'
      and approval_status in ('approved', 'adjusted')
      and exists (
        select 1 from public.tickets t
        where t.id = time_entries.ticket_id
          and t.organization_id = public.current_user_org_id()
      )
    )
  );
create policy "time_entries_insert_consultant_own" on public.time_entries
  for insert to authenticated
  with check (
    public.current_user_role() = 'consultant'
    and user_id = auth.uid()
    and logged_by = auth.uid()
    and approval_status = 'pending_review'
    and approved = false
    and coalesce(hours_billable, 0) = 0
    and coalesce(billable_hours, 0) = 0
    and exists (
      select 1 from public.tickets t
      where t.id = time_entries.ticket_id
        and (
          t.assigned_to = auth.uid()
          or exists (
            select 1 from public.ticket_participants tp
            where tp.ticket_id = t.id and tp.user_id = auth.uid()
          )
        )
    )
  );
create policy "time_entries_insert_manager" on public.time_entries
  for insert to authenticated
  with check (public.is_admin_or_dispatcher());
create policy "time_entries_update_manager" on public.time_entries
  for update to authenticated
  using (public.is_admin_or_dispatcher())
  with check (public.is_admin_or_dispatcher());
create policy "time_entries_delete_manager" on public.time_entries
  for delete to authenticated
  using (public.is_admin_or_dispatcher());

-- Consultant-safe views excluding hours_billable, client rates, and net margins
create or replace view public.consultant_tickets
with (security_invoker = true) as
select
  t.id,
  t.code,
  t.title,
  t.ticket_type,
  t.module_code,
  t.status_id,
  t.organization_id,
  t.assigned_to,
  t.estimated_hours,
  t.hours_actual,
  t.is_archived,
  t.created_at,
  t.updated_at
from public.tickets t;

create or replace view public.consultant_time_entries
with (security_invoker = true) as
select
  te.id,
  te.ticket_id,
  te.user_id,
  te.entry_type,
  te.work_type,
  te.work_date,
  te.hours_actual,
  te.approval_status,
  te.notes,
  te.created_at,
  te.updated_at
from public.time_entries te;

-- =============================================================================
-- 7. SEED DATA (SAP Preset)
-- =============================================================================

-- Default workflow_statuses (SAP preset)
insert into public.workflow_statuses (code, label, description, color, sort_order, is_default, is_closed)
values
  ('OPEN',    'Abierto',        'Ticket registrado y pendiente de asignación o inicio', '#2563EB', 1, true,  false),
  ('DEV',     'En desarrollo',  'Consultor trabajando en análisis o configuración',     '#D97706', 2, false, false),
  ('TEST',    'Pruebas',        'En revisión o pruebas funcionales / QA',               '#7C3AED', 3, false, false),
  ('PROD',    'Producción',     'Desplegado en ambiente productivo',                    '#0891B2', 4, false, false),
  ('CLOSED',  'Cerrado',        'Ticket finalizado y archivado',                        '#16A34A', 5, false, true)
on conflict (code) do update
set
  label = excluded.label,
  description = excluded.description,
  color = excluded.color,
  sort_order = excluded.sort_order,
  is_default = excluded.is_default,
  is_closed = excluded.is_closed;

-- Default SAP modules
insert into public.sap_modules (code, name, description, sort_order)
values
  ('CO',    'Controlling',            'Costos, centros de coste, órdenes internas y rentabilidad', 1),
  ('FI',    'Financial Accounting',   'Contabilidad general, AP, AR, activos fijos y tesorería',   2),
  ('MM',    'Materials Management',   'Compras, inventarios, maestros de materiales y proveedores',3),
  ('SD',    'Sales & Distribution',   'Ventas, facturación, precios y logística de salida',        4),
  ('PP',    'Production Planning',    'Planificación de producción, listas de materiales y MRP',   5),
  ('ABAP',  'ABAP Development',       'Desarrollos a medida, reportes, BAPIs y ampliaciones',      6),
  ('BASIS', 'Basis & Infrastructure', 'Administración técnica, transportes, roles y rendimiento',  7),
  ('HCM',   'Human Capital Mgmt',     'Recursos humanos y nómina',                                 8),
  ('PM',    'Plant Maintenance',      'Mantenimiento de planta y equipos',                         9),
  ('QM',    'Quality Management',     'Gestión de calidad e inspecciones',                        10)
on conflict (code) do update
set
  name = excluded.name,
  description = excluded.description,
  sort_order = excluded.sort_order;
