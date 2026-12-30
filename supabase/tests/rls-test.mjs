import { PGlite } from '@electric-sql/pglite'
// Runs the migrations in an in-memory Postgres (PGlite) with stubbed Supabase auth/storage
// schemas: 001 -> 002 -> v1 seed data -> 003 -> 002 again. Then checks the data migration and
// the row-level security rules as friends, a stranger and a signed-out visitor.
// Usage: npm run test:rls
import { readFileSync } from 'node:fs'

const sql = (f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8')
const db = new PGlite()
let fails = 0
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fails++ }
const throws = async (fn) => { try { await fn(); return false } catch { return true } }
const as = async (uid, q) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`)
  return db.query(q)
}
const asAnon = async (q) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;`)
  return db.query(q)
}
const asAdmin = async (q) => { await db.exec('reset role'); return db.query(q) }
const rows = async (uid, q) => (await as(uid, q)).rows
// Deep equality that ignores object key order (jsonb reorders keys).
const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b))

// ───────── Stub Supabase, run v1 ─────────
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`)
await db.exec(sql('001_init.sql'))
// Like a new Supabase project: no automatic table grants; anon can reach the schema but no tables.
await db.exec(`grant usage on schema auth, storage, public to authenticated, anon; grant execute on all functions in schema auth to authenticated, anon; revoke all on all tables in schema public from authenticated, anon;`)
await db.exec(sql('002_grants.sql'))

// Users: Alice (v1 coach), Bob (her v1 client), Carol (stranger), Dave (joins later by invite).
const ALICE = '11111111-1111-1111-1111-111111111111', BOB = '22222222-2222-2222-2222-222222222222'
const CAROL = '33333333-3333-3333-3333-333333333333', DAVE = '44444444-4444-4444-4444-444444444444'
await db.exec(`insert into auth.users values ('${ALICE}','alice@x.io'),('${BOB}','bob@x.io'),('${CAROL}','carol@x.io'),('${DAVE}','dave@x.io')`)

// ───────── Seed v1 data through the v1 rules ─────────
const item = (id, ref) => ({ id, kind: 'exercise', exerciseRef: ref, label: '', sets: 3, reps: '8', rpe: null, targetWeight: null, restSec: 90, notes: '' })
const PUSH = [item('i1', 'bench'), item('i2', 'ohp')], PULL = [item('i3', 'row')], LEGS = [item('i4', 'squat'), item('i5', 'rdl')]
const pplDays = [
  { id: 'd1', name: 'Push', weekdays: [1], items: PUSH },
  { id: 'd2', name: 'Pull', weekdays: [3], items: PULL },
  { id: 'd3', name: 'Legs', weekdays: [5, 6], items: LEGS },
]
const j = (v) => JSON.stringify(v).replace(/'/g, "''")
await as(ALICE, `update profiles set role='coach', display_name='Alice' where id='${ALICE}'`)
const PPL = (await rows(ALICE, `insert into programs (title, description, days, share_token) values ('PPL', 'three days', '${j(pplDays)}', '55555555-5555-5555-5555-555555555555') returning id`))[0].id
const SOLO = (await rows(ALICE, `insert into programs (title, days) values ('Solo', '${j([{ id: 's1', name: 'Only', weekdays: [2], items: PULL }])}') returning id`))[0].id
const EMPTY = (await rows(ALICE, `insert into programs (title) values ('Empty') returning id`))[0].id
const oldCode = (await rows(ALICE, `insert into invites default values returning code`))[0].code
await as(BOB, `select accept_invite('${oldCode}')`)
await as(ALICE, `insert into program_assignments (program_id, client_id) values ('${PPL}','${BOB}')`)
await as(ALICE, `insert into custom_exercises (name) values ('Iso Row')`)
const S1 = '66666666-6666-6666-6666-666666666661', S2 = '66666666-6666-6666-6666-666666666662'
await as(BOB, `insert into workout_sessions (id, program_id, day_id, day_name, started_at) values ('${S1}','${PPL}','d1','Push',now()), ('${S2}','${PPL}','d2','Pull',now())`)
await as(BOB, `insert into set_logs (id, session_id, item_id, exercise_ref, set_no, reps, weight, done_at) values (gen_random_uuid(),'${S2}','i3','row',1,10,50,now())`)
check('v1 seed: client reads assigned program', (await rows(BOB, `select id from programs`)).length === 1)

// ───────── Migrate ─────────
await db.exec('reset role')
await db.exec(sql('003_workouts_friends.sql'))
check('002 re-runs after 003', !(await throws(() => db.exec(sql('002_grants.sql')))))
check('002 re-runs twice after 003', !(await throws(() => db.exec(sql('002_grants.sql')))))
check('003 refuses to run twice', await throws(() => db.exec(sql('003_workouts_friends.sql'))))
await db.exec('rollback').catch(() => {})

// ───────── Schema shape ─────────
const cols = async (t) => (await asAdmin(`select column_name from information_schema.columns where table_schema='public' and table_name='${t}' order by ordinal_position`)).rows.map((r) => r.column_name)
const fnExists = async (name) => (await asAdmin(`select count(*)::int n from pg_proc where proname='${name}' and pronamespace='public'::regnamespace`)).rows[0].n > 0
check('programs/program_assignments renamed', (await asAdmin(`select to_regclass('public.programs') a, to_regclass('public.program_assignments') b, to_regclass('public.workouts') c, to_regclass('public.workout_shares') d`)).rows.every((r) => r.a === null && r.b === null && r.c && r.d))
check('workouts columns', same(await cols('workouts'), ['id', 'owner_id', 'title', 'description', 'source_workout_id', 'share_token', 'updated_at', 'weekdays', 'items']))
check('workout_shares columns', same(await cols('workout_shares'), ['workout_id', 'user_id', 'shared_at']))
check('workout_sessions.program_id -> workout_id, day_id nullable', (await cols('workout_sessions')).includes('workout_id') && (await asAdmin(`select is_nullable from information_schema.columns where table_name='workout_sessions' and column_name='day_id'`)).rows[0].is_nullable === 'YES')
check('profiles lost role and coach_id', same(await cols('profiles'), ['id', 'display_name', 'created_at']))
check('friendships columns', same(await cols('friendships'), ['user_id', 'friend_id', 'created_at']))
const cons = (await asAdmin(`select conname from pg_constraint where conrelid in ('public.workouts'::regclass, 'public.workout_shares'::regclass, 'public.workout_sessions'::regclass)`)).rows.map((r) => r.conname)
check('constraints renamed', ['workouts_pkey', 'workouts_owner_id_fkey', 'workouts_source_workout_id_fkey', 'workouts_share_token_key', 'workout_shares_pkey', 'workout_shares_workout_id_fkey', 'workout_shares_user_id_fkey', 'workout_sessions_workout_id_fkey'].every((c) => cons.includes(c)) && !cons.some((c) => c.includes('program') || c.includes('client') || c.includes('assigned')))
check('indexes renamed', (await asAdmin(`select count(*)::int n from pg_indexes where schemaname='public' and indexname in ('workouts_owner_id_idx','workout_shares_user_id_idx')`)).rows[0].n === 2)
check('old functions dropped', !(await fnExists('my_coach_id')) && !(await fnExists('remove_client')) && !(await fnExists('get_shared_program')) && !(await fnExists('is_assigned')) && !(await fnExists('owns_program')))
check('new functions exist', (await fnExists('is_friend')) && (await fnExists('remove_friend')) && (await fnExists('get_shared_workout')) && (await fnExists('owns_workout')) && (await fnExists('is_shared_with_me')))

// ───────── Data migration ─────────
const ppl = (await asAdmin(`select id, title, description, weekdays, items, share_token from workouts where title like 'PPL%' order by title`)).rows
const byTitle = Object.fromEntries(ppl.map((r) => [r.title, r]))
check('3-day program became 3 workouts', ppl.length === 3 && same(Object.keys(byTitle).sort(), ['PPL · Legs', 'PPL · Pull', 'PPL · Push']))
check('first day keeps the program id', byTitle['PPL · Push']?.id === PPL)
check('weekdays split per day', same(byTitle['PPL · Push']?.weekdays, [1]) && same(byTitle['PPL · Pull']?.weekdays, [3]) && same(byTitle['PPL · Legs']?.weekdays, [5, 6]))
check('items split per day (v1 shape kept)', same(byTitle['PPL · Push']?.items, PUSH) && same(byTitle['PPL · Pull']?.items, PULL) && same(byTitle['PPL · Legs']?.items, LEGS))
check('description copied to every day', ppl.every((r) => r.description === 'three days'))
check('share token stays on first day only', byTitle['PPL · Push']?.share_token === '55555555-5555-5555-5555-555555555555' && byTitle['PPL · Pull']?.share_token === null)
const solo = (await asAdmin(`select title, weekdays, items from workouts where id='${SOLO}'`)).rows[0]
check('1-day program keeps its title', solo?.title === 'Solo' && same(solo.weekdays, [2]) && same(solo.items, PULL))
const empty = (await asAdmin(`select title, weekdays, items from workouts where id='${EMPTY}'`)).rows[0]
check('0-day program kept as empty workout', empty?.title === 'Empty' && same(empty.weekdays, []) && same(empty.items, []))
const PULL_ID = byTitle['PPL · Pull']?.id, LEGS_ID = byTitle['PPL · Legs']?.id
check('logged sessions follow their day', (await asAdmin(`select workout_id from workout_sessions where id='${S1}'`)).rows[0].workout_id === PPL && (await asAdmin(`select workout_id from workout_sessions where id='${S2}'`)).rows[0].workout_id === PULL_ID)
check('shared user reads all 3 split workouts', (await rows(BOB, `select id from workouts`)).length === 3)
check('shared user does not read unshared workouts', (await rows(BOB, `select id from workouts where id in ('${SOLO}','${EMPTY}')`)).length === 0)
check('coach/client link became mutual friendship', (await asAdmin(`select count(*)::int n from friendships where (user_id='${ALICE}' and friend_id='${BOB}') or (user_id='${BOB}' and friend_id='${ALICE}')`)).rows[0].n === 2)

// ───────── Friends ─────────
check('friend sees friend profile (both ways)', (await rows(BOB, `select display_name from profiles where id='${ALICE}'`))[0]?.display_name === 'Alice' && (await rows(ALICE, `select id from profiles where id='${BOB}'`)).length === 1)
check('friend lists own friendships', (await rows(BOB, `select friend_id from friendships where user_id='${BOB}'`)).length === 1)
check('friends read owner name via embed-able join', (await rows(BOB, `select o.display_name from workouts w join profiles o on o.id = w.owner_id`)).every((r) => r.display_name === 'Alice'))
check('cannot add a friendship directly', await throws(() => as(CAROL, `insert into friendships (user_id, friend_id) values ('${CAROL}','${ALICE}')`)))
check('cannot set role (column gone)', await throws(() => as(BOB, `update profiles set role='coach' where id='${BOB}'`)))
check('can rename self', (await rows(BOB, `update profiles set display_name='Bobby' where id='${BOB}' returning id`)).length === 1)
check('cannot rename a friend', (await rows(BOB, `update profiles set display_name='x' where id='${ALICE}' returning id`)).length === 0)

const code = (await rows(ALICE, `insert into invites default values returning code`))[0].code
check('cannot accept own invite', await throws(() => as(ALICE, `select accept_invite('${code}')`)))
await as(ALICE, `insert into invites (code, expires_at) values ('expired1', now() - interval '1 day')`)
check('cannot accept expired invite', await throws(() => as(DAVE, `select accept_invite('expired1')`)))
check('cannot accept unknown invite', await throws(() => as(DAVE, `select accept_invite('nope')`)))
check('accept_invite returns the inviter', (await rows(DAVE, `select accept_invite('${code}') as id`))[0].id === ALICE)
check('accept_invite is idempotent', !(await throws(() => as(DAVE, `select accept_invite('${code}')`))))
check('invite makes friends both ways', (await asAdmin(`select count(*)::int n from friendships where (user_id='${ALICE}' and friend_id='${DAVE}') or (user_id='${DAVE}' and friend_id='${ALICE}')`)).rows[0].n === 2)
check('pre-migration invite still works', !(await throws(() => as(CAROL, `select accept_invite('${oldCode}')`))) && (await rows(CAROL, `select id from profiles where id='${ALICE}'`)).length === 1)
await as(ALICE, `select remove_friend('${CAROL}')`) // Carol is a stranger again from here on

// ───────── Sharing ─────────
check('owner shares with a friend', (await rows(ALICE, `insert into workout_shares (workout_id, user_id) values ('${SOLO}','${DAVE}') returning workout_id`)).length === 1)
check('friend reads the shared workout', (await rows(DAVE, `select title from workouts`)).map((r) => r.title).join() === 'Solo')
check('cannot share with a stranger', await throws(() => as(ALICE, `insert into workout_shares (workout_id, user_id) values ('${SOLO}','${CAROL}')`)))
check('non-owner cannot reshare', await throws(() => as(BOB, `insert into workout_shares (workout_id, user_id) values ('${PPL}','${ALICE}')`)))
check('shared user cannot edit', (await rows(BOB, `update workouts set title='hack' where id='${PPL}' returning id`)).length === 0)
check('shared user cannot delete', (await rows(BOB, `delete from workouts where id='${PPL}' returning id`)).length === 0)
check('shared user cannot unshare', (await rows(BOB, `delete from workout_shares where workout_id='${PPL}' returning workout_id`)).length === 0)
check('shared user sees own shares only', (await rows(DAVE, `select workout_id from workout_shares`)).length === 1)
const COPY = (await rows(BOB, `insert into workouts (title, weekdays, items, source_workout_id) select title || ' copy', weekdays, items, id from workouts where id='${PULL_ID}' returning id`))[0]?.id
check('shared user can copy into own workout', !!COPY && (await rows(BOB, `update workouts set title='Mine' where id='${COPY}' returning id`)).length === 1)
check('cannot create a workout owned by someone else', await throws(() => as(BOB, `insert into workouts (owner_id, title) values ('${ALICE}','x')`)))
check('owner unshares', (await rows(ALICE, `delete from workout_shares where workout_id='${SOLO}' and user_id='${DAVE}' returning workout_id`)).length === 1 && (await rows(DAVE, `select id from workouts`)).length === 0)
check('friend reads custom exercises', (await rows(BOB, `select name from custom_exercises`)).length === 1)

// ───────── Stranger ─────────
check('stranger sees only own profile', (await rows(CAROL, `select id from profiles`)).map((r) => r.id).join() === CAROL)
check('stranger sees no workouts', (await rows(CAROL, `select id from workouts`)).length === 0)
check('stranger sees no shares or friendships', (await rows(CAROL, `select 1 from workout_shares`)).length === 0 && (await rows(CAROL, `select 1 from friendships`)).length === 0)
check('stranger sees no custom exercises', (await rows(CAROL, `select id from custom_exercises`)).length === 0)
check('stranger sees no logs', (await rows(CAROL, `select id from set_logs`)).length === 0 && (await rows(CAROL, `select id from workout_sessions`)).length === 0)
check('stranger sees no invites', (await rows(CAROL, `select code from invites`)).length === 0)
check('friend cannot read friend logs', (await rows(ALICE, `select id from set_logs`)).length === 0 && (await rows(ALICE, `select id from workout_sessions`)).length === 0)
check('cannot log as someone else', await throws(() => as(BOB, `insert into set_logs (id, user_id, session_id, item_id, exercise_ref, set_no, reps, done_at) values (gen_random_uuid(),'${CAROL}','${S1}','i','x',1,1,now())`)))
check('session upsert is idempotent', (await rows(BOB, `insert into workout_sessions (id, workout_id, day_id, started_at) values ('${S1}','${PPL}',null,now()) on conflict (id) do update set finished_at = now() returning id`)).length === 1)

// ───────── Share link ─────────
check('share token works for any signed-in user', (await rows(CAROL, `select title from get_shared_workout('55555555-5555-5555-5555-555555555555')`))[0]?.title === 'PPL · Push')
check('wrong share token returns nothing', (await rows(CAROL, `select title from get_shared_workout('77777777-7777-7777-7777-777777777777')`)).length === 0)

// ───────── remove_friend ─────────
await as(BOB, `insert into workout_shares (workout_id, user_id) values ('${COPY}','${ALICE}')`)
check('friend shares back', (await rows(ALICE, `select id from workouts where id='${COPY}'`)).length === 1)
await as(ALICE, `select remove_friend('${BOB}')`)
check('remove_friend ends friendship both ways', (await asAdmin(`select count(*)::int n from friendships where '${BOB}' in (user_id, friend_id)`)).rows[0].n === 0)
check('remove_friend removes access to their workouts', (await rows(BOB, `select id from workouts where owner_id='${ALICE}'`)).length === 0)
check('remove_friend removes shares both ways', (await asAdmin(`select count(*)::int n from workout_shares where user_id in ('${ALICE}','${BOB}')`)).rows[0].n === 0 && (await rows(ALICE, `select id from workouts where id='${COPY}'`)).length === 0)
check('remove_friend hides profile and custom exercises', (await rows(BOB, `select id from profiles where id='${ALICE}'`)).length === 0 && (await rows(BOB, `select id from custom_exercises`)).length === 0)
check('own copy survives remove_friend', (await rows(BOB, `select id from workouts where id='${COPY}'`)).length === 1)
check('other friendships untouched', (await asAdmin(`select count(*)::int n from friendships where '${DAVE}' in (user_id, friend_id)`)).rows[0].n === 2)

// ───────── Signed out ─────────
for (const t of ['profiles', 'workouts', 'workout_shares', 'friendships', 'invites', 'custom_exercises', 'workout_sessions', 'set_logs']) {
  check(`anon denied table ${t}`, await throws(() => asAnon(`select 1 from ${t}`)))
}
check('anon denied accept_invite', await throws(() => asAnon(`select accept_invite('${code}')`)))
check('anon denied remove_friend', await throws(() => asAnon(`select remove_friend('${ALICE}')`)))
check('anon denied get_shared_workout', await throws(() => asAnon(`select * from get_shared_workout('55555555-5555-5555-5555-555555555555')`)))
check('anon denied helpers', await throws(() => asAnon(`select is_friend('${ALICE}')`)))

check('storage policy: own folder only', (await asAdmin(`select count(*)::int n from pg_policies where tablename='objects'`)).rows[0].n === 2)
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0)
