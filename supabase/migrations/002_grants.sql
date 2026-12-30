-- Explicit table privileges for signed-in users. Newer Supabase projects no longer grant
-- them automatically on new tables. Row level security (001_init.sql, 003_workouts_friends.sql)
-- still decides which rows each user can see or change. Signed-out visitors (anon) get no
-- table access. Safe to run more than once, before or after 003_workouts_friends.sql: it
-- grants on whichever schema version it finds.

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;

grant select, insert, update, delete on
  public.invites,
  public.custom_exercises,
  public.workout_sessions,
  public.set_logs
to authenticated;

do $$
begin
  -- v1 schema: programs and coach/client links (before 003).
  if to_regclass('public.programs') is not null then
    grant update (display_name, role) on public.profiles to authenticated;

    grant select, insert, update, delete on public.programs, public.program_assignments to authenticated;

    grant execute on function
      public.accept_invite(text),
      public.remove_client(uuid),
      public.get_shared_program(uuid),
      public.my_coach_id(),
      public.is_assigned(uuid),
      public.owns_program(uuid)
    to authenticated;

    -- Functions are executable by everyone by default; keep them for signed-in users only.
    revoke execute on function
      public.accept_invite(text),
      public.remove_client(uuid),
      public.get_shared_program(uuid)
    from anon, public;
  end if;

  -- v2 schema: workouts and friendships (after 003).
  if to_regclass('public.workouts') is not null then
    revoke update on public.profiles from anon, authenticated;
    grant update (display_name) on public.profiles to authenticated;

    grant select, insert, update, delete on public.workouts, public.workout_shares to authenticated;

    revoke all on public.friendships from anon, authenticated;
    grant select on public.friendships to authenticated;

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
  end if;
end $$;
