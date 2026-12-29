// Pure merge logic for the built-in exercise library (tested in merge.test.ts).
// MoveKit metadata (CC BY 4.0) + free-exercise-db instructions & images (Unlicense).

export interface MkExercise {
  id: string
  slug: string
  name: string
  aliases: string[]
  primaryMuscles: string[]
  secondaryMuscles: string[]
  equipment: string[]
  movementPattern: string[]
  difficulty: string
  mechanic: string | null
  forceType: string | null
}

export interface FeExercise {
  id: string
  name: string
  force: string | null
  level: string
  mechanic: string | null
  equipment: string | null
  primaryMuscles: string[]
  secondaryMuscles: string[]
  instructions: string[]
  category: string
  images: string[]
}

export interface Crosswalk {
  taxonomyMaps: { primaryMuscles: Record<string, string>; equipment: Record<string, string> }
  byMovekitSlug: Record<string, { legacyId: string; confidence: string }[]>
  byLegacyId: Record<string, { movekitSlug: string }>
}

export interface Exercise {
  id: string
  name: string
  aliases: string[]
  primary: string[]
  secondary: string[]
  equipment: string[]
  pattern: string[]
  category: string
  difficulty: string
  mechanic: string | null
  force: string | null
  instructions: string[]
  /** Image paths relative to the free-exercise-db `exercises/` folder. */
  frames: string[]
  /** Optional video (e.g. licensed MoveKit MP4 added later). */
  video?: string
}

const CONFIDENCE_RANK: Record<string, number> = { exact: 0, alias: 1, close: 2 }

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))]

export function mapList(values: (string | null)[], map: Record<string, string>): string[] {
  return uniq(values.map((v) => (v ? map[v.toLowerCase()] ?? titleCase(v) : '')))
}

export function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function feId(id: string): string {
  return 'fe-' + id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

const FE_CATEGORY: Record<string, string> = {
  strength: 'Strength',
  stretching: 'Mobility',
  plyometrics: 'Plyometric',
  cardio: 'Cardio',
  strongman: 'Strength',
  powerlifting: 'Strength',
  'olympic weightlifting': 'Strength',
}

function mkCategory(e: MkExercise): string {
  const p = e.movementPattern.map((x) => x.toLowerCase())
  if (p.some((x) => x.includes('mobility') || x.includes('stretch'))) return 'Mobility'
  if (p.some((x) => x.includes('plyo'))) return 'Plyometric'
  if (p.some((x) => x.includes('cardio') || x.includes('locomotion') || x.includes('conditioning'))) return 'Cardio'
  return 'Strength'
}

export function mergeExercises(mk: MkExercise[], fe: FeExercise[], cx: Crosswalk): Exercise[] {
  const feById = new Map(fe.map((e) => [e.id, e]))
  const usedLegacy = new Set<string>()
  const out: Exercise[] = []

  for (const m of mk) {
    const matches = (cx.byMovekitSlug[m.slug] ?? [])
      .filter((x) => feById.has(x.legacyId))
      .sort((a, b) => (CONFIDENCE_RANK[a.confidence] ?? 9) - (CONFIDENCE_RANK[b.confidence] ?? 9))
    matches.forEach((x) => usedLegacy.add(x.legacyId))
    const best = matches.map((x) => feById.get(x.legacyId)!).find((f) => f.images.length) ?? feById.get(matches[0]?.legacyId)
    out.push({
      id: m.slug,
      name: m.name,
      aliases: uniq([...m.aliases, ...matches.map((x) => feById.get(x.legacyId)!.name)]).filter((a) => a !== m.name),
      primary: m.primaryMuscles,
      secondary: m.secondaryMuscles,
      equipment: m.equipment,
      pattern: m.movementPattern,
      category: mkCategory(m),
      difficulty: m.difficulty,
      mechanic: m.mechanic,
      force: m.forceType,
      instructions: best?.instructions ?? [],
      frames: best?.images ?? [],
    })
  }

  // Legacy ids the crosswalk maps to a MoveKit slug are merged above, even if the slug's list missed them.
  for (const id of Object.keys(cx.byLegacyId)) usedLegacy.add(id)

  for (const f of fe) {
    if (usedLegacy.has(f.id)) continue
    out.push({
      id: feId(f.id),
      name: f.name,
      aliases: [],
      primary: mapList(f.primaryMuscles, cx.taxonomyMaps.primaryMuscles),
      secondary: mapList(f.secondaryMuscles, cx.taxonomyMaps.primaryMuscles),
      equipment: mapList([f.equipment], cx.taxonomyMaps.equipment),
      pattern: [],
      category: FE_CATEGORY[f.category] ?? 'Strength',
      difficulty: f.level,
      mechanic: f.mechanic,
      force: f.force,
      instructions: f.instructions,
      frames: f.images,
    })
  }

  return out.sort((a, b) => a.name.localeCompare(b.name))
}
