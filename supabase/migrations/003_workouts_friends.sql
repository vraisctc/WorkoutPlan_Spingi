-- v2: Programs become Workouts (one session each) and coach/client links become friendships.
-- Run once, after 001_init.sql and 002_grants.sql, in Supabase: SQL Editor -> paste -> Run.
-- Everything runs in one transaction: if any step fails, nothing changes.
--
--   programs            -> workouts        (days jsonb split: one workout per day)
--   program_assignments -> workout_shares  (program_id -> workout_id, client_id -> user_id)
--   profiles.coach_id   -> friendships     (one row per direction)
--   remove_client       -> remove_friend,  get_shared_program -> get_shared_workout

begin;

do $$
begin
  if to_regclass('public.programs') is null then
    raise exception '003_workouts_friends.sql has already been applied (public.programs no longer exists)';
  end if;
end $$;

-- ───────── 1. Old policies and helpers (they reference the v1 names) ─────────
drop policy if exists "read related profiles" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
drop policy if exists "owner manages programs" on public.programs;
drop policy if exists "assigned clients read programs" on public.programs;
drop policy if exists "read assignments" on public.program_assignments;
drop policy if exists "coach assigns" on public.program_assignments;
drop policy if exists "coach unassigns" on public.program_assignments;
drop policy if exists "clients read coach exercises" on public.custom_exercises;

drop function if exists public.remove_client(uuid);
drop function if exists public.get_shared_program(uuid);
drop function if exists public.is_assigned(uuid);
drop function if exists public.owns_program(uuid);
drop function if exists public.my_coach_id();

-- ───────── 2. Renames ─────────
alter table public.programs rename to workouts;
alter table public.workouts rename column source_program_id to source_workout_id;
alter table public.workouts alter column title set default 'New workout';

alter table public.program_assignments rename to workout_shares;
alter table public.workout_shares rename column program_id to workout_id;
alter table public.workout_shares rename column client_id to user_id;
alter table public.workout_shares rename column assigned_at to shared_at;

alter table public.workout_sessions rename column program_id to workout_id;
alter table public.workout_sessions alter column day_id drop not null;

-- Constraint and index names follow the tables and columns, e.g. programs_owner_id_fkey ->
-- workouts_owner_id_fkey, program_assignments_client_id_fkey -> workout_shares_user_id_fkey
-- (renaming a pkey/unique constraint renames its index too).
do $$
declare
  r record;
  new_name text;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.conrelid in ('public.workouts'::regclass, 'public.workout_shares'::regclass, 'public.workout_sessions'::regclass)
  loop
    new_name := case
      when r.conname like 'programs\_%' then
        'workouts_' || replace(substr(r.conname, length('programs_') + 1), 'source_program_id', 'source_workout_id')
      when r.conname like 'program\_assignments\_%' then
        'workout_shares_' || replace(replace(replace(substr(r.conname, length('program_assignments_') + 1),
          'program_id', 'workout_id'), 'client_id', 'user_id'), 'assigned_at', 'shared_at')
      when r.conname like 'workout\_sessions\_program\_id\_%' then
        replace(r.conname, '_program_id_', '_workout_id_')
    end;
    if new_name is not null and new_name <> r.conname then
      execute format('alter table %s rename constraint %I to %I', r.tbl, r.conname, new_name);
    end if;
  end loop;
end $$;
alter index if exists public.programs_owner_id_idx rename to workouts_owner_id_idx;
alter index if exists public.program_assignments_client_id_idx rename to workout_shares_user_id_idx;

-- ───────── 3. One workout per day ─────────
alter table public.workouts
  add column weekdays int[] not null default '{}',
  add column items jsonb not null default '[]';

-- One row per (program, day). The first day keeps the program's id, so existing shares,
-- share links, copies and logged sessions still point at it.
create temp table _workout_split on commit drop as
select
  w.id as old_id,
  d.ord::int as ord,
  count(*) over (partition by w.id)::int as n_days,
  case when d.ord = 1 then w.id else gen_random_uuid() end as new_id,
  d.day ->> 'id' as day_id,
  coalesce(nullif(btrim(d.day ->> 'name'), ''), 'Day ' || d.ord) as day_name,
  array(
    select distinct x::int as wd
    from jsonb_array_elements_text(case jsonb_typeof(d.day -> 'weekdays') when 'array' then d.day -> 'weekdays' else '[]'::jsonb end) x
    where x ~ '^[0-9]+$'
    order by wd
  ) as weekdays,
  case jsonb_typeof(d.day -> 'items') when 'array' then d.day -> 'items' else '[]'::jsonb end as items
from public.workouts w
cross join lateral jsonb_array_elements(case jsonb_typeof(w.days) when 'array' then w.days else '[]'::jsonb end)
  with ordinality as d(day, ord);

-- Days 2..n become new workouts (share_token is unique: it stays on the first day only).
insert into public.workouts (id, owner_id, title, description, weekdays, items, source_workout_id, share_token, updated_at)
select s.new_id, w.owner_id, w.title || ' · ' || s.day_name, w.description, s.weekdays, s.items,
       w.source_workout_id, null, w.updated_at
from _workout_split s
join public.workouts w on w.id = s.old_id
where s.ord > 1;

-- Day 1 stays in the original row.
update public.workouts w set
  title = case when s.n_days > 1 then w.title || ' · ' || s.day_name else w.title end,
  weekdays = s.weekdays,
  items = s.items
from _workout_split s
where s.ord = 1 and w.id = s.new_id;

-- Whoever could see the program can see every workout split from it.
insert into public.workout_shares (workout_id, user_id, shared_at)
select s.new_id, ws.user_id, ws.shared_at
from _workout_split s
join public.workout_shares ws on ws.workout_id = s.old_id
where s.ord > 1
on conflict do nothing;

-- Logged sessions follow the day they were logged against.
update public.workout_sessions ses set workout_id = s.new_id
from _workout_split s
where s.ord > 1 and ses.workout_id = s.old_id and ses.day_id = s.day_id;

drop table _workout_split;
alter table public.workouts drop column days;

-- ───────── 4. Friends ─────────
create table public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  constraint friendships_not_self check (user_id <> friend_id)
);
create index friendships_friend_id_idx on public.friendships (friend_id);

-- Every coach/client link becomes a mutual friendship.
insert into public.friendships (user_id, friend_id)
select id, coach_id from public.profiles where coach_id is not null and coach_id <> id
union
select coach_id, id from public.profiles where coach_id is not null and coach_id <> id
on conflict do nothing;

alter table public.profiles drop column coach_id;
alter table public.profiles drop column role;

-- ───────── 5. Helpers (security definer: avoid RLS recursion) ─────────
create function public.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships where user_id = auth.uid() and friend_id = other)
$$;

create function public.owns_workout(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workouts where id = w and owner_id = auth.uid())
$$;

create function public.is_shared_with_me(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workout_shares where workout_id = w and user_id = auth.uid())
$$;

-- ───────── 6. RPCs ─────────
-- Accepting someone's invite link makes the two of you friends (both directions). Safe to repeat.
create or replace function public.accept_invite(invite_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  inviter uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select i.coach_id into inviter from invites i where i.code = invite_code and i.expires_at > now();
  if inviter is null then raise exception 'Invite is invalid or expired'; end if;
  if inviter = me then raise exception 'You cannot accept your own invite'; end if;
  insert into friendships (user_id, friend_id) values (me, inviter), (inviter, me)
  on conflict do nothing;
  return inviter;
end $$;

-- Ends a friendship (both directions) and every share between the two people, both ways.
create function public.remove_friend(friend uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  delete from friendships f
   where (f.user_id = me and f.friend_id = friend) or (f.user_id = friend and f.friend_id = me);
  delete from workout_shares s using workouts w
   where s.workout_id = w.id
     and ((w.owner_id = me and s.user_id = friend) or (w.owner_id = friend and s.user_id = me));
end $$;

-- Anyone signed in with a share link can read that workout (to import a copy).
create function public.get_shared_workout(token uuid)
returns setof public.workouts
language sql stable security definer set search_path = public as $$
  select * from workouts where share_token = token and auth.uid() is not null
$$;

-- ───────── 7. Row level security ─────────
alter table public.friendships enable row level security;

-- Profiles: me and my friends. Only display_name is user-editable.
create policy "read own and friends profiles" on public.profiles for select
  using (id = auth.uid() or public.is_friend(id));
create policy "update own profile" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

-- Friendships: read-only for the two people; written only by accept_invite / remove_friend.
create policy "read own friendships" on public.friendships for select
  using (user_id = auth.uid() or friend_id = auth.uid());

-- Workouts: owner has full access; people it is shared with can read (and copy) it.
create policy "owner manages workouts" on public.workouts for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "shared users read workouts" on public.workouts for select
  using (public.is_shared_with_me(id));

-- Shares: the owner shares own workouts with friends only; both sides can see the share.
create policy "read workout shares" on public.workout_shares for select
  using (user_id = auth.uid() or public.owns_workout(workout_id));
create policy "owner shares with friends" on public.workout_shares for insert
  with check (public.owns_workout(workout_id) and public.is_friend(user_id));
create policy "owner unshares" on public.workout_shares for delete
  using (public.owns_workout(workout_id));

-- Custom exercises: owner full (policy from 001); friends can read.
create policy "friends read custom exercises" on public.custom_exercises for select
  using (public.is_friend(owner_id));

-- Invites, workout_sessions and set_logs keep their 001 policies.

-- ───────── 8. Grants (same as 002_grants.sql's v2 block) ─────────
revoke all on public.friendships from anon, authenticated;
grant select on public.friendships to authenticated;

revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select, insert, update, delete on public.workouts, public.workout_shares to authenticated;

grant execute on function
  public.accept_invite(text),
  public.remove_friend(uuid),
  public.get_shared_workout(uuid),
  public.is_friend(uuid),
  public.owns_workout(uuid),
  public.is_shared_with_me(uuid)
to authenticated;

revoke execute on function
  public.accept_invite(text),
  public.remove_friend(uuid),
  public.get_shared_workout(uuid),
  public.is_friend(uuid),
  public.owns_workout(uuid),
  public.is_shared_with_me(uuid)
from anon, public;

commit;

-- Ask the Supabase API to pick up the new tables and functions right away.
notify pgrst, 'reload schema';
