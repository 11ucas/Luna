-- Luna: profiles, bound mailboxes, verification inbox and OAuth state.
-- Apply with `supabase db push` or paste into the Supabase SQL editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login text not null default '',
  name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.email_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null default 'google' check (provider = 'google'),
  email text not null,
  status text not null default 'active' check (status in ('active', 'error', 'paused')),
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  -- Gmail sync bookkeeping and encrypted OAuth tokens. These four columns are
  -- deliberately NOT granted to `authenticated`; only the service role (inside
  -- Edge Functions) can read or write them.
  history_id text,
  access_token_encrypted text,
  refresh_token_encrypted text,
  token_iv text,
  token_expires_at timestamptz,
  unique (user_id, email)
);

create table if not exists public.verification_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid references public.email_accounts (id) on delete cascade,
  message_id text,
  kind text not null check (kind in ('code', 'link')),
  sender_name text not null default '',
  sender_address text not null default '',
  code text,
  link text,
  subject text not null default '',
  snippet text not null default '',
  channel text not null default 'email' check (channel in ('email', 'sms')),
  account_email text,
  received_at timestamptz not null default now(),
  read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, message_id)
);

create table if not exists public.oauth_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  state text not null unique,
  redirect_to text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists oauth_states_expires_at_idx on public.oauth_states (expires_at);

create table if not exists public.gmail_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  topic text not null,
  subscription text,
  expires_at timestamptz,
  history_id text,
  updated_at timestamptz not null default now()
);

create index if not exists verification_items_user_received_idx
  on public.verification_items (user_id, received_at desc);
create index if not exists verification_items_user_kind_received_idx
  on public.verification_items (user_id, kind, received_at desc);
create index if not exists verification_items_unread_idx
  on public.verification_items (user_id, received_at desc) where read = false;
create index if not exists email_accounts_user_status_idx
  on public.email_accounts (user_id, status);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists gmail_subscriptions_set_updated_at on public.gmail_subscriptions;
create trigger gmail_subscriptions_set_updated_at
  before update on public.gmail_subscriptions
  for each row execute function public.set_updated_at();

-- GitHub OAuth users are mirrored into profiles at sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, login, name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'user_name',
             new.raw_user_meta_data ->> 'preferred_username',
             new.raw_user_meta_data ->> 'login', ''),
    coalesce(new.raw_user_meta_data ->> 'full_name',
             new.raw_user_meta_data ->> 'name',
             new.email, ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.email_accounts enable row level security;
alter table public.verification_items enable row level security;
alter table public.oauth_states enable row level security;
alter table public.gmail_subscriptions enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (auth.uid() = id);
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (auth.uid() = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists email_accounts_select_own on public.email_accounts;
create policy email_accounts_select_own on public.email_accounts
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists email_accounts_insert_own on public.email_accounts;
create policy email_accounts_insert_own on public.email_accounts
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists email_accounts_update_own on public.email_accounts;
create policy email_accounts_update_own on public.email_accounts
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists email_accounts_delete_own on public.email_accounts;
create policy email_accounts_delete_own on public.email_accounts
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists verification_items_select_own on public.verification_items;
create policy verification_items_select_own on public.verification_items
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists verification_items_insert_own on public.verification_items;
create policy verification_items_insert_own on public.verification_items
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists verification_items_update_own on public.verification_items;
create policy verification_items_update_own on public.verification_items
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists verification_items_delete_own on public.verification_items;
create policy verification_items_delete_own on public.verification_items
  for delete to authenticated using (auth.uid() = user_id);

-- No policies on oauth_states / gmail_subscriptions: service role only.

-- ---------------------------------------------------------------------------
-- Column privileges: the app must never see encrypted Google tokens.
-- ---------------------------------------------------------------------------

revoke all on table public.email_accounts from anon, authenticated;
grant select (id, provider, email, status, connected_at, last_synced_at)
  on public.email_accounts to authenticated;
grant insert (user_id, provider, email, status, connected_at, last_synced_at)
  on public.email_accounts to authenticated;
grant update (status, last_synced_at) on public.email_accounts to authenticated;
grant delete on public.email_accounts to authenticated;

revoke all on table public.verification_items from anon, authenticated;
grant select, insert, update, delete on public.verification_items to authenticated;

revoke all on table public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;

revoke all on table public.oauth_states from anon, authenticated;
revoke all on table public.gmail_subscriptions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: new INSERTs reach the app through the postgres_changes channel.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'verification_items'
  ) then
    alter publication supabase_realtime add table public.verification_items;
  end if;
end $$;
