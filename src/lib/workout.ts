import type { WorkoutItem } from './types'

/** Every exercise in a workout, circuit exercises included, in order. */
export const flatExercises = (items: WorkoutItem[]): WorkoutItem[] =>
  items.flatMap((i) => (i.kind === 'exercise' ? [i] : i.kind === 'circuit' ? (i.children ?? []) : []))

export interface CircuitSpot {
  /** 1-based round. */
  round: number
  /** Index into the circuit's exercises. */
  index: number
}

/**
 * Where a circuit stands: the first exercise of the first round without a log, going round by
 * round in order. Null when every round is logged. Works from the logs alone, so a resumed
 * session lands on the right exercise.
 */
export function circuitCursor(circuit: WorkoutItem, logs: { itemId: string; setNo: number }[]): CircuitSpot | null {
  const kids = circuit.children ?? []
  const done = new Set(logs.map((l) => `${l.itemId}#${l.setNo}`))
  for (let round = 1; round <= circuit.sets; round++)
    for (let index = 0; index < kids.length; index++) if (!done.has(`${kids[index].id}#${round}`)) return { round, index }
  return null
}

/** The spot after this one, or null after the last exercise of the last round. */
export function nextSpot(circuit: WorkoutItem, at: CircuitSpot): CircuitSpot | null {
  const n = circuit.children?.length ?? 0
  if (at.index + 1 < n) return { round: at.round, index: at.index + 1 }
  if (at.round < circuit.sets) return { round: at.round + 1, index: 0 }
  return null
}

/** Logged entries a circuit expects: rounds × exercises. */
export const circuitTotal = (c: WorkoutItem) => c.sets * (c.children?.length ?? 0)

/** Sets a step expects in the player: exercise sets, circuit rounds × exercises. */
export const expectedSets = (i: WorkoutItem) => (i.kind === 'exercise' ? i.sets : i.kind === 'circuit' ? circuitTotal(i) : 0)
