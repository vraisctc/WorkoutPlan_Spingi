-- v5: each workout stores its own timer setting (off / auto / wait).
-- Run after 004_follows.sql, in Supabase: SQL Editor -> paste -> Run. Then run 002_grants.sql again.
-- Safe to run more than once. Existing workouts get 'off'.
--
--   off   rests count down after each set; nothing moves on by itself
--   auto  the next set or exercise starts as soon as a rest ends
--   wait  the timer stops at the end of a rest and waits for a tap

begin;

do $$
begin
  if to_regclass('public.workouts') is null then
    raise exception '005_workout_timer.sql needs 003_workouts_friends.sql first (public.workouts does not exist)';
  end if;
end $$;

alter table public.workouts add column if not exists timer text not null default 'off';
alter table public.workouts drop constraint if exists workouts_timer_check;
alter table public.workouts add constraint workouts_timer_check check (timer in ('off', 'auto', 'wait'));

commit;

notify pgrst, 'reload schema';
