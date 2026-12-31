-- v6: lock-screen timer alerts (Web Push).
-- Run after 005_workout_timer.sql, in Supabase: SQL Editor -> paste -> Run. Then run 002_grants.sql
-- again, then supabase/push-setup.sql (once you have the sender's URL and secret). Safe to run more than once.
--
-- How it works: while a rest or timed set counts down, the app keeps one "alarm" row per user
-- (when it ends + what to say). A pg_cron job (push-setup.sql) calls dispatch_push_alarms() every
-- 5 seconds; when an alarm is due it deletes it and posts it, with the user's devices, to the push
-- sender (api/push.ts on Vercel), which delivers the notifications. A phone can't run the app's
-- timer while it is locked, so the alert has to come from here.
--
--   push_subscriptions  one row per device that turned alerts on (owner only)
--   push_alarms         at most one pending alarm per user (owner only)
--   private.push_config the sender's URL and shared secret (not reachable through the API)

begin;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception '006_push.sql needs 001_init.sql first (public.profiles does not exist)';
  end if;
end $$;

-- ───────── 1. Devices ─────────
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "own push subscriptions" on public.push_subscriptions;
create policy "own push subscriptions" on public.push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Register this device for the signed-in user. A device that someone else signed in on before
-- moves to the current user (the table policy alone couldn't take over their row).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.push_subscriptions as s (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- ───────── 2. Alarms ─────────
create table if not exists public.push_alarms (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  fire_at timestamptz not null,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 240),
  created_at timestamptz not null default now()
);
create index if not exists push_alarms_fire_at_idx on public.push_alarms(fire_at);
alter table public.push_alarms enable row level security;
drop policy if exists "own push alarms" on public.push_alarms;
create policy "own push alarms" on public.push_alarms
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────── 3. Sender config (private) ─────────
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.push_config (
  id int primary key default 1 check (id = 1),
  url text not null check (url like 'https://%'),
  secret text not null check (char_length(secret) >= 32)
);

-- ───────── 4. Dispatch (run by pg_cron) ─────────
-- Takes the due alarms and posts them, with their users' devices, to the sender. Returns how many
-- notifications it sent off. Without a config or pg_net it does nothing.
create or replace function public.dispatch_push_alarms()
returns int language plpgsql security definer set search_path = '' as $$
declare
  cfg record;
  batch jsonb;
  n int;
begin
  select url, secret into cfg from private.push_config where id = 1;
  if cfg is null then
    return 0;
  end if;
  with due as (
    delete from public.push_alarms where fire_at <= now() returning user_id, title, body
  )
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'title', d.title, 'body', d.body)), count(*)
  into batch, n
  from due d join public.push_subscriptions s on s.user_id = d.user_id;
  if n > 0 then
    perform net.http_post(
      url := cfg.url,
      body := jsonb_build_object('messages', batch),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
      timeout_milliseconds := 10000
    );
  end if;
  return n;
end $$;

-- The sender calls this (with the shared secret) for devices the push service says are gone.
create or replace function public.drop_push_subscriptions(p_secret text, p_endpoints text[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not exists (select 1 from private.push_config c where c.secret = p_secret) then
    raise exception 'not allowed';
  end if;
  delete from public.push_subscriptions where endpoint = any(p_endpoints);
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────── 5. Privileges (002_grants.sql repeats these) ─────────
grant select, insert, update, delete on public.push_subscriptions, public.push_alarms to authenticated;
revoke all on public.push_subscriptions, public.push_alarms from anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
revoke execute on function public.save_push_subscription(text, text, text) from anon, public;
revoke execute on function public.dispatch_push_alarms() from anon, authenticated, public;
-- The sender has no user session: it signs in as nobody and proves itself with the secret.
grant execute on function public.drop_push_subscriptions(text, text[]) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
