// One data API for the pages. Cloud mode (Supabase configured): server is the source
// of truth, Dexie caches it so screens render instantly and offline. Local mode: Dexie only.
import { db } from './db'
import { supabase } from './supabase'
import { enqueue, flushOutbox, logRow, sessionRow, type SyncClient } from './sync'
import type { CustomExercise, Person, Profile, PublicProfile, SetLog, Workout, WorkoutSession } from './types'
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
const WORKOUT_SELECT = '*, owner:profiles!owner_id(display_name, avatar_url)'

type WorkoutRow = {
  id: string
  owner_id: string
  title: string
  description: string
  weekdays: number[] | null
  items: Workout['items'] | null
  /** Added by 005_workout_timer.sql. */
  timer?: Workout['timer'] | null
  source_workout_id: string | null
  updated_at: string
  owner?: { display_name: string; avatar_url?: string | null } | null
}

const fromRow = (r: WorkoutRow, me: string): Workout => ({
  id: r.id,
  ownerId: r.owner_id,
  title: r.title,
  description: r.description,
  weekdays: r.weekdays ?? [],
  items: r.items ?? [],
  timer: r.timer ?? 'off',
  sourceWorkoutId: r.source_workout_id,
  updatedAt: r.updated_at,
  sharedWithMe: r.owner_id !== me,
  ownerName: r.owner?.display_name,
  ownerAvatar: r.owner?.avatar_url ?? null,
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
        timer: next.timer ?? 'off',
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
    items: src.items.map((i) => ({ ...i, id: uid(), children: i.children?.map((c) => ({ ...c, id: uid() })) })),
    timer: src.timer ?? 'off',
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

// ───────── Profile, follows & sharing ─────────

function cloud() {
  if (!supabase) throw new Error('Connect a Supabase project to use accounts and sharing.')
  return supabase
}

type ProfileRow = { id: string; display_name: string; avatar_url: string | null }
const toPerson = (r: ProfileRow): Omit<Person, 'iFollow' | 'followsMe'> => ({ id: r.id, displayName: r.display_name || '', avatarUrl: r.avatar_url })

const LOCAL_NAME = 'local-name'
const LOCAL_AVATAR = 'local-avatar'

/** Your profile theme, as last known on this device (on-device mode: the only copy). */
export const THEME_KEY = 'setting:profile-theme'
type StoredTheme = { theme: string | null; accent: string | null }

export function storedTheme(): StoredTheme {
  try {
    const v = JSON.parse(localStorage.getItem(THEME_KEY) ?? 'null') as Partial<StoredTheme> | null
    return { theme: typeof v?.theme === 'string' ? v.theme : null, accent: typeof v?.accent === 'string' ? v.accent : null }
  } catch {
    return { theme: null, accent: null }
  }
}
const storeTheme = (theme: string | null, accent: string | null) => localStorage.setItem(THEME_KEY, JSON.stringify({ theme, accent }))

/** Your profile. In on-device mode it lives in this browser (name + photo as a data URL, theme). */
export async function getProfile(): Promise<Profile | null> {
  if (!supabase) {
    const t = storedTheme()
    return { id: LOCAL_USER, displayName: localStorage.getItem(LOCAL_NAME) ?? '', avatarUrl: localStorage.getItem(LOCAL_AVATAR), theme: t.theme, themeAccent: t.accent }
  }
  const me = await currentUserId()
  let res = await supabase.from('profiles').select('id, display_name, avatar_url, theme, theme_accent').eq('id', me).single()
  // Before 008_profile_theme.sql is applied the theme columns don't exist yet: load the rest.
  if (res.error?.code === '42703') res = await supabase.from('profiles').select('id, display_name, avatar_url').eq('id', me).single()
  const r = must(res) as ProfileRow & { theme?: string | null; theme_accent?: string | null }
  if (r.theme !== undefined) storeTheme(r.theme ?? null, r.theme_accent ?? null)
  const cached = storedTheme()
  return { id: r.id, displayName: r.display_name, avatarUrl: r.avatar_url, theme: r.theme ?? cached.theme, themeAccent: r.theme_accent ?? cached.accent }
}

/** Set your profile theme and accent (null = defaults). Kept on this device too, for a themed first paint. */
export async function setProfileTheme(theme: string | null, accent: string | null) {
  if (supabase) {
    const me = await currentUserId()
    must(await supabase.from('profiles').update({ theme, theme_accent: accent }).eq('id', me))
  }
  storeTheme(theme, accent)
}

type PublicRow = ProfileRow & { theme: string | null; theme_accent: string | null; following: number; followers: number; workouts_done: number | null }

/** Someone's profile for /u/:id: null when you can't see it (you don't follow each other either way). */
export async function getPublicProfile(id: string): Promise<PublicProfile | null> {
  const rows = must(await cloud().rpc('get_public_profile', { uid: id })) as PublicRow[]
  const r = rows[0]
  if (!r) return null
  return {
    id: r.id,
    displayName: r.display_name || '',
    avatarUrl: r.avatar_url,
    theme: r.theme,
    themeAccent: r.theme_accent,
    following: r.following,
    followers: r.followers,
    workoutsDone: r.workouts_done,
  }
}

/** Their latest finished workouts (titles and dates only). Empty unless you follow them. */
export async function getRecentWorkouts(id: string, n = 10): Promise<{ title: string; startedAt: string }[]> {
  const rows = must(await cloud().rpc('get_recent_workouts', { uid: id, n })) as { title: string; started_at: string }[]
  return rows.map((r) => ({ title: r.title, startedAt: r.started_at }))
}

export async function updateProfile(p: Partial<Pick<Profile, 'displayName' | 'avatarUrl'>>) {
  if (!supabase) {
    if (p.displayName != null) localStorage.setItem(LOCAL_NAME, p.displayName)
    if (p.avatarUrl !== undefined) p.avatarUrl ? localStorage.setItem(LOCAL_AVATAR, p.avatarUrl) : localStorage.removeItem(LOCAL_AVATAR)
    return
  }
  const me = await currentUserId()
  const row: Record<string, string | null> = {}
  if (p.displayName != null) row.display_name = p.displayName
  if (p.avatarUrl !== undefined) row.avatar_url = p.avatarUrl
  must(await supabase.from('profiles').update(row).eq('id', me))
}

/** Centre-crop to a square and shrink to 256px WebP (~15 KB) before it leaves the phone. */
export async function squareImage(file: File, size = 256): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const side = Math.min(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size)
  bmp.close()
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.85))
  if (!blob) throw new Error('Could not process the photo')
  return blob
}

export async function uploadAvatar(file: File): Promise<string> {
  const blob = await squareImage(file)
  let url: string
  if (!supabase) {
    url = await new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(r.result as string)
      r.onerror = () => rej(r.error)
      r.readAsDataURL(blob)
    })
  } else {
    const me = await currentUserId()
    // A new file name each time: no stale photo from caches, and the old URL stops being referenced.
    const path = `${me}/${Date.now().toString(36)}-${uid().slice(0, 8)}.webp`
    must(await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/webp', upsert: false }))
    url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
  }
  await updateProfile({ avatarUrl: url })
  return url
}

export async function createInvite(): Promise<string> {
  const r = must(await cloud().from('invites').insert({}).select('code').single()) as { code: string }
  return r.code
}

/** Opening someone's follow link: you now follow them (one-way). Returns who that is. */
export async function acceptInvite(code: string): Promise<Person | null> {
  const id = must(await cloud().rpc('accept_invite', { invite_code: code })) as string | null
  if (!id) return null
  const r = (await cloud().from('profiles').select('id, display_name, avatar_url').eq('id', id).maybeSingle()).data as ProfileRow | null
  return r ? { ...toPerson(r), iFollow: true, followsMe: false } : null
}

type FollowRow = { follower_id: string; followee_id: string; follower: ProfileRow | null; followee: ProfileRow | null }

/** Everyone you follow and everyone following you, from one query (RLS returns only your rows). */
export async function listPeople(): Promise<{ following: Person[]; followers: Person[] }> {
  const me = await currentUserId()
  const rows = must(
    await cloud()
      .from('follows')
      .select('follower_id, followee_id, follower:profiles!follower_id(id, display_name, avatar_url), followee:profiles!followee_id(id, display_name, avatar_url)'),
  ) as unknown as FollowRow[]
  const iFollow = new Set(rows.filter((r) => r.follower_id === me).map((r) => r.followee_id))
  const followsMe = new Set(rows.filter((r) => r.followee_id === me).map((r) => r.follower_id))
  const person = (p: ProfileRow | null): Person[] => (p ? [{ ...toPerson(p), iFollow: iFollow.has(p.id), followsMe: followsMe.has(p.id) }] : [])
  const byName = (a: Person, b: Person) => a.displayName.localeCompare(b.displayName)
  return {
    following: rows.filter((r) => r.follower_id === me).flatMap((r) => person(r.followee)).sort(byName),
    followers: rows.filter((r) => r.followee_id === me).flatMap((r) => person(r.follower)).sort(byName),
  }
}

export async function followBack(id: string) {
  must(await cloud().rpc('follow_back', { uid: id }))
}

export async function unfollow(id: string) {
  must(await cloud().rpc('unfollow', { uid: id }))
}

export async function removeFollower(id: string) {
  must(await cloud().rpc('remove_follower', { uid: id }))
}

/** Profile numbers. Workouts done counts finished sessions (this device's copy when offline/on-device). */
export async function getStats(): Promise<{ following: number; followers: number; workoutsDone: number }> {
  const local = await db.sessions.filter((s) => !!s.finishedAt).count()
  if (!supabase || !navigator.onLine) return { following: 0, followers: 0, workoutsDone: local }
  const me = await currentUserId()
  const head = { count: 'exact' as const, head: true }
  const [a, b, c] = await Promise.all([
    supabase.from('follows').select('*', head).eq('follower_id', me),
    supabase.from('follows').select('*', head).eq('followee_id', me),
    supabase.from('workout_sessions').select('*', head).eq('user_id', me).not('finished_at', 'is', null),
  ])
  return { following: a.count ?? 0, followers: b.count ?? 0, workoutsDone: Math.max(c.count ?? 0, local) }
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
