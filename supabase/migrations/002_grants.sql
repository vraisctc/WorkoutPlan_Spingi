-- Explicit table privileges for signed-in users. Newer Supabase projects no longer grant
-- them automatically on new tables. Row level security (001_init.sql) still decides which
-- rows each user can see or change. Signed-out visitors (anon) get no table access.
-- Safe to run more than once.

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, role) on public.profiles to authenticated;

grant select, insert, update, delete on
  public.programs,
  public.program_assignments,
  public.invites,
  public.custom_exercises,
  public.workout_sessions,
  public.set_logs
to authenticated;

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
