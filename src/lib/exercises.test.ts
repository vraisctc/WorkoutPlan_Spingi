import { describe, expect, it } from 'vitest'
import { hasDemo, searchExercises } from './exercises'
import type { Exercise } from './types'

const ex = (id: string, over: Partial<Exercise> = {}): Exercise => ({
  id, name: id, aliases: [], primary: ['Chest'], secondary: [], equipment: ['Barbell'], category: 'Strength', difficulty: '', frames: [], ...over,
})
const list = [ex('Bench Press A'), ex('Bench Press B', { gif: 'b.gif' }), ex('Bench Press C', { frames: ['c/0.jpg', 'c/1.jpg'] })]

describe('searchExercises', () => {
  it('lists exercises with a demo first', () => {
    expect(searchExercises(list, { q: '' }).map((e) => e.id)).toEqual(['Bench Press B', 'Bench Press C', 'Bench Press A'])
    expect(searchExercises(list, { q: 'bench' }).map((e) => e.id)).toEqual(['Bench Press B', 'Bench Press C', 'Bench Press A'])
  })

  it('keeps only exercises with a demo when asked', () => {
    expect(searchExercises(list, { q: '', demo: true }).map((e) => e.id)).toEqual(['Bench Press B', 'Bench Press C'])
  })

  it('counts video, GIF and photos as a demo', () => {
    expect([ex('a', { video: 'v.mp4' }), ex('b', { gif: 'g' }), ex('c', { frames: ['x'] }), ex('d')].map(hasDemo)).toEqual([true, true, true, false])
  })
})
