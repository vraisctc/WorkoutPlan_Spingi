// Workout timer math. Stores an absolute end time so the countdown stays right
// when iOS suspends the page (screen locked, app switched).

/** One thing to perform: a set of an exercise, or one exercise of a circuit round (setNo = round). */
export interface Unit {
  /** Index of the player step it belongs to. */
  step: number
  itemId: string
  exerciseRef: string
  setNo: number
  /** Timed: seconds of work. */
  workSec?: number
}

/** What follows a rest: a step to show, and the unit to do there (none for warmups / finished steps). */
export type Next = { step: number; unit: Unit | null } | null

export interface TimerState {
  endsAt: number // epoch ms
  total: number // seconds
  /** 'work' counts down a timed set; 'rest' (default) the rest after it. */
  phase?: 'work' | 'rest'
  /** Work: the unit that is logged when the countdown ends. */
  unit?: Unit
  /** Rest: what comes after it. */
  next?: Next
  /** The countdown reached zero and waits for a tap (or shows "Go!" briefly). */
  ended?: boolean
}

export const startTimer = (seconds: number, now = Date.now(), extra: Partial<TimerState> = {}): TimerState => ({
  endsAt: now + seconds * 1000,
  total: seconds,
  ...extra,
})

export const remainingSec = (t: TimerState, now = Date.now()) => Math.max(0, (t.endsAt - now) / 1000)

export const addTime = (t: TimerState, seconds: number, now = Date.now()): TimerState => {
  const left = remainingSec(t, now)
  return { ...t, ended: false, endsAt: now + (left + seconds) * 1000, total: Math.max(t.total, left + seconds) }
}

export const progress = (t: TimerState, now = Date.now()) => (t.total <= 0 ? 1 : 1 - remainingSec(t, now) / t.total)
