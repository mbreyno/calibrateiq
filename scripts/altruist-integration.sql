-- Altruist Open API connection storage.
--
-- One row per firm (the admin's advisor id; sub-users share it). OAuth tokens
-- live in Supabase Vault, encrypted at rest; this table holds only their vault
-- ids. RLS is on with no policies and anon/authenticated have no grants, so
-- only server routes using the service role can reach it. Token reads and
-- writes go through the SECURITY DEFINER functions below, which only the
-- service role may execute.

create table if not exists public.altruist_connections (
  advisor_id          uuid primary key references public.advisors(id) on delete cascade,
  environment         text not null check (environment in ('sandbox', 'production')),
  refresh_secret_id   uuid not null,
  access_secret_id    uuid not null,
  access_expires_at   timestamptz not null,
  refresh_lease_until timestamptz,
  status              text not null default 'active' check (status in ('active', 'needs_reauth')),
  connected_by        uuid references auth.users(id) on delete set null,
  connected_at        timestamptz not null default now(),
  last_refreshed_at   timestamptz not null default now()
);

alter table public.altruist_connections enable row level security;
revoke all on public.altruist_connections from anon, authenticated;

-- Store tokens after connecting (p_connected_by set) or after a refresh.
-- Clears any refresh lease and marks the connection active.
create or replace function public.altruist_save_tokens(
  p_advisor_id        uuid,
  p_environment       text,
  p_refresh_token     text,
  p_access_token      text,
  p_access_expires_at timestamptz,
  p_connected_by      uuid default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.altruist_connections%rowtype;
begin
  select * into existing from public.altruist_connections where advisor_id = p_advisor_id for update;

  if found then
    perform vault.update_secret(existing.refresh_secret_id, p_refresh_token);
    perform vault.update_secret(existing.access_secret_id, p_access_token);
    update public.altruist_connections set
      environment         = p_environment,
      access_expires_at   = p_access_expires_at,
      refresh_lease_until = null,
      status              = 'active',
      last_refreshed_at   = now(),
      connected_by        = coalesce(p_connected_by, connected_by),
      connected_at        = case when p_connected_by is not null then now() else connected_at end
    where advisor_id = p_advisor_id;
  else
    insert into public.altruist_connections
      (advisor_id, environment, refresh_secret_id, access_secret_id, access_expires_at, connected_by)
    values (
      p_advisor_id,
      p_environment,
      vault.create_secret(p_refresh_token, 'altruist_refresh_' || p_advisor_id),
      vault.create_secret(p_access_token,  'altruist_access_'  || p_advisor_id),
      p_access_expires_at,
      p_connected_by
    );
  end if;
end;
$$;

create or replace function public.altruist_get_tokens(p_advisor_id uuid)
returns table (
  environment       text,
  status            text,
  refresh_token     text,
  access_token      text,
  access_expires_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select c.environment, c.status, r.decrypted_secret, a.decrypted_secret, c.access_expires_at
  from public.altruist_connections c
  join vault.decrypted_secrets r on r.id = c.refresh_secret_id
  join vault.decrypted_secrets a on a.id = c.access_secret_id
  where c.advisor_id = p_advisor_id;
$$;

-- Refresh tokens rotate, so two concurrent refreshes would break the
-- connection. A caller must win this lease before refreshing.
create or replace function public.altruist_claim_refresh(p_advisor_id uuid, p_lease_seconds int default 30)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    update public.altruist_connections
    set refresh_lease_until = now() + make_interval(secs => p_lease_seconds)
    where advisor_id = p_advisor_id
      and status = 'active'
      and (refresh_lease_until is null or refresh_lease_until < now())
    returning 1
  )
  select exists (select 1 from claimed);
$$;

create or replace function public.altruist_end_refresh(p_advisor_id uuid, p_needs_reauth boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.altruist_connections
  set refresh_lease_until = null,
      status = case when p_needs_reauth then 'needs_reauth' else status end
  where advisor_id = p_advisor_id;
$$;

create or replace function public.altruist_delete_connection(p_advisor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.altruist_connections%rowtype;
begin
  select * into existing from public.altruist_connections where advisor_id = p_advisor_id;
  if found then
    delete from vault.secrets where id in (existing.refresh_secret_id, existing.access_secret_id);
    delete from public.altruist_connections where advisor_id = p_advisor_id;
  end if;
end;
$$;

do $$
declare fn text;
begin
  foreach fn in array array[
    'altruist_save_tokens(uuid, text, text, text, timestamptz, uuid)',
    'altruist_get_tokens(uuid)',
    'altruist_claim_refresh(uuid, int)',
    'altruist_end_refresh(uuid, boolean)',
    'altruist_delete_connection(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
