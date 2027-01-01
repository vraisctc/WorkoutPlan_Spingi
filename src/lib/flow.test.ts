import { describe, expect, it } from 'vitest'
import { afterUnit, firstUnit } from './flow'
import type { WorkoutItem } from './types'

const ex = (id: string, extra: Partial<WorkoutItem> = {}): WorkoutItem => ({ id, kind: 'exercise', exerciseRef: id, sets: 2, reps: '10', restSec: 60, ...extra })
const circuit: WorkoutItem = {
  id: 'c',
  kind: 'circuit',
  exerciseRef: '',
  sets: 2,
  reps: '',
  restSec: 90,
  restBetweenSec: 10,
  children: [ex('a', { sets: 1 }), ex('b', { sets: 1, workSec: 30 }), ex('d', { sets: 1 })],
}
const steps = [ex('x', { workSec: 40 }), circuit, ex('y')]
const log = (itemId: string, setNo: number) => ({ itemId, setNo })

describe('firstUnit', () => {
  it('finds the next unlogged set, with its work time', () => {
    expect(firstUnit(steps, 0, [log('x', 1)])).toMatchObject({ step: 0, itemId: 'x', setNo: 2, workSec: 40 })
    expect(firstUnit(steps, 0, [log('x', 1), log('x', 2)])).toBeNull()
  })
  it('finds the circuit exercise and round', () => {
    expect(firstUnit(steps, 1, [log('a', 1)])).toMatchObject({ step: 1, itemId: 'b', setNo: 1, workSec: 30 })
  })
})

describe('afterUnit', () => {
  it('rests between sets, then moves to the next step', () => {
    expect(afterUnit(steps, { step: 0, itemId: 'x', exerciseRef: 'x', setNo: 1 }, [log('x', 1)])).toEqual({
      next: { step: 0, unit: expect.objectContaining({ setNo: 2 }) },
      rest: 60,
    })
    const r = afterUnit(steps, { step: 0, itemId: 'x', exerciseRef: 'x', setNo: 2 }, [log('x', 1), log('x', 2)])
    expect(r.rest).toBe(60)
    expect(r.next).toEqual({ step: 1, unit: expect.objectContaining({ itemId: 'a', setNo: 1 }) })
  })
  it('uses the short rest inside a round and the long rest between rounds', () => {
    expect(afterUnit(steps, { step: 1, itemId: 'a', exerciseRef: 'a', setNo: 1 }, [log('a', 1)]).rest).toBe(10)
    const end = afterUnit(steps, { step: 1, itemId: 'd', exerciseRef: 'd', setNo: 1 }, [log('a', 1), log('b', 1), log('d', 1)])
    expect(end).toEqual({ next: { step: 1, unit: expect.objectContaining({ itemId: 'a', setNo: 2 }) }, rest: 90 })
  })
  it('leaves the circuit after the last round, and ends after the last step', () => {
    const all = ['a', 'b', 'd'].flatMap((id) => [log(id, 1), log(id, 2)])
    expect(afterUnit(steps, { step: 1, itemId: 'd', exerciseRef: 'd', setNo: 2 }, all).next).toEqual({ step: 2, unit: expect.objectContaining({ itemId: 'y' }) })
    expect(afterUnit(steps, { step: 2, itemId: 'y', exerciseRef: 'y', setNo: 2 }, [log('y', 1), log('y', 2)]).next).toBeNull()
  })
  it('rests between sets, then the rest after the exercise before the next one', () => {
    const two = [ex('p', { restSec: 45, restAfterSec: 120 }), ex('q')]
    expect(afterUnit(two, { step: 0, itemId: 'p', exerciseRef: 'p', setNo: 1 }, [log('p', 1)]).rest).toBe(45)
    expect(afterUnit(two, { step: 0, itemId: 'p', exerciseRef: 'p', setNo: 2 }, [log('p', 1), log('p', 2)])).toEqual({
      next: { step: 1, unit: expect.objectContaining({ itemId: 'q', setNo: 1 }) },
      rest: 120,
    })
  })
  it('skips the last rest when the rest after is 0, and defaults it to the set rest', () => {
    const skip = [ex('p', { restAfterSec: 0 }), ex('q')]
    expect(afterUnit(skip, { step: 0, itemId: 'p', exerciseRef: 'p', setNo: 2 }, [log('p', 1), log('p', 2)]).rest).toBe(0)
    const plain = [ex('p'), ex('q')]
    expect(afterUnit(plain, { step: 0, itemId: 'p', exerciseRef: 'p', setNo: 2 }, [log('p', 1), log('p', 2)]).rest).toBe(60)
  })
})

describe('timed warm-up', () => {
  const warm: WorkoutItem = { id: 'w', kind: 'warmup', exerciseRef: '', label: 'Row', sets: 1, reps: '', restSec: 0, workSec: 300 }
  const plain: WorkoutItem = { ...warm, id: 'p', workSec: undefined }
  const s2 = [warm, ex('x')]
  it('is a unit with its time until it is logged; untimed ones are not', () => {
    expect(firstUnit(s2, 0, [])).toMatchObject({ step: 0, itemId: 'w', exerciseRef: 'warmup', setNo: 1, workSec: 300 })
    expect(firstUnit(s2, 0, [log('w', 1)])).toBeNull()
    expect(firstUnit([plain], 0, [])).toBeNull()
  })
  it('moves straight on to the first exercise when it ends', () => {
    expect(afterUnit(s2, { step: 0, itemId: 'w', exerciseRef: 'warmup', setNo: 1, workSec: 300 }, [log('w', 1)])).toEqual({
      next: { step: 1, unit: expect.objectContaining({ itemId: 'x', setNo: 1 }) },
      rest: 0,
    })
  })
})
