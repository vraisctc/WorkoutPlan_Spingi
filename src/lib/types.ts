import type { Exercise as FullExercise } from '../../scripts/merge'

/** List entry of the exercise library (instructions etc. load separately, see `ExerciseDetails`). */
export type Exercise = Omit<FullExercise, 'instructions' | 'pattern' | 'mechanic' | 'force'>

export interface ExerciseDetails {
  instructions: string[]
  pattern: string[]
  mechanic: string | null
  force: string | null
}

export type ItemKind = 'exercise' | 'warmup' | 'divider' | 'circuit'

/** Workout timer: off (rest countdown only), auto (next starts by itself), wait (waits for a tap). */
export type TimerMode = 'off' | 'auto' | 'wait'

export interface WorkoutItem {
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
  /** Rest between sets. For a circuit: rest after each round. */
  restSec: number
  /** Exercise only: rest after its last set, before the next exercise (0 = none). Defaults to `restSec`. */
  restAfterSec?: number
  notes?: string
  /** Timed exercise: seconds of work per set (instead of reps). */
  workSec?: number
  /** Circuit only: rest between its exercises. (`sets` = rounds, `restSec` = rest after each round.) */
  restBetweenSec?: number
  /** Circuit only: its exercises, in order. Their logs use the round as the set number. */
  children?: WorkoutItem[]
}

/** One training session: what you start in the gym. */
export interface Workout {
  id: string
  ownerId: string
  title: string
  description: string
  /** 1 = Mon … 7 = Sun */
  weekdays: number[]
  items: WorkoutItem[]
  /** Timer the player starts with (it can be changed for one session there). Default off. */
  timer?: TimerMode
  sourceWorkoutId?: string | null
  updatedAt: string
  /** A friend shared this workout with you (read-only; you can copy it). */
  sharedWithMe?: boolean
  ownerName?: string
  ownerAvatar?: string | null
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
  workoutId: string
  title: string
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
  avatarUrl?: string | null
  /** Profile theme id (see src/profile-themes); null = Clean Minimal. */
  theme?: string | null
  /** Accent id within the theme; null = the theme's default. */
  themeAccent?: string | null
}

/** Someone else's profile as /u/:id shows it (get_public_profile, 008_profile_theme.sql). */
export interface PublicProfile extends Profile {
  following: number
  followers: number
  /** Null unless you follow them (their workouts are for their followers only). */
  workoutsDone: number | null
}

/** Someone you follow or who follows you. */
export interface Person {
  id: string
  displayName: string
  avatarUrl?: string | null
  iFollow: boolean
  followsMe: boolean
}
