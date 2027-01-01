import { describe, expect, it } from 'vitest'
import { feId, fillGaps, jaccard, mergeExercises, mergeGifs, nameTokens, type Crosswalk, type Exercise, type FeExercise, type MkExercise } from './merge'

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

describe('mergeGifs', () => {
  const lib = mergeExercises(mk, fe, cx)
  const gifs = [
    { id: 'pectorals/barbell-bench-press', slug: 'barbell-bench-press', name: 'Barbell Bench Press', muscle: 'pectorals', bodyPart: 'chest', equipment: 'barbell', category: 'strength', secondaryMuscles: ['triceps'], instructions: ['Template.'], file: 'pectorals/barbell-bench-press.gif' },
    { id: 'abductors/lever-seated-hip-abduction', slug: 'lever-seated-hip-abduction', name: 'Lever Seated Hip Abduction', muscle: 'abductors', bodyPart: 'legs', equipment: 'lever', category: 'strength', secondaryMuscles: [], instructions: ['Adjust the machine.'], file: 'abductors/lever-seated-hip-abduction.gif' },
    { id: 'pectorals/smith-bench-press', slug: 'smith-bench-press', name: 'Smith Bench Press', muscle: 'pectorals', bodyPart: 'chest', equipment: 'smith', category: 'strength', secondaryMuscles: [], instructions: [], file: 'pectorals/smith-bench-press.gif' },
  ]
  const { exercises, report } = mergeGifs(lib, gifs, 0.75)
  const byId = Object.fromEntries(exercises.map((e) => [e.id, e]))

  it('attaches a GIF to a matching exercise and keeps its real instructions', () => {
    expect(byId['barbell-bench-press'].gif).toBe('pectorals/barbell-bench-press.gif')
    expect(byId['barbell-bench-press'].instructions).toEqual(['Lie down.'])
  })

  it('adds unmatched GIFs as new exercises in our taxonomy', () => {
    const hip = byId['gif-abductors-lever-seated-hip-abduction']
    expect(hip.equipment).toEqual(['Machine'])
    expect(hip.primary).toEqual(['Glutes'])
    expect(byId['gif-pectorals-smith-bench-press'].equipment).toEqual(['Smith Machine'])
    expect(report).toEqual({ matched: 1, added: 2 })
  })

  it('does not match across incompatible equipment', () => {
    expect(byId['gif-pectorals-smith-bench-press']).toBeDefined()
  })

  it('normalises names across sources', () => {
    expect(jaccard(nameTokens('Lever Seated Hip Abduction'), nameTokens('Machine Seated Hip Abductions'))).toBe(1)
    expect([...nameTokens('Lat Pulldown (wide)')]).toEqual(['lat', 'pull', 'down'])
  })
})

describe('fillGaps', () => {
  const ex = (id: string, over: Partial<Exercise> = {}): Exercise => ({
    id, name: id, aliases: [], primary: [], secondary: [], equipment: [], pattern: [], category: 'Strength', difficulty: '',
    mechanic: null, force: null, instructions: [], frames: [], ...over,
  })
  const lib = [
    ex('full', { gif: 'a.gif', frames: ['f/0.jpg'], instructions: ['Twin step.'] }),
    ex('bare'),
    ex('has-steps', { instructions: ['Own step.'] }),
    ex('has-media', { gif: 'own.gif' }),
    ex('lonely'),
  ]
  const { exercises, report } = fillGaps(
    lib,
    { bare: 'full', 'has-steps': 'full', 'has-media': 'full', ghost: 'full' },
    { lonely: ['Written step.'], bare: ['Not used.'], 'has-steps': ['Not used.'], nope: ['x'] },
  )
  const byId = Object.fromEntries(exercises.map((e) => [e.id, e]))

  it('borrows only what is missing from the twin', () => {
    expect(byId.bare).toMatchObject({ gif: 'a.gif', frames: ['f/0.jpg'], instructions: ['Twin step.'] })
    expect(byId['has-steps']).toMatchObject({ gif: 'a.gif', instructions: ['Own step.'] })
    expect(byId['has-media']).toMatchObject({ gif: 'own.gif', frames: [], instructions: ['Twin step.'] })
  })

  it('uses written steps only where there are still none', () => {
    expect(byId.lonely.instructions).toEqual(['Written step.'])
    expect(byId.lonely.gif).toBeUndefined()
  })

  it('reports counts and unknown ids', () => {
    expect(report).toEqual({ twinMedia: 2, twinSteps: 2, written: 1, unknown: ['ghost', 'nope'] })
  })
})
