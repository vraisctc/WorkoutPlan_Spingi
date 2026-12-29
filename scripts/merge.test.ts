import { describe, expect, it } from 'vitest'
import { feId, mergeExercises, type Crosswalk, type FeExercise, type MkExercise } from './merge'

const mk: MkExercise[] = [
  { id: '19', slug: 'barbell-bench-press', name: 'Barbell Bench Press', aliases: ['Bench Press'], primaryMuscles: ['Chest'], secondaryMuscles: ['Triceps'], equipment: ['Barbell', 'Bench'], movementPattern: ['Horizontal Push'], difficulty: 'intermediate', mechanic: 'compound', forceType: 'push' },
  { id: '20', slug: 'cat-cow', name: 'Cat Cow', aliases: [], primaryMuscles: ['Lower Back'], secondaryMuscles: [], equipment: ['Bodyweight'], movementPattern: ['Mobility'], difficulty: 'beginner', mechanic: null, forceType: 'other' },
]
const fe: FeExercise[] = [
  { id: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Barbell Bench Press - Medium Grip', force: 'push', level: 'beginner', mechanic: 'compound', equipment: 'barbell', primaryMuscles: ['chest'], secondaryMuscles: [], instructions: ['Lie down.'], category: 'strength', images: ['B/0.jpg', 'B/1.jpg'] },
  { id: 'Bench_Close', name: 'Close Bench', force: 'push', level: 'beginner', mechanic: 'compound', equipment: 'barbell', primaryMuscles: ['chest'], secondaryMuscles: [], instructions: ['x'], category: 'strength', images: [] },
  { id: 'Ab_Roller', name: 'Ab Roller', force: 'pull', level: 'intermediate', mechanic: 'compound', equipment: 'other', primaryMuscles: ['abdominals'], secondaryMuscles: ['lats'], instructions: ['Roll.'], category: 'strength', images: ['A/0.jpg', 'A/1.jpg'] },
]
const cx: Crosswalk = {
  taxonomyMaps: { primaryMuscles: { abdominals: 'Core', lats: 'Back', chest: 'Chest' }, equipment: { barbell: 'Barbell' } },
  byMovekitSlug: {
    'barbell-bench-press': [
      { legacyId: 'Bench_Close', confidence: 'close' },
      { legacyId: 'Barbell_Bench_Press_-_Medium_Grip', confidence: 'exact' },
    ],
  },
  byLegacyId: { Bench_Close: { movekitSlug: 'barbell-bench-press' }, 'Barbell_Bench_Press_-_Medium_Grip': { movekitSlug: 'barbell-bench-press' } },
}

describe('mergeExercises', () => {
  const out = mergeExercises(mk, fe, cx)
  const byId = Object.fromEntries(out.map((e) => [e.id, e]))

  it('keeps every MoveKit exercise and adds unmatched free-exercise-db ones', () => {
    expect(out.map((e) => e.id).sort()).toEqual(['barbell-bench-press', 'cat-cow', 'fe-ab-roller'])
  })

  it('takes instructions and frames from the best matched source', () => {
    expect(byId['barbell-bench-press'].frames).toEqual(['B/0.jpg', 'B/1.jpg'])
    expect(byId['barbell-bench-press'].instructions).toEqual(['Lie down.'])
    expect(byId['barbell-bench-press'].aliases).toContain('Close Bench')
  })

  it('leaves unmatched MoveKit exercises without media', () => {
    expect(byId['cat-cow'].frames).toEqual([])
    expect(byId['cat-cow'].category).toBe('Mobility')
  })

  it('maps free-exercise-db taxonomy onto MoveKit names', () => {
    expect(byId['fe-ab-roller'].primary).toEqual(['Core'])
    expect(byId['fe-ab-roller'].secondary).toEqual(['Back'])
    expect(byId['fe-ab-roller'].equipment).toEqual(['Other'])
  })

  it('builds stable slug ids', () => {
    expect(feId('3_4_Sit-Up')).toBe('fe-3-4-sit-up')
  })
})
