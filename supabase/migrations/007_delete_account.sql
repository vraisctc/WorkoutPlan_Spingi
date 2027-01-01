-- v7: people can delete their own account.
-- Run after 006_push.sql, in Supabase: SQL Editor -> paste -> Run. Then run 002_grants.sql again.
-- Safe to run more than once.
--
-- delete_my_account() removes the signed-in user from auth.users. Everything of theirs goes with
-- it through the existing "on delete cascade" links: profile, workouts (and their shares), follows,
-- invites, custom exercises, workout history, devices and alarms. Copies other people made of
-- their workouts stay (source_workout_id is set to null). The app removes the user's files from
-- storage (avatars, exercise-videos) before calling it; the policy below lets it list them.

begin;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception '007_delete_account.sql needs 001_init.sql first (public.profiles does not exist)';
  end if;
end $$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;

-- Storage deletes need to see the file first: let people list their own exercise videos
-- (avatars already have "read own avatar", 004).
drop policy if exists "read own videos" on storage.objects;
create policy "read own videos" on storage.objects for select to authenticated
  using (bucket_id = 'exercise-videos' and (storage.foldername(name))[1] = auth.uid()::text);

revoke execute on function public.delete_my_account() from anon, public;
grant execute on function public.delete_my_account() to authenticated;

commit;

notify pgrst, 'reload schema';
