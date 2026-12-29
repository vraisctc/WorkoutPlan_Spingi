import { describe, expect, it } from 'vitest'
import { addTime, progress, remainingSec, startTimer } from './timer'

describe('rest timer', () => {
  const t0 = 1_000_000
  it('counts down from an absolute end time', () => {
    const t = startTimer(90, t0)
    expect(remainingSec(t, t0)).toBe(90)
    expect(remainingSec(t, t0 + 30_000)).toBe(60)
    expect(remainingSec(t, t0 + 999_000)).toBe(0)
  })
  it('adds time to what is left, even after a pause in rendering', () => {
    const t = addTime(startTimer(60, t0), 15, t0 + 50_000)
    expect(remainingSec(t, t0 + 50_000)).toBe(25)
    expect(t.total).toBe(60)
  })
  it('grows the total when extended past it', () => {
    const t = addTime(startTimer(10, t0), 15, t0)
    expect(t.total).toBe(25)
    expect(progress(t, t0)).toBe(0)
  })
})
