-- QuickSend database schema
-- Run this in the Supabase SQL editor (or with `supabase db push`).
-- It is written to be safe to re-run and to upgrade an existing QuickSend
-- database in place: tables are created only when missing, and columns the
-- application code relies on are added when missing.

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- applications: one row per tenant (product) using QuickSend
-- ---------------------------------------------------------------------------
create table if not exists applications (
  id          uuid primary key default gen_random_uuid(),
  name        varchar not null,
  created_at  timestamptz not null default now()
);

alter table applications add column if not exists type varchar not null default 'web';
alter table applications add column if not exists api_key varchar;
alter table applications add column if not exists api_key_hash varchar;
alter table applications add column if not exists api_key_prefix varchar;
alter table applications add column if not exists rate_limit integer not null default 1000;
alter table applications add column if not exists is_active boolean not null default true;
alter table applications add column if not exists updated_at timestamptz not null default now();

-- Older installs stored the raw key. Hash it so lookups work by hash, keep a
-- short prefix for display, then drop the raw key.
update applications
   set api_key_hash   = encode(digest(api_key, 'sha256'), 'hex'),
       api_key_prefix = left(api_key, 12)
 where api_key is not null and api_key_hash is null;

alter table applications drop column if exists api_key;
create unique index if not exists applications_api_key_hash_idx on applications (api_key_hash);

-- ---------------------------------------------------------------------------
-- subscribers: the people an application sends to, keyed by the app's own id
-- ---------------------------------------------------------------------------
create table if not exists subscribers (
  id                  uuid primary key default gen_random_uuid(),
  application_id      uuid not null references applications(id) on delete cascade,
  external_id         varchar not null,
  email               varchar,
  phone_number        varchar,
  push_tokens         text[] not null default '{}',
  preferred_language  varchar not null default 'en',
  metadata            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (application_id, external_id)
);

-- ---------------------------------------------------------------------------
-- notification_templates
-- ---------------------------------------------------------------------------
create table if not exists notification_templates (
  id                uuid primary key default gen_random_uuid(),
  event_name        varchar not null,
  channel           varchar not null,
  template_content  text not null,
  created_at        timestamptz not null default now()
);

alter table notification_templates add column if not exists application_id uuid references applications(id) on delete cascade;
alter table notification_templates add column if not exists language varchar not null default 'en';
alter table notification_templates add column if not exists subject text;
alter table notification_templates add column if not exists version integer not null default 1;
alter table notification_templates add column if not exists is_active boolean not null default true;
alter table notification_templates add column if not exists updated_at timestamptz not null default now();

create index if not exists notification_templates_lookup_idx
  on notification_templates (application_id, event_name, channel, language, is_active);

-- ---------------------------------------------------------------------------
-- notifications: one row per (trigger, channel)
-- ---------------------------------------------------------------------------
create table if not exists notifications (
  id              varchar primary key,
  application_id  uuid references applications(id) on delete cascade,
  event_name      varchar not null,
  recipient_id    varchar not null,
  channel         varchar not null,
  priority        varchar not null default 'transactional',
  status          varchar not null default 'queued',
  created_at      timestamptz not null default now()
);

alter table notifications add column if not exists request_id varchar;
alter table notifications add column if not exists data jsonb not null default '{}'::jsonb;
alter table notifications add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table notifications add column if not exists retry_count integer not null default 0;
alter table notifications add column if not exists read_at timestamptz;
alter table notifications add column if not exists sent_at timestamptz;
alter table notifications add column if not exists updated_at timestamptz not null default now();
alter table notifications add column if not exists rendered_subject text;
alter table notifications add column if not exists rendered_body text;

-- Idempotency is per application and per channel.
create unique index if not exists notifications_request_idx
  on notifications (application_id, request_id, channel) where request_id is not null;
create index if not exists notifications_app_created_idx on notifications (application_id, created_at desc);
create index if not exists notifications_inbox_idx on notifications (application_id, recipient_id, channel, created_at desc);
create index if not exists notifications_status_idx on notifications (application_id, status);

-- ---------------------------------------------------------------------------
-- Upgrade older layouts: the first design keyed recipients by a users(id)
-- UUID and made request_id unique across every application. QuickSend now
-- uses each application's own user ids (text) and scopes request_id per app.
-- ---------------------------------------------------------------------------
do $$
declare
  fk record;
begin
  -- Drop foreign keys from recipient/user columns to the old users table.
  for fk in
    select tc.table_name, tc.constraint_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu
        on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
     where tc.constraint_type = 'FOREIGN KEY'
       and tc.table_schema = 'public'
       and ((tc.table_name = 'notifications' and kcu.column_name = 'recipient_id')
         or (tc.table_name = 'user_notification_preferences' and kcu.column_name = 'user_id'))
  loop
    execute format('alter table %I drop constraint %I', fk.table_name, fk.constraint_name);
  end loop;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'notifications'
                and column_name = 'recipient_id' and data_type <> 'character varying') then
    alter table notifications alter column recipient_id type varchar using recipient_id::text;
  end if;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'user_notification_preferences'
                and column_name = 'user_id' and data_type <> 'character varying') then
    alter table user_notification_preferences alter column user_id type varchar using user_id::text;
  end if;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'notifications'
                and column_name = 'id' and data_type <> 'character varying') then
    alter table notification_deliveries drop constraint if exists notification_deliveries_notification_id_fkey;
    alter table notifications alter column id type varchar using id::text;
  end if;

  -- request_id used to be unique across all applications.
  alter table notifications drop constraint if exists notifications_request_id_key;
end
$$;

-- ---------------------------------------------------------------------------
-- notification_deliveries: the delivery timeline (one row per attempt/event)
-- ---------------------------------------------------------------------------
create table if not exists notification_deliveries (
  id                   uuid primary key default gen_random_uuid(),
  notification_id      varchar not null references notifications(id) on delete cascade,
  provider_name        varchar not null,
  delivery_status      varchar not null,
  provider_message_id  varchar,
  error                text,
  attempt              integer not null default 1,
  created_at           timestamptz not null default now()
);

alter table notification_deliveries add column if not exists error text;
alter table notification_deliveries add column if not exists attempt integer not null default 1;
alter table notification_deliveries add column if not exists created_at timestamptz not null default now();

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'notification_deliveries'
                and column_name = 'notification_id' and data_type <> 'character varying') then
    alter table notification_deliveries drop constraint if exists notification_deliveries_notification_id_fkey;
    alter table notification_deliveries alter column notification_id type varchar using notification_id::text;
  end if;
  if not exists (select 1 from information_schema.table_constraints
                  where table_schema = 'public' and table_name = 'notification_deliveries'
                    and constraint_name = 'notification_deliveries_notification_id_fkey') then
    alter table notification_deliveries
      add constraint notification_deliveries_notification_id_fkey
      foreign key (notification_id) references notifications(id) on delete cascade;
  end if;
end
$$;

create index if not exists notification_deliveries_notification_idx
  on notification_deliveries (notification_id, created_at);

-- ---------------------------------------------------------------------------
-- user_notification_preferences: per subscriber, per event
-- ---------------------------------------------------------------------------
create table if not exists user_notification_preferences (
  id              uuid primary key default gen_random_uuid(),
  user_id         varchar not null,
  event_name      varchar not null,
  email_enabled   boolean not null default true,
  sms_enabled     boolean not null default true,
  push_enabled    boolean not null default true,
  inapp_enabled   boolean not null default true,
  updated_at      timestamptz not null default now()
);

alter table user_notification_preferences add column if not exists application_id uuid references applications(id) on delete cascade;

create unique index if not exists user_notification_preferences_unique_idx
  on user_notification_preferences (application_id, user_id, event_name);

-- ---------------------------------------------------------------------------
-- Rows saved before applications were scoped have no application. When there
-- is exactly one application, they clearly belong to it.
-- ---------------------------------------------------------------------------
do $$
declare
  only_app uuid;
begin
  if (select count(*) from applications) = 1 then
    select id into only_app from applications limit 1;
    update notification_templates        set application_id = only_app where application_id is null;
    update notifications                 set application_id = only_app where application_id is null;
    update user_notification_preferences set application_id = only_app where application_id is null;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Row level security: QuickSend's API uses the service role key, which
-- bypasses RLS. Enabling RLS with no policies keeps the anon key (used by the
-- keep-alive workflow) from reading or writing any of these tables.
-- ---------------------------------------------------------------------------
alter table applications                   enable row level security;
alter table subscribers                    enable row level security;
alter table notification_templates         enable row level security;
alter table notifications                  enable row level security;
alter table notification_deliveries        enable row level security;
alter table user_notification_preferences  enable row level security;

commit;
