-- Lock-screen timer alerts: connect Supabase to the push sender. Run once, after 006_push.sql and
-- 002_grants.sql, in Supabase: SQL Editor -> paste -> Run. Safe to run again (e.g. to change the secret).
--
-- Replace the two values below first:
--   PUSH_URL     your site + /api/push, e.g. https://spingi-workout.vercel.app/api/push
--   PUSH_SECRET  the same PUSH_SECRET you set in Vercel (Settings -> Environment Variables),
--                at least 32 characters. Never commit the filled-in copy.

create extension if not exists pg_net;
create extension if not exists pg_cron;

insert into private.push_config (id, url, secret)
values (1, 'PUSH_URL', 'PUSH_SECRET')
on conflict (id) do update set url = excluded.url, secret = excluded.secret;

-- Every 5 seconds: send the alarms that are due (does nothing when none are).
select cron.unschedule(jobid) from cron.job where jobname = 'push-alarms';
select cron.schedule('push-alarms', '5 seconds', 'select public.dispatch_push_alarms()');
