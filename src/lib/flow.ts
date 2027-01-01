import type { Next, Unit } from './timer'
import type { WorkoutItem } from './types'
import { circuitCursor } from './workout'

type Log = { itemId: string; setNo: number }

/**
 * The first thing left to do in a step: its next unlogged set, the circuit's next exercise, or a
 * timed warm-up not done yet (untimed warm-ups are ticked off by hand).
 */
export function firstUnit(steps: WorkoutItem[], step: number, logs: Log[]): Unit | null {
  const item = steps[step]
  if (!item) return null
  if (item.kind === 'warmup')
    return item.workSec && !logs.some((l) => l.itemId === item.id) ? { step, itemId: item.id, exerciseRef: 'warmup', setNo: 1, workSec: item.workSec } : null
  if (item.kind === 'exercise') {
    const done = new Set(logs.filter((l) => l.itemId === item.id).map((l) => l.setNo))
    for (let setNo = 1; setNo <= item.sets; setNo++)
      if (!done.has(setNo)) return { step, itemId: item.id, exerciseRef: item.exerciseRef, setNo, workSec: item.workSec }
    return null
  }
  if (item.kind === 'circuit') {
    const at = circuitCursor(item, logs)
    const kid = at && item.children?.[at.index]
    return kid ? { step, itemId: kid.id, exerciseRef: kid.exerciseRef, setNo: at.round, workSec: kid.workSec } : null
  }
  return null
}

/** The next step after `step`, with its first unit (null after the last step). */
const nextStep = (steps: WorkoutItem[], step: number, logs: Log[]): Next =>
  step + 1 < steps.length ? { step: step + 1, unit: firstUnit(steps, step + 1, logs) } : null

/**
 * After a unit is logged (`logs` already include it): what comes next and how long to rest first.
 * - Exercise: the next set (rest between sets), else the next step (rest after the exercise, default the same).
 * - Circuit: the next exercise this round (short rest), the next round (long rest), else the next step (long rest).
 */
export function afterUnit(steps: WorkoutItem[], unit: Unit, logs: Log[]): { next: Next; rest: number } {
  const item = steps[unit.step]
  const same = firstUnit(steps, unit.step, logs)
  if (item?.kind === 'circuit') {
    if (same) return { next: { step: unit.step, unit: same }, rest: same.setNo === unit.setNo ? (item.restBetweenSec ?? 0) : item.restSec }
    return { next: nextStep(steps, unit.step, logs), rest: item.restSec }
  }
  if (same) return { next: { step: unit.step, unit: same }, rest: item?.restSec ?? 0 }
  return { next: nextStep(steps, unit.step, logs), rest: item?.restAfterSec ?? item?.restSec ?? 0 }
}
