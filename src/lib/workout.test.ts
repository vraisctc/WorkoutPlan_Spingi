import { describe, expect, it } from 'vitest'
import type { WorkoutItem } from './types'
import { estimateMinutes } from './util'
import { circuitCursor, flatExercises, nextSpot } from './workout'

const ex = (id: string, extra: Partial<WorkoutItem> = {}): WorkoutItem => ({ id, kind: 'exercise', exerciseRef: id, sets: 3, reps: '10', restSec: 90, ...extra })
const circuit: WorkoutItem = {
  id: 'c',
  kind: 'circuit',
  exerciseRef: '',
  sets: 2,
  reps: '',
  restSec: 60,
  restBetweenSec: 15,
  children: [ex('a', { sets: 1 }), ex('b', { sets: 1, workSec: 30 }), ex('d', { sets: 1 })],
}

describe('flatExercises', () => {
  it('includes circuit exercises in order', () => {
    const items: WorkoutItem[] = [ex('x'), { id: 'w', kind: 'warmup', exerciseRef: '', sets: 1, reps: '', restSec: 0 }, circuit]
    expect(flatExercises(items).map((i) => i.id)).toEqual(['x', 'a', 'b', 'd'])
  })
})

describe('circuitCursor', () => {
  it('starts at round 1, first exercise', () => {
    expect(circuitCursor(circuit, [])).toEqual({ round: 1, index: 0 })
  })
  it('resumes at the first missing exercise, round by round', () => {
    const logs = [
      { itemId: 'a', setNo: 1 },
      { itemId: 'b', setNo: 1 },
      { itemId: 'd', setNo: 1 },
      { itemId: 'a', setNo: 2 },
    ]
    expect(circuitCursor(circuit, logs)).toEqual({ round: 2, index: 1 })
  })
  it('is null when every round is logged', () => {
    const logs = ['a', 'b', 'd'].flatMap((itemId) => [1, 2].map((setNo) => ({ itemId, setNo })))
    expect(circuitCursor(circuit, logs)).toBeNull()
  })
  it('steps through exercises, then rounds, then ends', () => {
    expect(nextSpot(circuit, { round: 1, index: 1 })).toEqual({ round: 1, index: 2 })
    expect(nextSpot(circuit, { round: 1, index: 2 })).toEqual({ round: 2, index: 0 })
    expect(nextSpot(circuit, { round: 2, index: 2 })).toBeNull()
  })
})

describe('estimateMinutes with timed sets and circuits', () => {
  it('uses the work time of timed exercises', () => {
    // 3 × 60 s work + 2 × 60 s rest + 60 s = 360 s → 6 min → 5
    expect(estimateMinutes([ex('p', { workSec: 60, restSec: 60 })])).toBe(5)
  })
  it('uses the rest after an exercise instead of the 1 min station change', () => {
    // 3 × 40 s + 2 × 90 s + 600 s after = 900 s = 15 min
    expect(estimateMinutes([ex('p', { restAfterSec: 600 })])).toBe(15)
  })
  it('counts circuit rounds, short rests and the long rest', () => {
    // round = 40 + 30 + 40 + 2 × 15 = 140 s; 2 rounds + 60 s rest + 60 s change = 400 s → ~7 min → 5
    expect(estimateMinutes([circuit])).toBe(5)
    // 6 rounds: 840 + 300 + 60 = 1200 s = 20 min
    expect(estimateMinutes([{ ...circuit, sets: 6 }])).toBe(20)
  })
})
