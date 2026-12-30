// One data API for the pages. Cloud mode (Supabase configured): server is the source
// of truth, Dexie caches it so screens render instantly and offline. Local mode: Dexie only.
import { db } from './db'
import { supabase } from './supabase'
import { enqueue, flushOutbox, logRow, sessionRow, type SyncClient } from './sync'
import type { CustomExercise, Friend, Profile, SetLog, Workout, WorkoutSession } from './types'
import { uid } from './util'

export const LOCAL_USER = 'local'

export async function currentUserId(): Promise<string> {
  if (!supabase) return LOCAL_USER
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error('Not signed in')
  return id
}

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

// ───────── Workouts ─────────

/** Embed the owner through the owner_id FK; a bare `profiles(...)` is ambiguous (shares also link them). */
const WORKOUT_SELECT = '*, owner:profiles!owner_id(display_name)'

type WorkoutRow = {
  id: string
  owner_id: string
  title: string
  description: string
  weekdays: number[] | null
  items: Workout['items'] | null
  source_workout_id: string | null
  updated_at: string
  owner?: { display_name: string } | null
}

const fromRow = (r: WorkoutRow, me: string): Workout => ({
  id: r.id,
  ownerId: r.owner_id,
  title: r.title,
  description: r.description,
  weekdays: r.weekdays ?? [],
  items: r.items ?? [],
  sourceWorkoutId: r.source_workout_id,
  updatedAt: r.updated_at,
  sharedWithMe: r.owner_id !== me,
  ownerName: r.owner?.display_name,
})

const byRecent = (a: Workout, b: Workout) => b.updatedAt.localeCompare(a.updatedAt)

/** What the device already has: render this first, then refresh with `listWorkouts`. */
export const cachedWorkouts = async () => (await db.workouts.toArray()).sort(byRecent)

export async function listWorkouts(): Promise<Workout[]> {
  if (supabase && navigator.onLine) {
    const me = await currentUserId()
    const rows = must(await supabase.from('workouts').select(WORKOUT_SELECT).order('updated_at', { ascending: false })) as WorkoutRow[]
    const list = rows.map((r) => fromRow(r, me))
    await db.transaction('rw', db.workouts, async () => {
      await db.workouts.clear()
      await db.workouts.bulkPut(list)
    })
    return list
  }
  return cachedWorkouts()
}

export async function getWorkout(id: string): Promise<Workout | null> {
  if (supabase && navigator.onLine) {
    const me = await currentUserId()
    const r = await supabase.from('workouts').select(WORKOUT_SELECT).eq('id', id).maybeSingle()
    if (r.error && !(await db.workouts.get(id))) throw new Error(r.error.message)
    if (r.data) {
      const w = fromRow(r.data as WorkoutRow, me)
      await db.workouts.put(w)
      return w
    }
  }
  return (await db.workouts.get(id)) ?? null
}

export async function saveWorkout(w: Workout): Promise<Workout> {
  const next = { ...w, updatedAt: new Date().toISOString() }
  if (supabase) {
    must(
      await supabase.from('workouts').upsert({
        id: next.id,
        owner_id: next.ownerId,
        title: next.title,
        description: next.description,
        weekdays: next.weekdays,
        items: next.items,
        source_workout_id: next.sourceWorkoutId ?? null,
        updated_at: next.updatedAt,
      }),
    )
  }
  await db.workouts.put(next)
  return next
}

export async function deleteWorkout(id: string) {
  if (supabase) must(await supabase.from('workouts').delete().eq('id', id))
  await db.workouts.delete(id)
}

/** A new, unsaved workout. Nothing is stored until `saveWorkout`. */
export async function draftWorkout(title = ''): Promise<Workout> {
  return { id: uid(), ownerId: await currentUserId(), title, description: '', weekdays: [], items: [], updatedAt: '' }
}

/** Copy a workout (shared with you, or from a link) into one you own and can edit. */
export async function copyWorkout(src: Workout, title = src.title): Promise<Workout> {
  return saveWorkout({
    id: uid(),
    ownerId: await currentUserId(),
    title,
    description: src.description,
    weekdays: src.weekdays,
    items: src.items.map((i) => ({ ...i, id: uid() })),
    sourceWorkoutId: supabase ? src.id : null,
    updatedAt: '',
  })
}

// ───────── Custom exercises ─────────

type CustomRow = {
  id: string
  owner_id: string
  name: string
  primary_muscles: string[]
  equipment: string[]
  instructions: string[]
  video_path: string | null
}

const videoUrl = (path: string | null) =>
  path && supabase ? supabase.storage.from('exercise-videos').getPublicUrl(path).data.publicUrl : null

export const cachedCustomExercises = () => db.customExercises.toArray()

export async function listCustomExercises(): Promise<CustomExercise[]> {
  if (supabase && navigator.onLine) {
    try {
      const rows = must(await supabase.from('custom_exercises').select('*')) as CustomRow[]
      const list = rows.map<CustomExercise>((r) => ({
        id: r.id,
        ownerId: r.owner_id,
        name: r.name,
        primary: r.primary_muscles,
        equipment: r.equipment,
        instructions: r.instructions,
        videoUrl: videoUrl(r.video_path),
      }))
      await db.transaction('rw', db.customExercises, async () => {
        await db.customExercises.clear()
        await db.customExercises.bulkPut(list)
      })
      return list
    } catch {
      /* fall back to cache */
    }
  }
  return cachedCustomExercises()
}

export const MAX_VIDEO_MB = 50

export async function saveCustomExercise(c: Omit<CustomExercise, 'ownerId'>, video?: File | null): Promise<CustomExercise> {
  const ownerId = await currentUserId()
  let videoRef = c.videoUrl ?? null
  if (video && video.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`Video is over ${MAX_VIDEO_MB} MB. Record a shorter clip.`)
  if (supabase) {
    let path: string | undefined
    if (video) {
      const ext = video.name.split('.').pop()?.toLowerCase() || 'mp4'
      path = `${ownerId}/${c.id}-${Date.now()}.${ext}`
      must(await supabase.storage.from('exercise-videos').upload(path, video, { contentType: video.type, upsert: true }))
      videoRef = videoUrl(path)
    }
    must(
      await supabase.from('custom_exercises').upsert({
        id: c.id,
        owner_id: ownerId,
        name: c.name,
        primary_muscles: c.primary,
        equipment: c.equipment,
        instructions: c.instructions,
        ...(path ? { video_path: path } : {}),
      }),
    )
  } else if (video) {
    await db.videos.put({ id: c.id, blob: video })
    videoRef = 'local-video:' + c.id
  }
  const saved = { ...c, ownerId, videoUrl: videoRef }
  await db.customExercises.put(saved)
  return saved
}

export async function deleteCustomExercise(id: string) {
  if (supabase) must(await supabase.from('custom_exercises').delete().eq('id', id))
  await db.customExercises.delete(id)
  await db.videos.delete(id)
}

// ───────── Workout logging (always local first, synced when online) ─────────

const syncClient = () => supabase as unknown as SyncClient

export async function syncNow() {
  if (!supabase || !navigator.onLine) return 0
  try {
    await currentUserId()
  } catch {
    return 0
  }
  return flushOutbox(db, syncClient())
}

export async function saveSession(s: WorkoutSession) {
  await db.sessions.put(s)
  if (supabase) await enqueue(db, { table: 'workout_sessions', op: 'upsert', row: sessionRow(s) })
  void syncNow()
}

export async function saveLog(l: SetLog) {
  await db.logs.put(l)
  if (supabase) await enqueue(db, { table: 'set_logs', op: 'upsert', row: logRow(l) })
  void syncNow()
}

export async function deleteLog(id: string) {
  await db.logs.delete(id)
  if (supabase) await enqueue(db, { table: 'set_logs', op: 'delete', row: { id } })
  void syncNow()
}

/** Most recent logged sets for an exercise, newest first (used to pre-fill weight/reps). */
export async function recentLogs(exerciseRef: string, limit = 10): Promise<SetLog[]> {
  return db.logs
    .where('[exerciseRef+doneAt]')
    .between([exerciseRef, ''], [exerciseRef, '\uffff'])
    .reverse()
    .limit(limit)
    .toArray()
}

/** Bring logs from other devices into the local store (cloud mode). */
export async function pullHistory() {
  if (!supabase || !navigator.onLine) return
  try {
    await currentUserId()
  } catch {
    return
  }
  const [s, l] = await Promise.all([
    supabase.from('workout_sessions').select('*').order('started_at', { ascending: false }).limit(200),
    supabase.from('set_logs').select('*').order('done_at', { ascending: false }).limit(3000),
  ])
  if (s.data)
    await db.sessions.bulkPut(
      s.data.map((r) => ({ id: r.id, workoutId: r.workout_id, title: r.day_name ?? '', startedAt: r.started_at, finishedAt: r.finished_at })),
    )
  if (l.data)
    await db.logs.bulkPut(
      l.data.map((r) => ({ id: r.id, sessionId: r.session_id, itemId: r.item_id, exerciseRef: r.exercise_ref, setNo: r.set_no, reps: r.reps, weight: Number(r.weight), unit: r.unit, doneAt: r.done_at })),
    )
}

// ───────── Profile, friends & sharing (cloud only) ─────────

function cloud() {
  if (!supabase) throw new Error('Connect a Supabase project to use accounts and sharing.')
  return supabase
}

export async function getProfile(): Promise<Profile | null> {
  if (!supabase) return null
  const me = await currentUserId()
  const r = must(await supabase.from('profiles').select('id, display_name').eq('id', me).single()) as { id: string; display_name: string }
  return { id: r.id, displayName: r.display_name }
}

export async function updateProfile(p: Pick<Profile, 'displayName'>) {
  const me = await currentUserId()
  must(await cloud().from('profiles').update({ display_name: p.displayName }).eq('id', me))
}

export async function createInvite(): Promise<string> {
  const r = must(await cloud().from('invites').insert({}).select('code').single()) as { code: string }
  return r.code
}

export async function acceptInvite(code: string) {
  must(await cloud().rpc('accept_invite', { invite_code: code }))
}

export async function listFriends(): Promise<Friend[]> {
  const me = await currentUserId()
  const rows = must(await cloud().from('friendships').select('friend:profiles!friend_id(id, display_name)').eq('user_id', me)) as unknown as {
    friend: { id: string; display_name: string } | null
  }[]
  return rows
    .flatMap((r) => (r.friend ? [{ id: r.friend.id, displayName: r.friend.display_name || 'Unnamed' }] : []))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
}

export async function removeFriend(id: string) {
  must(await cloud().rpc('remove_friend', { friend: id }))
}

export async function listShares(): Promise<{ workoutId: string; userId: string }[]> {
  const rows = must(await cloud().from('workout_shares').select('workout_id, user_id')) as { workout_id: string; user_id: string }[]
  return rows.map((r) => ({ workoutId: r.workout_id, userId: r.user_id }))
}

export async function setShared(workoutId: string, userId: string, on: boolean) {
  const t = cloud().from('workout_shares')
  must(on ? await t.insert({ workout_id: workoutId, user_id: userId }) : await t.delete().match({ workout_id: workoutId, user_id: userId }))
}

export async function shareToken(workoutId: string): Promise<string> {
  const c = cloud()
  const cur = must(await c.from('workouts').select('share_token').eq('id', workoutId).single()) as { share_token: string | null }
  if (cur.share_token) return cur.share_token
  const token = uid()
  must(await c.from('workouts').update({ share_token: token }).eq('id', workoutId))
  return token
}

export async function getSharedWorkout(token: string): Promise<Workout | null> {
  const rows = must(await cloud().rpc('get_shared_workout', { token })) as WorkoutRow[]
  return rows[0] ? fromRow(rows[0], '') : null
}
