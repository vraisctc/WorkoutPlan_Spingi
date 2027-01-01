import { describe, expect, it } from 'vitest'
import { estimateMinutes, formatSec, toMinSec, weekdayLabel } from './util'
import { ROW, rowAt } from '../components/WheelPicker'

describe('estimateMinutes', () => {
  it('is 0 for an empty workout', () => {
    expect(estimateMinutes([])).toBe(0)
    expect(estimateMinutes([{ kind: 'divider', sets: 0, restSec: 0 }])).toBe(0)
  })
  it('adds work, rest between sets and a station change, rounded to 5 min', () => {
    // 3 sets: 120 s work + 2 × 90 s rest + 60 s change = 360 s = 6 min → 5
    expect(estimateMinutes([{ kind: 'exercise', sets: 3, restSec: 90 }])).toBe(5)
    // 5 exercises like that + a warmup: 30 + 5 = 35 min
    const ex = Array.from({ length: 5 }, () => ({ kind: 'exercise', sets: 3, restSec: 90 }))
    expect(estimateMinutes([{ kind: 'warmup', sets: 1, restSec: 0 }, ...ex])).toBe(35)
  })
  it('never shows less than 5 minutes', () => {
    expect(estimateMinutes([{ kind: 'exercise', sets: 1, restSec: 0 }])).toBe(5)
  })
})

describe('weekdayLabel', () => {
  it('lists days or says every day', () => {
    expect(weekdayLabel([1, 3])).toBe('Mon · Wed')
    expect(weekdayLabel([1, 2, 3, 4, 5, 6, 7])).toBe('Every day')
  })
})

describe('formatSec', () => {
  it('reads like a person would say it', () => {
    expect(formatSec(0)).toBe('0s')
    expect(formatSec(45)).toBe('45s')
    expect(formatSec(90)).toBe('1:30')
    expect(formatSec(300)).toBe('5 min')
    expect(formatSec(605)).toBe('10:05')
    expect(formatSec(3900)).toBe('1 h 05')
  })
})

describe('time wheel', () => {
  it('splits seconds into the minute and 5-second wheels', () => {
    expect(toMinSec(0)).toEqual([0, 0])
    expect(toMinSec(90)).toEqual([1, 30])
    expect(toMinSec(300)).toEqual([5, 0])
    expect(toMinSec(47)).toEqual([0, 45])
    expect(toMinSec(58)).toEqual([1, 0])
    expect(toMinSec(99999)).toEqual([59, 55])
  })
  it('maps a scroll offset to the row under the band', () => {
    expect(rowAt(0, 12)).toBe(0)
    expect(rowAt(ROW * 3 + 10, 12)).toBe(3)
    expect(rowAt(ROW * 3 + 30, 12)).toBe(4)
    expect(rowAt(-40, 12)).toBe(0)
    expect(rowAt(ROW * 40, 12)).toBe(11)
  })
})

describe('estimateMinutes with a timed warm-up', () => {
  it('uses the warm-up time instead of 5 minutes', () => {
    const ex = Array.from({ length: 5 }, () => ({ kind: 'exercise', sets: 3, restSec: 90 }))
    expect(estimateMinutes([{ kind: 'warmup', sets: 1, restSec: 0, workSec: 600 }, ...ex])).toBe(40)
  })
})
