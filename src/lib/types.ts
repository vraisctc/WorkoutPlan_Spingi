export type { Exercise } from '../../scripts/merge'

export type ItemKind = 'exercise' | 'warmup' | 'divider'

export interface ProgramItem {
  id: string
  kind: ItemKind
  /** Built-in exercise id, or `custom:<uuid>`. Empty for dividers. */
  exerciseRef: string
  /** Divider label or free-text warmup. */
  label?: string
  sets: number
  reps: string // "10", "8-12", "30s"
  rpe?: string
  targetWeight?: number
  restSec: number
  notes?: string
}

export interface ProgramDay {
  id: string
  name: string
  /** 1 = Mon … 7 = Sun */
  weekdays: number[]
  items: ProgramItem[]
}

export interface Program {
  id: string
  ownerId: string
  title: string
  description: string
  days: ProgramDay[]
  sourceProgramId?: string | null
  updatedAt: string
  /** Set when listed for a client: the program was assigned by their coach. */
  assigned?: boolean
  ownerName?: string
}

export interface CustomExercise {
  id: string
  ownerId: string
  name: string
  primary: string[]
  equipment: string[]
  instructions: string[]
  videoUrl?: string | null
}

export interface WorkoutSession {
  id: string
  programId: string
  dayId: string
  dayName: string
  startedAt: string
  finishedAt?: string | null
}

export interface SetLog {
  id: string
  sessionId: string
  itemId: string
  exerciseRef: string
  setNo: number
  reps: number
  weight: number
  unit: 'kg' | 'lb'
  doneAt: string
}

export interface Profile {
  id: string
  displayName: string
  role: 'coach' | 'client'
  coachId?: string | null
}
