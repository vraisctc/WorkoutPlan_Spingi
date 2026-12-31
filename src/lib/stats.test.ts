import { describe, expect, it } from 'vitest'
import { totalVolume, workoutTime } from './stats'
import type { SetLog, WorkoutItem } from './types'

const log = (itemId: string, weight: number, reps: number, unit: 'kg' | 'lb' = 'kg', exerciseRef = itemId): SetLog => ({
  id: itemId + weight + reps,
  sessionId: 's',
  itemId,
  exerciseRef,
  setNo: 1,
  reps,
  weight,
  unit,
  doneAt: '',
})
const item = (id: string, extra: Partial<WorkoutItem> = {}): WorkoutItem => ({ id, kind: 'exercise', exerciseRef: id, sets: 3, reps: '10', restSec: 60, ...extra })

describe('totalVolume', () => {
  it('adds weight × reps', () => {
    expect(totalVolume([log('a', 100, 5), log('a', 80, 10)], [item('a')], 'kg')).toBe(1300)
  })
  it('leaves out timed sets (reps hold seconds), warmups and bodyweight', () => {
    const items = [item('a'), item('t', { workSec: 40 }), { ...item('c', { kind: 'circuit' }), children: [item('ct', { workSec: 30 })] }]
    expect(totalVolume([log('a', 50, 10), log('t', 20, 40), log('ct', 10, 30), log('w', 0, 0, 'kg', 'warmup'), log('a', 0, 12)], items, 'kg')).toBe(500)
  })
  it('converts between kg and lb', () => {
    expect(totalVolume([log('a', 100, 1, 'lb')], [item('a')], 'kg')).toBe(45)
    expect(totalVolume([log('a', 100, 1, 'kg')], [item('a')], 'lb')).toBe(220)
  })
})

describe('workoutTime', () => {
  it('shows minutes, then hours and minutes', () => {
    expect(workoutTime(42 * 60000)).toEqual({ value: '42', unit: 'min' })
    expect(workoutTime(65 * 60000)).toEqual({ value: '1 h 05', unit: '' })
  })
})
