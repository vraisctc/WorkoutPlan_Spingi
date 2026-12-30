import Dexie, { type Table, type Transaction } from 'dexie'
import type { CustomExercise, SetLog, Workout, WorkoutItem, WorkoutSession } from './types'

export interface OutboxEntry {
  seq?: number
  table: 'workout_sessions' | 'set_logs'
  op: 'upsert' | 'delete'
  row: Record<string, unknown>
}

export interface ActiveWorkout {
  key: 'active'
  session: WorkoutSession
  index: number
}

export interface LocalVideo {
  id: string
  blob: Blob
}

/** v1 shape: a program with several days. */
interface V1Program {
  id: string
  ownerId: string
  title: string
  description: string
  days: { id: string; name: string; weekdays: number[]; items: WorkoutItem[] }[]
  sourceProgramId?: string | null
  updatedAt: string
  assigned?: boolean
  ownerName?: string
}

/** Split v1 multi-day programs into one workout per day (the first day keeps the program id). */
export function splitProgram(p: V1Program): Workout[] {
  const days = p.days?.length ? p.days : [{ id: p.id, name: '', weekdays: [], items: [] }]
  return days.map((d, i) => ({
    id: i === 0 ? p.id : `${p.id}-${d.id}`,
    ownerId: p.ownerId,
    title: days.length > 1 && d.name ? `${p.title} · ${d.name}` : p.title,
    description: p.description,
    weekdays: d.weekdays ?? [],
    items: d.items ?? [],
    sourceWorkoutId: p.sourceProgramId ?? null,
    updatedAt: p.updatedAt,
    sharedWithMe: p.assigned,
    ownerName: p.ownerName,
  }))
}

/** On-device store. Local mode: the source of truth. Cloud mode: offline cache + outbox. */
export class GymDB extends Dexie {
  workouts!: Table<Workout, string>
  customExercises!: Table<CustomExercise, string>
  sessions!: Table<WorkoutSession, string>
  logs!: Table<SetLog, string>
  outbox!: Table<OutboxEntry, number>
  active!: Table<ActiveWorkout, string>
  videos!: Table<LocalVideo, string>

  constructor(name = 'gym-coach') {
    super(name)
    this.version(1).stores({
      programs: 'id, updatedAt',
      customExercises: 'id',
      sessions: 'id, startedAt',
      logs: 'id, sessionId, exerciseRef, doneAt, [exerciseRef+doneAt]',
      outbox: '++seq',
      active: 'key',
      videos: 'id',
    })
    this.version(2)
      .stores({ programs: null, workouts: 'id, updatedAt' })
      .upgrade(async (tx: Transaction) => {
        const old = (await tx.table('programs').toArray()) as V1Program[]
        await tx.table('workouts').bulkPut(old.flatMap(splitProgram))
        // Sessions pointed at program + day; map them to the split workout ids.
        await tx.table('sessions').toCollection().modify((s: Record<string, unknown>) => {
          const p = old.find((x) => x.id === s.programId)
          const idx = p?.days.findIndex((d) => d.id === s.dayId) ?? -1
          s.workoutId = idx > 0 && p ? `${p.id}-${s.dayId}` : s.programId
          s.title = s.dayName ?? ''
          delete s.programId
          delete s.dayId
          delete s.dayName
        })
        await tx.table('active').clear()
      })
  }
}

export const db = new GymDB()
