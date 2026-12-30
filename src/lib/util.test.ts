import { describe, expect, it } from 'vitest'
import { estimateMinutes, weekdayLabel } from './util'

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
