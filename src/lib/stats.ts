import type { SetLog, WorkoutItem } from './types'

const LB_PER_KG = 2.20462

/**
 * Total lifted (weight × reps) in `unit`. Timed sets log seconds in `reps`, so they are left out,
 * like warmups (no weight).
 */
export function totalVolume(logs: SetLog[], items: WorkoutItem[], unit: 'kg' | 'lb') {
  const timed = new Set(items.flatMap((i) => [i, ...(i.children ?? [])]).filter((i) => i.workSec).map((i) => i.id))
  let sum = 0
  for (const l of logs) {
    if (timed.has(l.itemId) || l.exerciseRef === 'warmup' || !l.weight || !l.reps) continue
    const w = l.unit === unit ? l.weight : unit === 'kg' ? l.weight / LB_PER_KG : l.weight * LB_PER_KG
    sum += w * l.reps
  }
  return Math.round(sum)
}

/** "42 min" or "1 h 05" */
export function workoutTime(ms: number) {
  const min = Math.max(0, Math.round(ms / 60000))
  return min < 60 ? { value: String(min), unit: 'min' } : { value: `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`, unit: '' }
}
