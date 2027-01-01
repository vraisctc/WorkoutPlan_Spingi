-- Explicit table privileges for signed-in users. Newer Supabase projects no longer grant
-- them automatically on new tables. Row level security (001_init.sql, 003_workouts_friends.sql,
-- 004_follows.sql) still decides which rows each user can see or change. Signed-out visitors
-- (anon) get no table access. Safe to run more than once, on any schema version (after 001,
-- 003, 004, 006, 007 or 008): it grants on whichever version it finds. Run it again after each migration.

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

  -- v2 and v3 schemas: workouts (after 003).
  if to_regclass('public.workouts') is not null then
    revoke update on public.profiles from anon, authenticated;
    grant update (display_name) on public.profiles to authenticated;

    grant select, insert, update, delete on public.workouts, public.workout_shares to authenticated;

    grant execute on function
      public.accept_invite(text),
      public.get_shared_workout(uuid),
      public.owns_workout(uuid),
      public.is_shared_with_me(uuid)
    to authenticated;

    revoke execute on function
      public.accept_invite(text),
      public.get_shared_workout(uuid),
      public.owns_workout(uuid),
      public.is_shared_with_me(uuid)
    from anon, public;
  end if;

  -- v2 schema only: mutual friendships (after 003, before 004).
  if to_regclass('public.friendships') is not null then
    revoke all on public.friendships from anon, authenticated;
    grant select on public.friendships to authenticated;

    grant execute on function public.remove_friend(uuid), public.is_friend(uuid) to authenticated;
    revoke execute on function public.remove_friend(uuid), public.is_friend(uuid) from anon, public;
  end if;

  -- v3 schema: one-way follows and profile pictures (after 004).
  if to_regclass('public.follows') is not null then
    grant update (avatar_url) on public.profiles to authenticated;

    revoke all on public.follows from anon, authenticated;
    grant select on public.follows to authenticated;

    grant execute on function
      public.follow_back(uuid),
      public.unfollow(uuid),
      public.remove_follower(uuid),
      public.i_follow(uuid),
      public.follows_me(uuid)
    to authenticated;

    revoke execute on function
      public.follow_back(uuid),
      public.unfollow(uuid),
      public.remove_follower(uuid),
      public.i_follow(uuid),
      public.follows_me(uuid)
    from anon, public;
  end if;

  -- v6: lock-screen timer alerts (after 006).
  if to_regclass('public.push_alarms') is not null then
    grant select, insert, update, delete on public.push_subscriptions, public.push_alarms to authenticated;
    revoke all on public.push_subscriptions, public.push_alarms from anon;
    grant execute on function public.save_push_subscription(text, text, text) to authenticated;
    revoke execute on function public.save_push_subscription(text, text, text) from anon, public;
    revoke execute on function public.dispatch_push_alarms() from anon, authenticated, public;
    grant execute on function public.drop_push_subscriptions(text, text[]) to anon, authenticated;
  end if;

  -- v7: delete your own account (after 007).
  if to_regprocedure('public.delete_my_account()') is not null then
    revoke execute on function public.delete_my_account() from anon, public;
    grant execute on function public.delete_my_account() to authenticated;
  end if;

  -- v8: profile themes (after 008).
  if to_regprocedure('public.get_public_profile(uuid)') is not null then
    grant update (theme, theme_accent) on public.profiles to authenticated;
    revoke execute on function public.get_public_profile(uuid), public.get_recent_workouts(uuid, int) from anon, public;
    grant execute on function public.get_public_profile(uuid), public.get_recent_workouts(uuid, int) to authenticated;
  end if;
end $$;

-- Tell the API (PostgREST) about new columns and functions straight away.
notify pgrst, 'reload schema';
