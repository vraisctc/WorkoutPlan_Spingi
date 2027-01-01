-- v8: profile themes, and a read-only profile page of someone else (/u/:id).
-- Run after 007_delete_account.sql, in Supabase: SQL Editor -> paste -> Run. Then run 002_grants.sql again.
-- Safe to run more than once. Existing profiles get no theme (null: the app shows its default).
--
--   profiles.theme         'clean' | 'iron' | 'gymgirl'  (reserved: 'palestra90' | 'nightrun' | 'notebook' | 'arcade')
--   profiles.theme_accent  a short accent name chosen in the app, e.g. 'yellow' (lowercase letters, digits, '-')
--   get_public_profile(uid)          header, theme and follow counts of uid; workouts_done for followers only
--   get_recent_workouts(uid, n=10)   the last n (at most 20) finished workouts of uid; followers only
--
-- Who sees what (same rule as profiles and custom exercises, 004):
--   header, theme, follow counts     me, people I follow, my followers
--   workouts done, recent workouts   me, people I follow (I am their follower)

begin;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception '008_profile_theme.sql needs 001_init.sql first (public.profiles does not exist)';
  end if;
  if to_regprocedure('public.i_follow(uuid)') is null then
    raise exception '008_profile_theme.sql needs 004_follows.sql first (public.i_follow does not exist)';
  end if;
end $$;

-- ───────── 1. Theme columns ─────────
alter table public.profiles add column if not exists theme text;
alter table public.profiles add column if not exists theme_accent text;

alter table public.profiles drop constraint if exists profiles_theme_check;
alter table public.profiles add constraint profiles_theme_check check (
  theme is null or theme in ('clean', 'iron', 'gymgirl', 'palestra90', 'nightrun', 'notebook', 'arcade')
);

alter table public.profiles drop constraint if exists profiles_theme_accent_check;
alter table public.profiles add constraint profiles_theme_accent_check check (
  theme_accent is null or theme_accent ~ '^[a-z0-9-]{1,24}$'
);

-- Only the owner changes them: "update own profile" (003) limits rows, these grants limit columns.
revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar_url, theme, theme_accent) on public.profiles to authenticated;

-- ───────── 2. Someone's profile page ─────────
-- One row for me, people I follow and my followers; none for anyone else.
-- workouts_done (finished sessions) is null unless it is me or someone I follow.
create or replace function public.get_public_profile(uid uuid)
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  theme text,
  theme_accent text,
  following int,
  followers int,
  workouts_done int
)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.avatar_url, p.theme, p.theme_accent,
    (select count(*)::int from follows f where f.follower_id = p.id),
    (select count(*)::int from follows f where f.followee_id = p.id),
    case when p.id = auth.uid() or i_follow(p.id) then
      (select count(*)::int from workout_sessions s where s.user_id = p.id and s.finished_at is not null)
    end
  from profiles p
  where p.id = uid
    and (p.id = auth.uid() or i_follow(p.id) or follows_me(p.id))
$$;

-- The last n finished workouts of uid, newest first (n between 0 and 20; null means 10).
-- Empty unless it is me or someone I follow.
create or replace function public.get_recent_workouts(uid uuid, n int default 10)
returns table (title text, started_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.day_name, s.started_at
  from workout_sessions s
  where s.user_id = uid
    and s.finished_at is not null
    and (uid = auth.uid() or i_follow(uid))
  order by s.started_at desc, s.finished_at desc
  limit least(greatest(coalesce(n, 10), 0), 20)
$$;

-- ───────── 3. Grants (same as 002_grants.sql's v8 block) ─────────
revoke execute on function public.get_public_profile(uuid), public.get_recent_workouts(uuid, int) from anon, public;
grant execute on function public.get_public_profile(uuid), public.get_recent_workouts(uuid, int) to authenticated;

commit;

notify pgrst, 'reload schema';
