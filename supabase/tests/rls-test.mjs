import { PGlite } from '@electric-sql/pglite'
// Runs the migrations in an in-memory Postgres (PGlite) with stubbed Supabase auth/storage
// schemas: 001 -> 002 -> v1 seed -> 003 -> 002 -> v2 checks + friendships seed -> 004 -> 002 -> 005 -> 002 -> 006 -> 002
// -> 007 -> 002 -> 008 -> 002.
// Checks each data migration and the row-level security rules as followers, people they
// follow, strangers and a signed-out visitor.
// Usage: npm run test:rls
import { readFileSync } from 'node:fs'

const sql = (f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8')
const db = new PGlite()
let fails = 0
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fails++ }
// DEBUG=1 prints why each expected failure failed.
const throws = async (fn) => { try { await fn(); return false } catch (e) { if (process.env.DEBUG) console.log('     -> ' + e.message); return true } }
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
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
`)
await db.exec(sql('001_init.sql'))
// Like a new Supabase project: no automatic table grants; anon can reach the schema but no tables.
await db.exec(`grant usage on schema auth, storage, public to authenticated, anon; grant execute on all functions in schema auth to authenticated, anon; revoke all on all tables in schema public from authenticated, anon;`)
await db.exec(sql('002_grants.sql'))

// Users: Alice (v1 coach), Bob (her v1 client), Carol (stranger, follows Alice in v3), Dave (joins
// later by invite), Erin (stranger throughout).
const ALICE = '11111111-1111-1111-1111-111111111111', BOB = '22222222-2222-2222-2222-222222222222'
const CAROL = '33333333-3333-3333-3333-333333333333', DAVE = '44444444-4444-4444-4444-444444444444'
const ERIN = '88888888-8888-8888-8888-888888888888'
await db.exec(`insert into auth.users values ('${ALICE}','alice@x.io'),('${BOB}','bob@x.io'),('${CAROL}','carol@x.io'),('${DAVE}','dave@x.io'),('${ERIN}','erin@x.io')`)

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

// ───────── Migrate to v2 (003) ─────────
await db.exec('reset role')
await db.exec(sql('003_workouts_friends.sql'))
check('002 re-runs after 003', !(await throws(() => db.exec(sql('002_grants.sql')))))
check('002 re-runs twice after 003', !(await throws(() => db.exec(sql('002_grants.sql')))))
check('003 refuses to run twice', await throws(() => db.exec(sql('003_workouts_friends.sql'))))
await db.exec('rollback').catch(() => {})

// ───────── v2 schema shape ─────────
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

// ───────── v2 data migration ─────────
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

// ───────── v2: Friends ─────────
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

// ───────── v2: Sharing ─────────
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

// ───────── v2: Stranger ─────────
check('stranger sees only own profile', (await rows(CAROL, `select id from profiles`)).map((r) => r.id).join() === CAROL)
check('stranger sees no workouts', (await rows(CAROL, `select id from workouts`)).length === 0)
check('stranger sees no shares or friendships', (await rows(CAROL, `select 1 from workout_shares`)).length === 0 && (await rows(CAROL, `select 1 from friendships`)).length === 0)
check('stranger sees no custom exercises', (await rows(CAROL, `select id from custom_exercises`)).length === 0)
check('stranger sees no logs', (await rows(CAROL, `select id from set_logs`)).length === 0 && (await rows(CAROL, `select id from workout_sessions`)).length === 0)
check('stranger sees no invites', (await rows(CAROL, `select code from invites`)).length === 0)
check('friend cannot read friend logs', (await rows(ALICE, `select id from set_logs`)).length === 0 && (await rows(ALICE, `select id from workout_sessions`)).length === 0)
check('cannot log as someone else', await throws(() => as(BOB, `insert into set_logs (id, user_id, session_id, item_id, exercise_ref, set_no, reps, done_at) values (gen_random_uuid(),'${CAROL}','${S1}','i','x',1,1,now())`)))
check('session upsert is idempotent', (await rows(BOB, `insert into workout_sessions (id, workout_id, day_id, started_at) values ('${S1}','${PPL}',null,now()) on conflict (id) do update set finished_at = now() returning id`)).length === 1)

// ───────── v2: Share link ─────────
check('share token works for any signed-in user', (await rows(CAROL, `select title from get_shared_workout('55555555-5555-5555-5555-555555555555')`))[0]?.title === 'PPL · Push')
check('wrong share token returns nothing', (await rows(CAROL, `select title from get_shared_workout('77777777-7777-7777-7777-777777777777')`)).length === 0)

// ───────── v2: remove_friend ─────────
await as(BOB, `insert into workout_shares (workout_id, user_id) values ('${COPY}','${ALICE}')`)
check('friend shares back', (await rows(ALICE, `select id from workouts where id='${COPY}'`)).length === 1)
await as(ALICE, `select remove_friend('${BOB}')`)
check('remove_friend ends friendship both ways', (await asAdmin(`select count(*)::int n from friendships where '${BOB}' in (user_id, friend_id)`)).rows[0].n === 0)
check('remove_friend removes access to their workouts', (await rows(BOB, `select id from workouts where owner_id='${ALICE}'`)).length === 0)
check('remove_friend removes shares both ways', (await asAdmin(`select count(*)::int n from workout_shares where user_id in ('${ALICE}','${BOB}')`)).rows[0].n === 0 && (await rows(ALICE, `select id from workouts where id='${COPY}'`)).length === 0)
check('remove_friend hides profile and custom exercises', (await rows(BOB, `select id from profiles where id='${ALICE}'`)).length === 0 && (await rows(BOB, `select id from custom_exercises`)).length === 0)
check('own copy survives remove_friend', (await rows(BOB, `select id from workouts where id='${COPY}'`)).length === 1)
check('other friendships untouched', (await asAdmin(`select count(*)::int n from friendships where '${DAVE}' in (user_id, friend_id)`)).rows[0].n === 2)

// ───────── v2: Signed out ─────────
for (const t of ['profiles', 'workouts', 'workout_shares', 'friendships', 'invites', 'custom_exercises', 'workout_sessions', 'set_logs']) {
  check(`anon denied table ${t}`, await throws(() => asAnon(`select 1 from ${t}`)))
}
check('anon denied accept_invite', await throws(() => asAnon(`select accept_invite('${code}')`)))
check('anon denied remove_friend', await throws(() => asAnon(`select remove_friend('${ALICE}')`)))
check('anon denied get_shared_workout', await throws(() => asAnon(`select * from get_shared_workout('55555555-5555-5555-5555-555555555555')`)))
check('anon denied helpers', await throws(() => asAnon(`select is_friend('${ALICE}')`)))


// ───────── Seed v2 friendships and shares (what 004 must convert) ─────────
// Before: Alice <-> Dave (invite). Bob accepts again: Alice <-> Bob. Carol and Erin: strangers.
await as(BOB, `select accept_invite('${code}')`)
await as(ALICE, `insert into workout_shares (workout_id, user_id) values ('${PPL}','${BOB}'), ('${SOLO}','${DAVE}')`)
await as(BOB, `insert into workout_shares (workout_id, user_id) values ('${COPY}','${ALICE}')`)
await as(BOB, `insert into custom_exercises (name) values ('Bob Curl')`)
check('v2 seed: friendships before 004', (await asAdmin(`select count(*)::int n from friendships`)).rows[0].n === 4)

// ───────── Migrate to v3 (004) ─────────
// Table, column and function privileges of anon / authenticated / PUBLIC, plus policies: to prove 002 changes nothing.
const privileges = async () => JSON.stringify((await asAdmin(`
  select 't' k, grantee, table_schema || '.' || table_name obj, privilege_type p from information_schema.role_table_grants where grantee in ('anon','authenticated','PUBLIC')
  union all select 'c', grantee, table_name || '.' || column_name, privilege_type from information_schema.column_privileges where grantee in ('anon','authenticated','PUBLIC') and table_schema = 'public'
  union all select 'f', grantee, routine_name, privilege_type from information_schema.routine_privileges where grantee in ('anon','authenticated','PUBLIC') and routine_schema = 'public'
  union all select 'p', '', schemaname || '.' || tablename || '.' || policyname, cmd from pg_policies
  order by 1, 2, 3, 4`)).rows)
await db.exec('reset role')
await db.exec(sql('004_follows.sql'))
const after004 = await privileges()
check('002 re-runs after 004', !(await throws(() => db.exec(sql('002_grants.sql')))))
check('002 after 004 changes no privileges or policies', (await privileges()) === after004)
check('002 re-runs twice after 004 (no-op)', !(await throws(() => db.exec(sql('002_grants.sql')))) && (await privileges()) === after004)
check('004 refuses to run twice', await throws(() => db.exec(sql('004_follows.sql'))))
await db.exec('rollback').catch(() => {})
check('003 still refuses after 004', await throws(() => db.exec(sql('003_workouts_friends.sql'))))
await db.exec('rollback').catch(() => {})

// ───────── v3 schema shape ─────────
check('friendships dropped', (await asAdmin(`select to_regclass('public.friendships') t`)).rows[0].t === null)
check('follows columns', same(await cols('follows'), ['follower_id', 'followee_id', 'created_at']))
check('profiles gained avatar_url', same(await cols('profiles'), ['id', 'display_name', 'created_at', 'avatar_url']))
check('follows_followee_id_idx exists', (await asAdmin(`select count(*)::int n from pg_indexes where schemaname='public' and indexname='follows_followee_id_idx'`)).rows[0].n === 1)
check('friend functions dropped', !(await fnExists('is_friend')) && !(await fnExists('remove_friend')))
check('follow functions exist', (await fnExists('i_follow')) && (await fnExists('follows_me')) && (await fnExists('follow_back')) && (await fnExists('unfollow')) && (await fnExists('remove_follower')) && (await fnExists('accept_invite')))
check('avatars bucket is public', (await asAdmin(`select public from storage.buckets where id='avatars'`)).rows[0]?.public === true)
check('cannot follow yourself (constraint)', await throws(() => asAdmin(`insert into follows values ('${ERIN}','${ERIN}')`)))

// ───────── v3 data migration ─────────
const pairs = async () => (await asAdmin(`select follower_id || '>' || followee_id p from follows order by 1`)).rows.map((r) => r.p)
check('friendships became follows both ways', same(await pairs(), [`${ALICE}>${BOB}`, `${ALICE}>${DAVE}`, `${BOB}>${ALICE}`, `${DAVE}>${ALICE}`].sort()))
check('shares survive 004', (await rows(BOB, `select id from workouts where id='${PPL}'`)).length === 1 && (await rows(DAVE, `select id from workouts where id='${SOLO}'`)).length === 1 && (await rows(ALICE, `select id from workouts where id='${COPY}'`)).length === 1)

// ───────── v3: follows table ─────────
check('user reads follows where they are either side', (await rows(BOB, `select 1 from follows`)).length === 2 && (await rows(ERIN, `select 1 from follows`)).length === 0)
check('stranger cannot insert a follow directly', await throws(() => as(ERIN, `insert into follows (follower_id, followee_id) values ('${ERIN}','${ALICE}')`)))
check('cannot delete a follow directly', await throws(() => as(BOB, `delete from follows where follower_id='${BOB}'`)))
check('cannot update a follow directly', await throws(() => as(BOB, `update follows set followee_id='${DAVE}' where follower_id='${BOB}'`)))

// ───────── v3: accept_invite ─────────
check('accept_invite returns the inviter', (await rows(CAROL, `select accept_invite('${code}') as id`))[0]?.id === ALICE)
check('accept_invite makes a one-way follow', (await asAdmin(`select count(*)::int n from follows where follower_id='${CAROL}' and followee_id='${ALICE}'`)).rows[0].n === 1 && (await asAdmin(`select count(*)::int n from follows where follower_id='${ALICE}' and followee_id='${CAROL}'`)).rows[0].n === 0)
check('accept_invite is idempotent', !(await throws(() => as(CAROL, `select accept_invite('${code}')`))) && (await asAdmin(`select count(*)::int n from follows where follower_id='${CAROL}'`)).rows[0].n === 1)
check('cannot accept own invite (v3)', await throws(() => as(ALICE, `select accept_invite('${code}')`)))
check('cannot accept expired invite (v3)', await throws(() => as(ERIN, `select accept_invite('expired1')`)))

// ───────── v3: follow_back ─────────
check('stranger cannot follow by id', await throws(() => as(ERIN, `select follow_back('${ALICE}')`)) && (await asAdmin(`select count(*)::int n from follows where follower_id='${ERIN}'`)).rows[0].n === 0)
check('cannot follow back someone who does not follow you', await throws(() => as(CAROL, `select follow_back('${BOB}')`)))

// ───────── v3: profiles ─────────
const ids = async (uid) => (await rows(uid, `select id from profiles order by id`)).map((r) => r.id)
check('follower sees self and followee only', same(await ids(CAROL), [ALICE, CAROL]))
check('followee sees follower', (await rows(ALICE, `select id from profiles where id='${CAROL}'`)).length === 1)
check('user sees self, following and followers', same(await ids(ALICE), [ALICE, BOB, CAROL, DAVE]))
check('no visibility through a shared followee', (await rows(BOB, `select id from profiles where id in ('${CAROL}','${DAVE}')`)).length === 0 && (await rows(CAROL, `select id from profiles where id in ('${BOB}','${DAVE}')`)).length === 0)
check('stranger sees only own profile (v3)', same(await ids(ERIN), [ERIN]))
check('can set own avatar_url', (await rows(ALICE, `update profiles set avatar_url='https://x.supabase.co/storage/v1/object/public/avatars/${ALICE}/avatar.webp' where id='${ALICE}' returning id`)).length === 1)
check('follower reads avatar_url', (await rows(CAROL, `select avatar_url from profiles where id='${ALICE}'`))[0]?.avatar_url?.endsWith('/avatar.webp'))
check('cannot set someone else\'s avatar_url', (await rows(BOB, `update profiles set avatar_url='x' where id='${ALICE}' returning id`)).length === 0)
check('cannot update other profile columns', await throws(() => as(ALICE, `update profiles set created_at=now() where id='${ALICE}'`)))

// ───────── v3: sharing ─────────
check('owner shares with a follower', (await rows(ALICE, `insert into workout_shares (workout_id, user_id) values ('${SOLO}','${CAROL}') returning workout_id`)).length === 1)
check('follower reads the shared workout and owner name', (await rows(CAROL, `select o.display_name from workouts w join profiles o on o.id = w.owner_id where w.id='${SOLO}'`))[0]?.display_name === 'Alice')
const CAROL_W = (await rows(CAROL, `insert into workouts (title) values ('Carol W') returning id`))[0].id
check('cannot share with someone you merely follow', await throws(() => as(CAROL, `insert into workout_shares (workout_id, user_id) values ('${CAROL_W}','${ALICE}')`)))
check('cannot share with a stranger (v3)', await throws(() => as(ALICE, `insert into workout_shares (workout_id, user_id) values ('${SOLO}','${ERIN}')`)) && await throws(() => as(CAROL, `insert into workout_shares (workout_id, user_id) values ('${CAROL_W}','${ERIN}')`)))
check('non-owner cannot share (v3)', await throws(() => as(BOB, `insert into workout_shares (workout_id, user_id) values ('${PPL}','${ALICE}')`)))
check('follow_back works when followed', !(await throws(() => as(ALICE, `select follow_back('${CAROL}')`))) && (await asAdmin(`select count(*)::int n from follows where follower_id='${ALICE}' and followee_id='${CAROL}'`)).rows[0].n === 1)
check('follow_back is idempotent', !(await throws(() => as(ALICE, `select follow_back('${CAROL}')`))))
check('share allowed once followed back', (await rows(CAROL, `insert into workout_shares (workout_id, user_id) values ('${CAROL_W}','${ALICE}') returning workout_id`)).length === 1 && (await rows(ALICE, `select id from workouts where id='${CAROL_W}'`)).length === 1)

// ───────── v3: custom exercises ─────────
const exNames = async (uid) => (await rows(uid, `select name from custom_exercises order by name`)).map((r) => r.name)
check('followers read custom exercises', same(await exNames(BOB), ['Bob Curl', 'Iso Row']) && same(await exNames(CAROL), ['Iso Row']) && same(await exNames(DAVE), ['Iso Row']))
check('followee reads exercises of people they follow only', same(await exNames(ALICE), ['Bob Curl', 'Iso Row']))
check('stranger reads no custom exercises (v3)', (await exNames(ERIN)).length === 0)
check('follower cannot edit custom exercises', (await rows(BOB, `update custom_exercises set name='x' where name='Iso Row' returning id`)).length === 0)

// ───────── v3: unfollow ─────────
await as(CAROL, `select unfollow('${ALICE}')`)
check('unfollow removes only that follow', (await asAdmin(`select count(*)::int n from follows where follower_id='${CAROL}' and followee_id='${ALICE}'`)).rows[0].n === 0 && (await asAdmin(`select count(*)::int n from follows where follower_id='${ALICE}' and followee_id='${CAROL}'`)).rows[0].n === 1)
check('unfollow removes their shares to me', (await rows(CAROL, `select id from workouts where id='${SOLO}'`)).length === 0 && (await asAdmin(`select count(*)::int n from workout_shares where user_id='${CAROL}'`)).rows[0].n === 0)
check('unfollow keeps my shares to them', (await rows(ALICE, `select id from workouts where id='${CAROL_W}'`)).length === 1)
check('unfollow hides their custom exercises', (await exNames(CAROL)).length === 0)
check('still see a follower\'s profile after unfollowing them', (await rows(CAROL, `select id from profiles where id='${ALICE}'`)).length === 1)
check('unfollow when not following is a no-op', !(await throws(() => as(ERIN, `select unfollow('${ALICE}')`))))

// ───────── v3: remove_follower ─────────
await as(ALICE, `select remove_follower('${BOB}')`)
check('remove_follower removes only that follow', (await asAdmin(`select count(*)::int n from follows where follower_id='${BOB}' and followee_id='${ALICE}'`)).rows[0].n === 0 && (await asAdmin(`select count(*)::int n from follows where follower_id='${ALICE}' and followee_id='${BOB}'`)).rows[0].n === 1)
check('remove_follower removes my shares to them', (await rows(BOB, `select id from workouts where owner_id='${ALICE}'`)).length === 0)
check('remove_follower keeps their shares to me', (await rows(ALICE, `select id from workouts where id='${COPY}'`)).length === 1)
check('removed follower loses my custom exercises', same(await exNames(BOB), ['Bob Curl']))
check('other followers untouched', (await rows(DAVE, `select id from workouts where id='${SOLO}'`)).length === 1)
check('cannot share with a removed follower', await throws(() => as(ALICE, `insert into workout_shares (workout_id, user_id) values ('${SOLO}','${BOB}')`)))

// ───────── v3: avatar storage ─────────
const upload = (uid, bucket, name) => rows(uid, `insert into storage.objects (bucket_id, name) values ('${bucket}', '${name}') returning name`)
check('upload own avatar', (await upload(ALICE, 'avatars', `${ALICE}/avatar.webp`)).length === 1)
check('cannot upload into someone else\'s folder', await throws(() => upload(BOB, 'avatars', `${ALICE}/evil.webp`)))
check('cannot upload outside a user folder', await throws(() => upload(BOB, 'avatars', `avatar.webp`)))
check('avatar policy does not open other buckets', await throws(() => upload(BOB, 'other-bucket', `${BOB}/x.webp`)))
check('exercise videos still upload to own folder', !(await throws(() => as(BOB, `insert into storage.objects (bucket_id, name) values ('exercise-videos', '${BOB}/v.mp4')`))))
check('cannot overwrite someone else\'s avatar', (await rows(BOB, `update storage.objects set name='${BOB}/stolen.webp' where bucket_id='avatars' returning name`)).length === 0)
check('cannot move own avatar into another folder', await throws(() => as(ALICE, `update storage.objects set name='${BOB}/a.webp' where name='${ALICE}/avatar.webp'`)))
check('can overwrite own avatar (upsert)', (await rows(ALICE, `update storage.objects set name='${ALICE}/avatar.webp' where name='${ALICE}/avatar.webp' returning name`)).length === 1)
check('cannot delete someone else\'s avatar', (await rows(BOB, `delete from storage.objects where bucket_id='avatars' returning name`)).length === 0)
check('can delete own avatar', (await rows(ALICE, `delete from storage.objects where name='${ALICE}/avatar.webp' returning name`)).length === 1)
check('anon cannot upload an avatar', await throws(() => asAnon(`insert into storage.objects (bucket_id, name) values ('avatars', '${ALICE}/a.webp')`)))

// ───────── v3: signed out ─────────
for (const t of ['profiles', 'workouts', 'workout_shares', 'follows', 'invites', 'custom_exercises', 'workout_sessions', 'set_logs']) {
  check(`anon denied table ${t} (v3)`, await throws(() => asAnon(`select 1 from ${t}`)))
}
for (const f of [`accept_invite('${code}')`, `follow_back('${ALICE}')`, `unfollow('${ALICE}')`, `remove_follower('${ALICE}')`, `i_follow('${ALICE}')`, `follows_me('${ALICE}')`, `owns_workout('${PPL}')`, `is_shared_with_me('${PPL}')`, `* from get_shared_workout('55555555-5555-5555-5555-555555555555')`]) {
  check(`anon denied ${f.replace(/\(.*/, '').replace('* from ', '')} (v3)`, await throws(() => asAnon(`select ${f}`)))
}

// ───────── v5: per-workout timer (005) ─────────
const before005 = (await asAdmin(`select id, title, items from workouts order by id`)).rows
await db.exec('reset role')
await db.exec(sql('005_workout_timer.sql'))
const after005 = await privileges()
check('005 re-runs (idempotent)', !(await throws(() => db.exec(sql('005_workout_timer.sql')))))
check('002 re-runs after 005', !(await throws(() => db.exec(sql('002_grants.sql')))) && (await privileges()) === after005)
check('workouts gained timer', (await cols('workouts')).includes('timer'))
check('existing workouts default to timer off', (await asAdmin(`select distinct timer from workouts`)).rows.every((r) => r.timer === 'off'))
check('005 keeps workout data', same((await asAdmin(`select id, title, items from workouts order by id`)).rows, before005))
check('owner can set timer', (await rows(ALICE, `update workouts set timer='auto' where id='${PPL}' returning timer`))[0]?.timer === 'auto')
check('timer rejects unknown values', await throws(() => as(ALICE, `update workouts set timer='fast' where id='${PPL}'`)))
// Bob still shares his copy with Alice (remove_follower kept it).
check('owner sets timer on a shared workout', (await rows(BOB, `update workouts set timer='wait' where id='${COPY}' returning timer`))[0]?.timer === 'wait')
check('shared user reads timer', (await rows(ALICE, `select timer from workouts where id='${COPY}'`))[0]?.timer === 'wait')
check('shared user cannot change timer', (await rows(ALICE, `update workouts set timer='off' where id='${COPY}' returning id`)).length === 0)
check('owner can insert with timer', (await rows(ALICE, `insert into workouts (title, timer) values ('Timed', 'wait') returning timer`))[0]?.timer === 'wait')
const shareTok = (await asAdmin(`select share_token from workouts where id='${PPL}'`)).rows[0]?.share_token
check('share link returns timer', !!shareTok && (await rows(CAROL, `select timer from get_shared_workout('${shareTok}')`))[0]?.timer === 'auto')
check('anon denied workouts (v5)', await throws(() => asAnon(`select timer from workouts`)))

// ───────── v6: lock-screen timer alerts (006) ─────────
// pg_net stub: records what dispatch_push_alarms would post.
await db.exec(`reset role; create schema net; create table net.calls (url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.calls values (url, body, headers); select 1::bigint $$;`)
await db.exec(sql('006_push.sql'))
const after006 = await privileges()
check('006 re-runs (idempotent)', !(await throws(() => db.exec(sql('006_push.sql')))) && (await privileges()) === after006)
check('002 re-runs after 006 (no change)', !(await throws(() => db.exec(sql('002_grants.sql')))) && (await privileges()) === after006)
const EP = 'https://web.push.apple.com/abc'
await as(ALICE, `select save_push_subscription('${EP}', 'key', 'auth')`)
check('device saved for its user', (await rows(ALICE, `select user_id from push_subscriptions`))[0]?.user_id === ALICE)
check('others cannot see my devices', (await rows(BOB, `select 1 from push_subscriptions`)).length === 0)
check('cannot add a device for someone else', await throws(() => as(BOB, `insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://x/1', '${ALICE}', 'k', 'a')`)))
check('device rejects non-https endpoints', await throws(() => as(ALICE, `select save_push_subscription('http://evil/1', 'k', 'a')`)))
await as(BOB, `select save_push_subscription('${EP}', 'key2', 'auth2')`)
check('a device moves to whoever signs in on it', (await asAdmin(`select user_id from push_subscriptions where endpoint='${EP}'`)).rows[0]?.user_id === BOB)
await as(ALICE, `select save_push_subscription('${EP}', 'key', 'auth')`)
check('owner sets an alarm (upsert)', (await rows(ALICE, `insert into push_alarms (fire_at, title, body) values (now() + interval '1 hour', 'Rest over', 'Next: Squat') on conflict (user_id) do update set fire_at = excluded.fire_at returning user_id`))[0]?.user_id === ALICE)
check('one alarm per user (upsert replaces)', (await rows(ALICE, `insert into push_alarms (fire_at, title) values (now() - interval '1 second', 'Rest over') on conflict (user_id) do update set fire_at = excluded.fire_at, title = excluded.title returning 1`)).length === 1 && (await rows(ALICE, `select 1 from push_alarms`)).length === 1)
check('others cannot see or clear my alarm', (await rows(BOB, `select 1 from push_alarms`)).length === 0 && (await rows(BOB, `delete from push_alarms returning 1`)).length === 0)
check('cannot set an alarm for someone else', await throws(() => as(BOB, `insert into push_alarms (user_id, fire_at, title) values ('${ALICE}', now(), 'x')`)))
check('signed-in users cannot dispatch', await throws(() => as(ALICE, `select dispatch_push_alarms()`)))
check('signed-in users cannot read the sender config', await throws(() => as(ALICE, `select * from private.push_config`)))
check('dispatch without config sends nothing', (await asAdmin(`select dispatch_push_alarms() n`)).rows[0].n === 0 && (await asAdmin(`select count(*)::int n from push_alarms`)).rows[0].n === 1)
const SECRET = 'x'.repeat(40)
await asAdmin(`insert into private.push_config (url, secret) values ('https://spingi.example/api/push', '${SECRET}')`)
await as(CAROL, `insert into push_alarms (fire_at, title) values (now() + interval '1 hour', 'Later')`)
check('dispatch sends due alarms only', (await asAdmin(`select dispatch_push_alarms() n`)).rows[0].n === 1)
const call = (await asAdmin(`select url, body, headers from net.calls`)).rows
check('dispatch posts to the sender with the secret', call.length === 1 && call[0].url === 'https://spingi.example/api/push' && call[0].headers['x-push-secret'] === SECRET)
check('dispatch payload has the device and text', same(call[0]?.body.messages, [{ endpoint: EP, p256dh: 'key', auth: 'auth', title: 'Rest over', body: 'Next: Squat' }]))
check('sent alarm is removed, future one kept', (await asAdmin(`select user_id from push_alarms`)).rows.map((r) => r.user_id).join() === CAROL)
check('nothing due, nothing posted', (await asAdmin(`select dispatch_push_alarms() n`)).rows[0].n === 0 && (await asAdmin(`select count(*)::int n from net.calls`)).rows[0].n === 1)
check('drop devices needs the secret', await throws(() => asAnon(`select drop_push_subscriptions('wrong', array['${EP}'])`)))
check('sender drops dead devices with the secret', (await asAnon(`select drop_push_subscriptions('${SECRET}', array['${EP}']) n`)).rows[0].n === 1)
for (const t of ['push_subscriptions', 'push_alarms']) check(`anon denied table ${t}`, await throws(() => asAnon(`select 1 from ${t}`)))
check('anon cannot save a device', await throws(() => asAnon(`select save_push_subscription('https://x/2', 'k', 'a')`)))
check('anon cannot dispatch', await throws(() => asAnon(`select dispatch_push_alarms()`)))

// ───────── v7: delete your own account (007) ─────────
await db.exec('reset role')
await db.exec(sql('007_delete_account.sql'))
const after007 = await privileges()
check('007 re-runs (idempotent)', !(await throws(() => db.exec(sql('007_delete_account.sql')))) && (await privileges()) === after007)
check('002 re-runs after 007 (no change)', !(await throws(() => db.exec(sql('002_grants.sql')))) && (await privileges()) === after007)
check('anon cannot delete an account', await throws(() => asAnon(`select delete_my_account()`)))
// Every row that points at a profile, counted per user.
const refs = (await asAdmin(`select kcu.table_name t, kcu.column_name c from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu on kcu.constraint_schema = tc.constraint_schema and kcu.constraint_name = tc.constraint_name
  join information_schema.constraint_column_usage ccu on ccu.constraint_schema = tc.constraint_schema and ccu.constraint_name = tc.constraint_name
  where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public' and ccu.table_name = 'profiles'`)).rows
const owned = async (who) => {
  let n = (await asAdmin(`select count(*)::int n from profiles where id='${who}'`)).rows[0].n
  for (const r of refs) n += (await asAdmin(`select count(*)::int n from public.${r.t} where ${r.c}='${who}'`)).rows[0].n
  return n
}
await as(ALICE, `select save_push_subscription('https://push.example/alice', 'k', 'a')`)
await as(ALICE, `insert into push_alarms (fire_at, title) values (now() + interval '1 hour', 'x') on conflict (user_id) do update set fire_at = excluded.fire_at`)
const bobBefore = await owned(BOB)
check('alice has data before deleting', refs.length >= 8 && (await owned(ALICE)) > 5)
check('copy points at alice workout', (await asAdmin(`select w.owner_id from workouts c join workouts w on w.id = c.source_workout_id where c.id='${COPY}'`)).rows[0]?.owner_id === ALICE)
check('user deletes own account', !(await throws(() => as(ALICE, `select delete_my_account()`))))
check('auth user is gone', (await asAdmin(`select count(*)::int n from auth.users where id='${ALICE}'`)).rows[0].n === 0)
check('all their rows are gone (profile, workouts, follows, shares, logs, devices, alarms…)', (await owned(ALICE)) === 0)
check('a copy someone made survives, unlinked', (await asAdmin(`select source_workout_id from workouts where id='${COPY}'`)).rows[0]?.source_workout_id === null)
check('other users are untouched', (await asAdmin(`select count(*)::int n from auth.users`)).rows[0].n === 4 && (await owned(BOB)) <= bobBefore && (await owned(BOB)) > 0)
check('it takes no target: only the caller can be deleted', (await asAdmin(`select pronargs from pg_proc where proname = 'delete_my_account'`)).rows.map((r) => r.pronargs).join() === '0')

// ───────── v8: profile themes and someone's profile page (008) ─────────
// Alice is gone, and every follow involved her, so nobody follows anybody now. Seed: Carol follows
// Dave (invite, one way); Erin is a stranger; Bob stays out of it.
check('v8 seed: no follows left after alice', (await asAdmin(`select count(*)::int n from follows`)).rows[0].n === 0)
const daveCode = (await rows(DAVE, `insert into invites default values returning code`))[0].code
await as(CAROL, `select accept_invite('${daveCode}')`)
await as(DAVE, `update profiles set display_name='Dave' where id='${DAVE}'`)
await as(DAVE, `insert into workout_sessions (id, day_id, day_name, started_at, finished_at) values
  (gen_random_uuid(), 'd1', 'Dave Push', now() - interval '2 day', now() - interval '2 day' + interval '1 hour'),
  (gen_random_uuid(), 'd2', 'Dave Open', now() - interval '1 day', null)`)
await as(CAROL, `insert into workout_sessions (id, day_id, day_name, started_at, finished_at) values (gen_random_uuid(), 'c1', 'Carol Legs', now(), now())`)
await db.exec('reset role')
await db.exec(sql('008_profile_theme.sql'))
const after008 = await privileges()
check('008 re-runs (idempotent)', !(await throws(() => db.exec(sql('008_profile_theme.sql')))) && (await privileges()) === after008)
check('002 re-runs after 008 (no change)', !(await throws(() => db.exec(sql('002_grants.sql')))) && (await privileges()) === after008)
check('profiles gained theme and theme_accent', same(await cols('profiles'), ['id', 'display_name', 'created_at', 'avatar_url', 'theme', 'theme_accent']))
check('existing profiles have no theme', (await asAdmin(`select count(*)::int n from profiles where theme is not null or theme_accent is not null`)).rows[0].n === 0)
check('new profiles have no theme', (await asAdmin(`select column_default d from information_schema.columns where table_name='profiles' and column_name in ('theme','theme_accent')`)).rows.every((r) => r.d === null))

// Setting a theme
check('owner sets theme and accent', same(await rows(DAVE, `update profiles set theme='iron', theme_accent='yellow' where id='${DAVE}' returning theme, theme_accent`), [{ theme: 'iron', theme_accent: 'yellow' }]))
check('every v1 and reserved theme id is accepted', !(await throws(async () => { for (const t of ['clean', 'gymgirl', 'palestra90', 'nightrun', 'notebook', 'arcade']) await as(ERIN, `update profiles set theme='${t}' where id='${ERIN}'`) })))
check('theme can be cleared', (await rows(ERIN, `update profiles set theme=null, theme_accent=null where id='${ERIN}' returning theme`))[0]?.theme === null)
check('unknown theme rejected', await throws(() => as(DAVE, `update profiles set theme='neon' where id='${DAVE}'`)))
check('theme is case-sensitive', await throws(() => as(DAVE, `update profiles set theme='Iron' where id='${DAVE}'`)))
for (const a of ['Yellow', 'red blue', '', 'x'.repeat(25), 'red;--', '#ff0']) {
  check(`malformed accent rejected: '${a}'`, await throws(() => as(DAVE, `update profiles set theme_accent='${a}' where id='${DAVE}'`)))
}
check('accent of 24 chars accepted', (await rows(CAROL, `update profiles set theme='gymgirl', theme_accent='${'a1-'.repeat(8)}' where id='${CAROL}' returning theme`))[0]?.theme === 'gymgirl')
check('nobody can set someone else\'s theme', (await rows(CAROL, `update profiles set theme='clean' where id='${DAVE}' returning id`)).length === 0 && (await rows(ERIN, `update profiles set theme_accent='red' where id='${DAVE}' returning id`)).length === 0 && (await asAdmin(`select theme from profiles where id='${DAVE}'`)).rows[0].theme === 'iron')
check('other profile columns still locked', await throws(() => as(DAVE, `update profiles set created_at=now() where id='${DAVE}'`)))

// Reading a theme: profiles table and get_public_profile
const pub = async (uid, who) => rows(uid, `select * from get_public_profile('${who}')`)
check('follower reads theme through profiles', same(await rows(CAROL, `select theme, theme_accent from profiles where id='${DAVE}'`), [{ theme: 'iron', theme_accent: 'yellow' }]))
check('follower gets the full public profile', same(await pub(CAROL, DAVE), [{ id: DAVE, display_name: 'Dave', avatar_url: null, theme: 'iron', theme_accent: 'yellow', following: 0, followers: 1, workouts_done: 1 }]))
check('followee reads follower theme through profiles', (await rows(DAVE, `select theme from profiles where id='${CAROL}'`))[0]?.theme === 'gymgirl')
const carolForDave = await pub(DAVE, CAROL)
check('followee gets a public profile row without workouts_done', carolForDave.length === 1 && carolForDave[0].theme === 'gymgirl' && carolForDave[0].following === 1 && carolForDave[0].followers === 0 && carolForDave[0].workouts_done === null)
check('own public profile has workouts_done', same(await pub(CAROL, CAROL), [{ id: CAROL, display_name: (await asAdmin(`select display_name from profiles where id='${CAROL}'`)).rows[0].display_name, avatar_url: null, theme: 'gymgirl', theme_accent: 'a1-'.repeat(8), following: 1, followers: 0, workouts_done: 1 }]))
check('stranger reads no theme and no public profile', (await rows(ERIN, `select theme from profiles where id in ('${DAVE}','${CAROL}')`)).length === 0 && (await pub(ERIN, DAVE)).length === 0 && (await pub(ERIN, CAROL)).length === 0)
check('unrelated user gets no public profile', (await pub(BOB, DAVE)).length === 0)
check('unknown id gets no public profile', (await pub(CAROL, '99999999-9999-9999-9999-999999999999')).length === 0)

// Recent workouts
const recent = async (uid, who, n) => rows(uid, `select * from get_recent_workouts('${who}'${n === undefined ? '' : `, ${n}`})`)
const daveRecent = await recent(CAROL, DAVE)
check('follower sees finished workouts only (title + date)', daveRecent.length === 1 && daveRecent[0].title === 'Dave Push' && daveRecent[0].started_at instanceof Date && same(Object.keys(daveRecent[0]).sort(), ['started_at', 'title']))
check('followee gets no recent workouts of a follower', (await recent(DAVE, CAROL)).length === 0)
check('stranger gets no recent workouts', (await recent(ERIN, DAVE)).length === 0 && (await recent(BOB, DAVE)).length === 0)
check('own recent workouts', (await recent(CAROL, CAROL)).map((r) => r.title).join() === 'Carol Legs')
await as(DAVE, `insert into workout_sessions (id, day_id, day_name, started_at, finished_at)
  select gen_random_uuid(), 'x', 'Old ' || g, now() - (g + 10) * interval '1 day', now() - (g + 10) * interval '1 day' from generate_series(1, 25) g`)
const many = await recent(CAROL, DAVE, 100)
check('n is capped at 20', many.length === 20)
check('newest first', many[0].title === 'Dave Push' && many[1].title === 'Old 1' && many.every((r, i) => i === 0 || r.started_at <= many[i - 1].started_at))
check('default n is 10', (await recent(CAROL, DAVE)).length === 10)
check('n = 3 gives 3, negative n gives none', (await recent(CAROL, DAVE, 3)).length === 3 && (await recent(CAROL, DAVE, -5)).length === 0)
check('workouts_done counts finished sessions only', (await pub(CAROL, DAVE))[0]?.workouts_done === 26)

// Follow counts follow the follows
await as(DAVE, `select follow_back('${CAROL}')`)
check('follow back: counts both ways', same((await pub(CAROL, DAVE)).map((r) => [r.following, r.followers]), [[1, 1]]) && same((await pub(DAVE, CAROL)).map((r) => [r.following, r.followers]), [[1, 1]]))
check('following back unlocks workouts_done and recent workouts', (await pub(DAVE, CAROL))[0]?.workouts_done === 1 && (await recent(DAVE, CAROL)).length === 1)
await as(CAROL, `select unfollow('${DAVE}')`)
check('after unfollow: header only, no workouts', (await pub(CAROL, DAVE))[0]?.workouts_done === null && (await recent(CAROL, DAVE)).length === 0 && (await pub(CAROL, DAVE))[0]?.followers === 0)

// Signed out
check('anon denied profiles (v8)', await throws(() => asAnon(`select theme from profiles`)))
check('anon denied get_public_profile', await throws(() => asAnon(`select * from get_public_profile('${DAVE}')`)))
check('anon denied get_recent_workouts', await throws(() => asAnon(`select * from get_recent_workouts('${DAVE}')`)))
check('anon cannot set a theme', await throws(() => asAnon(`update profiles set theme='iron'`)))

// Deleting an account still works with a theme set (no new link blocks it)
check('delete_my_account with a theme set', !(await throws(() => as(DAVE, `select delete_my_account()`))) && (await owned(DAVE)) === 0 && (await asAdmin(`select count(*)::int n from auth.users where id='${DAVE}'`)).rows[0].n === 0)
check('deleted user has no public profile', (await pub(CAROL, DAVE)).length === 0 && (await pub(CAROL, CAROL))[0]?.followers === 0)

console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0)
