// One data API for the pages. Cloud mode (Supabase configured): server is the source
// of truth, Dexie caches it for offline use and queues workout logs. Local mode: Dexie only.
import { db } from './db'
import { supabase } from './supabase'
import { enqueue, flushOutbox, logRow, sessionRow, type SyncClient } from './sync'
import type { CustomExercise, Profile, Program, SetLog, WorkoutSession } from './types'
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

// ───────── Programs ─────────

type ProgramRow = {
  id: string
  owner_id: string
  title: string
  description: string
  days: Program['days']
  source_program_id: string | null
  updated_at: string
  owner?: { display_name: string } | null
}

const fromRow = (r: ProgramRow, me: string): Program => ({
  id: r.id,
  ownerId: r.owner_id,
  title: r.title,
  description: r.description,
  days: r.days ?? [],
  sourceProgramId: r.source_program_id,
  updatedAt: r.updated_at,
  assigned: r.owner_id !== me,
  ownerName: r.owner?.display_name,
})

export async function listPrograms(): Promise<Program[]> {
  if (supabase) {
    try {
      const me = await currentUserId()
      const rows = must(
        await supabase.from('programs').select('*, owner:profiles(display_name)').order('updated_at', { ascending: false }),
      ) as ProgramRow[]
      const list = rows.map((r) => fromRow(r, me))
      await db.transaction('rw', db.programs, async () => {
        await db.programs.clear()
        await db.programs.bulkPut(list)
      })
      return list
    } catch (e) {
      if (navigator.onLine) throw e
    }
  }
  return db.programs.orderBy('updatedAt').reverse().toArray()
}

export async function getProgram(id: string): Promise<Program | undefined> {
  if (supabase && navigator.onLine) {
    const me = await currentUserId()
    const r = await supabase.from('programs').select('*, owner:profiles(display_name)').eq('id', id).maybeSingle()
    if (!r.error && r.data) {
      const p = fromRow(r.data as ProgramRow, me)
      await db.programs.put(p)
      return p
    }
  }
  return db.programs.get(id)
}

export async function saveProgram(p: Program): Promise<Program> {
  const next = { ...p, updatedAt: new Date().toISOString() }
  if (supabase) {
    must(
      await supabase.from('programs').upsert({
        id: next.id,
        owner_id: next.ownerId,
        title: next.title,
        description: next.description,
        days: next.days,
        source_program_id: next.sourceProgramId ?? null,
        updated_at: next.updatedAt,
      }),
    )
  }
  await db.programs.put(next)
  return next
}

export async function deleteProgram(id: string) {
  if (supabase) must(await supabase.from('programs').delete().eq('id', id))
  await db.programs.delete(id)
}

export async function newProgram(title = 'New program'): Promise<Program> {
  return saveProgram({
    id: uid(),
    ownerId: await currentUserId(),
    title,
    description: '',
    days: [{ id: uid(), name: 'Day 1', weekdays: [], items: [] }],
    updatedAt: '',
  })
}

/** Copy any readable program (assigned or shared) into one the user owns and can edit. */
export async function copyProgram(src: Program, title = src.title): Promise<Program> {
  const remap = <T extends { id: string }>(x: T) => ({ ...x, id: uid() })
  return saveProgram({
    id: uid(),
    ownerId: await currentUserId(),
    title,
    description: src.description,
    days: src.days.map((d) => ({ ...remap(d), items: d.items.map(remap) })),
    sourceProgramId: supabase ? src.id : null,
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
  return db.customExercises.toArray()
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
      s.data.map((r) => ({ id: r.id, programId: r.program_id, dayId: r.day_id, dayName: r.day_name, startedAt: r.started_at, finishedAt: r.finished_at })),
    )
  if (l.data)
    await db.logs.bulkPut(
      l.data.map((r) => ({ id: r.id, sessionId: r.session_id, itemId: r.item_id, exerciseRef: r.exercise_ref, setNo: r.set_no, reps: r.reps, weight: Number(r.weight), unit: r.unit, doneAt: r.done_at })),
    )
}

// ───────── Profile, coaching & sharing (cloud only) ─────────

function cloud() {
  if (!supabase) throw new Error('Connect a Supabase project to use accounts and sharing.')
  return supabase
}

export async function getProfile(): Promise<Profile | null> {
  if (!supabase) return null
  const me = await currentUserId()
  const r = must(await supabase.from('profiles').select('*').eq('id', me).single()) as {
    id: string
    display_name: string
    role: Profile['role']
    coach_id: string | null
  }
  return { id: r.id, displayName: r.display_name, role: r.role, coachId: r.coach_id }
}

export async function updateProfile(p: Pick<Profile, 'displayName' | 'role'>) {
  const me = await currentUserId()
  must(await cloud().from('profiles').update({ display_name: p.displayName, role: p.role }).eq('id', me))
}

export async function createInvite(): Promise<string> {
  const r = must(await cloud().from('invites').insert({}).select('code').single()) as { code: string }
  return r.code
}

export async function acceptInvite(code: string) {
  must(await cloud().rpc('accept_invite', { invite_code: code }))
}

export interface ClientInfo {
  id: string
  displayName: string
}

export async function listClients(): Promise<ClientInfo[]> {
  const me = await currentUserId()
  const rows = must(await cloud().from('profiles').select('id, display_name').eq('coach_id', me).order('display_name')) as {
    id: string
    display_name: string
  }[]
  return rows.map((r) => ({ id: r.id, displayName: r.display_name || 'Unnamed client' }))
}

export async function removeClient(id: string) {
  must(await cloud().rpc('remove_client', { client: id }))
}

export async function listAssignments(): Promise<{ programId: string; clientId: string }[]> {
  const rows = must(await cloud().from('program_assignments').select('program_id, client_id')) as {
    program_id: string
    client_id: string
  }[]
  return rows.map((r) => ({ programId: r.program_id, clientId: r.client_id }))
}

export async function setAssigned(programId: string, clientId: string, on: boolean) {
  const t = cloud().from('program_assignments')
  must(on ? await t.insert({ program_id: programId, client_id: clientId }) : await t.delete().match({ program_id: programId, client_id: clientId }))
}

export async function shareToken(programId: string): Promise<string> {
  const c = cloud()
  const cur = must(await c.from('programs').select('share_token').eq('id', programId).single()) as { share_token: string | null }
  if (cur.share_token) return cur.share_token
  const token = uid()
  must(await c.from('programs').update({ share_token: token }).eq('id', programId))
  return token
}

export async function getSharedProgram(token: string): Promise<Program | null> {
  const rows = must(await cloud().rpc('get_shared_program', { token })) as ProgramRow[]
  return rows[0] ? fromRow(rows[0], '') : null
}
