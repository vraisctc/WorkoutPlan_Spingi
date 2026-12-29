import { PGlite } from '@electric-sql/pglite'
// Runs the migration in an in-memory Postgres (PGlite) with stubbed Supabase auth/storage
// schemas, then checks the row-level security rules as coach, client and outsider.
// Usage: npm run test:rls
import { readFileSync } from 'node:fs'
const db = new PGlite()
const migration = readFileSync(new URL("../migrations/001_init.sql", import.meta.url), "utf8")
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`)
await db.exec(migration)
await db.exec(`grant usage on schema public, auth, storage to authenticated; grant all on all tables in schema public to authenticated; revoke update on public.profiles from authenticated; grant update (display_name, role) on public.profiles to authenticated; grant execute on all functions in schema public, auth to authenticated;`)
const COACH='11111111-1111-1111-1111-111111111111', CLIENT='22222222-2222-2222-2222-222222222222', OTHER='33333333-3333-3333-3333-333333333333'
await db.exec(`insert into auth.users values ('${COACH}','coach@x.io'),('${CLIENT}','client@x.io'),('${OTHER}','other@x.io')`)
let fails = 0
const as = async (uid, sql) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`)
  return db.query(sql)
}
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fails++ }
const throws = async (fn) => { try { await fn(); return false } catch { return true } }

check('signup trigger made 3 profiles', (await db.query('select count(*)::int n from profiles')).rows[0].n === 3)
await as(COACH, `update profiles set role='coach', display_name='Coach Sam' where id='${COACH}'`)
check('user cannot set own coach_id directly', await throws(() => as(CLIENT, `update profiles set coach_id='${COACH}' where id='${CLIENT}'`)))
const p = (await as(COACH, `insert into programs (title, days) values ('Push', '[{"id":"d1","name":"Push","weekdays":[1],"items":[]}]') returning id`)).rows[0].id
const code = (await as(COACH, `insert into invites default values returning code`)).rows[0].code
check('coach cannot assign before client joins', await throws(() => as(COACH, `insert into program_assignments values ('${p}','${CLIENT}')`)))
check('coach cannot accept own invite', await throws(() => as(COACH, `select accept_invite('${code}')`)))
await as(CLIENT, `select accept_invite('${code}')`)
check('client sees coach profile', (await as(CLIENT, `select display_name from profiles where id='${COACH}'`)).rows[0]?.display_name === 'Coach Sam')
check('coach lists client', (await as(COACH, `select id from profiles where coach_id='${COACH}'`)).rows.length === 1)
check('client cannot read unassigned program', (await as(CLIENT, `select id from programs`)).rows.length === 0)
await as(COACH, `insert into program_assignments (program_id, client_id) values ('${p}','${CLIENT}')`)
check('coach cannot assign to a stranger', await throws(() => as(COACH, `insert into program_assignments values ('${p}','${OTHER}')`)))
check('client reads assigned program', (await as(CLIENT, `select title from programs`)).rows[0]?.title === 'Push')
check('client reads owner name via join-able profile', (await as(CLIENT, `select p.title, o.display_name from programs p join profiles o on o.id=p.owner_id`)).rows[0]?.display_name === 'Coach Sam')
check('client cannot edit assigned program', (await as(CLIENT, `update programs set title='hack' where id='${p}' returning id`)).rows.length === 0)
check('client cannot self-assign', await throws(() => as(CLIENT, `insert into program_assignments values ('${p}','${OTHER}')`)))
check('outsider cannot read program', (await as(OTHER, `select id from programs`)).rows.length === 0)
check('outsider cannot see client profile', (await as(OTHER, `select id from profiles where id='${CLIENT}'`)).rows.length === 0)
check('client copy is allowed (owns it)', (await as(CLIENT, `insert into programs (title, source_program_id) values ('Push copy','${p}') returning id`)).rows.length === 1)
check('client cannot create program owned by coach', await throws(() => as(CLIENT, `insert into programs (owner_id, title) values ('${COACH}','x')`)))
await as(COACH, `insert into custom_exercises (name) values ('Iso Row')`)
check('client reads coach custom exercises', (await as(CLIENT, `select name from custom_exercises`)).rows.length === 1)
check('outsider cannot read coach custom exercises', (await as(OTHER, `select name from custom_exercises`)).rows.length === 0)
const sid = '44444444-4444-4444-4444-444444444444'
await as(CLIENT, `insert into workout_sessions (id, program_id, day_id, started_at) values ('${sid}','${p}','d1',now())`)
await as(CLIENT, `insert into set_logs (id, session_id, item_id, exercise_ref, set_no, reps, weight, done_at) values (gen_random_uuid(),'${sid}','i1','x',1,10,50,now())`)
check('upsert of same session id is idempotent', (await as(CLIENT, `insert into workout_sessions (id, program_id, day_id, started_at) values ('${sid}','${p}','d1',now()) on conflict (id) do update set finished_at = now() returning id`)).rows.length === 1)
check('coach cannot read client logs (v1)', (await as(COACH, `select id from set_logs`)).rows.length === 0)
check('outsider cannot read client logs', (await as(OTHER, `select id from set_logs`)).rows.length === 0)
check('client cannot log as someone else', await throws(() => as(CLIENT, `insert into set_logs (id, user_id, session_id, item_id, exercise_ref, set_no, reps, done_at) values (gen_random_uuid(),'${OTHER}','${sid}','i','x',1,1,now())`)))
await as(COACH, `update programs set share_token='55555555-5555-5555-5555-555555555555' where id='${p}'`)
check('outsider can read via share token', (await as(OTHER, `select title from get_shared_program('55555555-5555-5555-5555-555555555555')`)).rows[0]?.title === 'Push')
check('wrong share token returns nothing', (await as(OTHER, `select title from get_shared_program('66666666-6666-6666-6666-666666666666')`)).rows.length === 0)
check('outsider cannot read invites', (await as(OTHER, `select code from invites`)).rows.length === 0)
await as(COACH, `select remove_client('${CLIENT}')`)
check('remove_client unlinks and unassigns', (await as(CLIENT, `select id from programs where owner_id='${COACH}'`)).rows.length === 0 && (await as(CLIENT, `select coach_id from profiles where id='${CLIENT}'`)).rows[0].coach_id === null)
check('storage policy: own folder only', (await db.query(`select count(*)::int n from pg_policies where tablename='objects'`)).rows[0].n === 2)
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0)
