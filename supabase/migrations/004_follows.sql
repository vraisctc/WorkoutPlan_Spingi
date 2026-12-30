-- v3: mutual friendships become one-way follows, and profiles get a picture.
-- Run once, after 003_workouts_friends.sql, in Supabase: SQL Editor -> paste -> Run.
-- Then run 002_grants.sql again. Everything runs in one transaction: if any step fails, nothing changes.
--
--   friendships (one row per direction) -> follows (follower_id follows followee_id)
--   is_friend(other)                    -> i_follow(uid) / follows_me(uid)
--   remove_friend(friend)               -> unfollow(uid) / remove_follower(uid)
--   accept_invite(code)                 -> now makes the caller follow the inviter (one way)
--   new: follow_back(uid), profiles.avatar_url, storage bucket "avatars"
--
-- Who sees what:
--   profiles          me, people I follow, my followers
--   workouts          owner; people the owner shared it with (only followers can receive a share)
--   custom_exercises  owner; the owner's followers

begin;

do $$
begin
  if to_regclass('public.follows') is not null then
    raise exception '004_follows.sql has already been applied (public.follows exists)';
  end if;
  if to_regclass('public.friendships') is null then
    raise exception '004_follows.sql needs 003_workouts_friends.sql first (public.friendships does not exist)';
  end if;
end $$;

-- ───────── 1. Follows ─────────
create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);
create index follows_followee_id_idx on public.follows (followee_id);

-- friendships holds both directions of every friendship, so each friend pair follows each other.
insert into public.follows (follower_id, followee_id, created_at)
select user_id, friend_id, created_at from public.friendships
on conflict do nothing;

-- ───────── 2. Drop the friendship rules, then friendships ─────────
drop policy if exists "read own and friends profiles" on public.profiles;
drop policy if exists "owner shares with friends" on public.workout_shares;
drop policy if exists "friends read custom exercises" on public.custom_exercises;
drop policy if exists "read own friendships" on public.friendships;

drop function public.remove_friend(uuid);
drop function public.is_friend(uuid);
drop table public.friendships;

-- ───────── 3. Profile picture ─────────
-- Public URL of the picture in the "avatars" bucket (or null). Only the owner can change it.
alter table public.profiles
  add column avatar_url text,
  add constraint profiles_avatar_url_length check (char_length(avatar_url) <= 2048);

-- ───────── 4. Helpers (security definer: avoid RLS recursion) ─────────
-- The signed-in user follows uid.
create function public.i_follow(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from follows where follower_id = auth.uid() and followee_id = uid)
$$;

-- uid follows the signed-in user.
create function public.follows_me(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from follows where follower_id = uid and followee_id = auth.uid())
$$;

-- ───────── 5. RPCs ─────────
-- Accepting someone's invite link makes you follow them (one way). Safe to repeat.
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
  insert into follows (follower_id, followee_id) values (me, inviter)
  on conflict do nothing;
  return inviter;
end $$;

-- Follow someone who already follows you. Safe to repeat.
create function public.follow_back(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from follows where follower_id = uid and followee_id = me) then
    raise exception 'You can only follow back someone who follows you';
  end if;
  insert into follows (follower_id, followee_id) values (me, uid)
  on conflict do nothing;
end $$;

-- Stop following uid: also drops the shares of uid's workouts to you (only followers can hold them).
create function public.unfollow(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  delete from follows where follower_id = me and followee_id = uid;
  delete from workout_shares s using workouts w
   where s.workout_id = w.id and w.owner_id = uid and s.user_id = me;
end $$;

-- Remove uid from your followers: also drops the shares of your workouts to uid.
create function public.remove_follower(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  delete from follows where follower_id = uid and followee_id = me;
  delete from workout_shares s using workouts w
   where s.workout_id = w.id and w.owner_id = me and s.user_id = uid;
end $$;

-- ───────── 6. Row level security ─────────
alter table public.follows enable row level security;

-- Profiles: me, people I follow, my followers. "update own profile" (003) stays.
create policy "read own, followed and follower profiles" on public.profiles for select
  using (id = auth.uid() or public.i_follow(id) or public.follows_me(id));

-- Follows: read-only for the two people; written only by the RPCs above.
create policy "read own follows" on public.follows for select
  using (follower_id = auth.uid() or followee_id = auth.uid());

-- Shares: the owner shares own workouts with followers only. Select/delete policies (003) stay.
create policy "owner shares with followers" on public.workout_shares for insert
  with check (public.owns_workout(workout_id) and public.follows_me(user_id));

-- Custom exercises: owner full (001); the owner's followers can read.
create policy "followers read custom exercises" on public.custom_exercises for select
  using (public.i_follow(owner_id));

-- ───────── 7. Storage: profile pictures (public read, write to own folder "<user id>/...") ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Public files are served by URL without a policy; this one lets an upload with upsert see its own file.
create policy "read own avatar" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "update own avatar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────── 8. Grants (same as 002_grants.sql's v3 block) ─────────
revoke all on public.follows from anon, authenticated;
grant select on public.follows to authenticated;

revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

grant execute on function
  public.accept_invite(text),
  public.follow_back(uuid),
  public.unfollow(uuid),
  public.remove_follower(uuid),
  public.i_follow(uuid),
  public.follows_me(uuid)
to authenticated;

revoke execute on function
  public.accept_invite(text),
  public.follow_back(uuid),
  public.unfollow(uuid),
  public.remove_follower(uuid),
  public.i_follow(uuid),
  public.follows_me(uuid)
from anon, public;

commit;

-- Ask the Supabase API to pick up the new tables and functions right away.
notify pgrst, 'reload schema';
