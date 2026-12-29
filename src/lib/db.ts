import Dexie, { type Table } from 'dexie'
import type { CustomExercise, Program, SetLog, WorkoutSession } from './types'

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

/** On-device store. Local mode: the source of truth. Cloud mode: offline cache + outbox. */
export class GymDB extends Dexie {
  programs!: Table<Program, string>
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
  }
}

export const db = new GymDB()
