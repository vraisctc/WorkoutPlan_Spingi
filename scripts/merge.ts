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
  /** Animated GIF path relative to the GIF source base URL. */
  gif?: string
  /** Static list thumbnail, `/thumbs/<id>.webp`, when generated. */
  thumb?: string
  /** Optional video (e.g. licensed MoveKit MP4 added later). */
  video?: string
}

// ───────── Animated GIF source (ExerciseGymGifsDB) ─────────

export interface GifExercise {
  id: string // "biceps/barbell-curl"
  slug: string
  name: string
  muscle: string
  bodyPart: string
  equipment: string
  category: string
  secondaryMuscles: string[]
  instructions: string[]
  file: string // "biceps/barbell-curl.gif"
}

export const GIF_MUSCLE: Record<string, string> = {
  abductors: 'Glutes',
  abs: 'Core',
  adductors: 'Adductors',
  biceps: 'Biceps',
  calves: 'Calves',
  cardio: 'Core',
  delts: 'Shoulders',
  forearms: 'Forearms',
  glutes: 'Glutes',
  hamstrings: 'Hamstrings',
  lats: 'Back',
  'levator-scapulae': 'Neck',
  pectorals: 'Chest',
  quads: 'Quadriceps',
  'serratus-anterior': 'Core',
  spine: 'Lower Back',
  traps: 'Trapezius',
  triceps: 'Triceps',
  'upper-back': 'Back',
}

export const GIF_EQUIPMENT: Record<string, string> = {
  lever: 'Machine',
  machine: 'Machine',
  smith: 'Smith Machine',
  cable: 'Cable Machine',
  band: 'Band',
  bodyweight: 'Bodyweight',
  barbell: 'Barbell',
  'ez-bar': 'Barbell',
  dumbbell: 'Dumbbell',
  kettlebell: 'Kettlebell',
  sled: 'Sled',
  other: 'Other',
}

const GIF_CATEGORY: Record<string, string> = { strength: 'Strength', stretching: 'Mobility', cardio: 'Cardio', plyometrics: 'Plyometric' }

/** Words that name the same thing across sources. */
const SYNONYM: Record<string, string> = {
  lever: 'machine',
  db: 'dumbbell',
  dumbbells: 'dumbbell',
  bb: 'barbell',
  ez: 'barbell',
  pulldown: 'pull-down',
  pushdown: 'push-down',
  situp: 'sit-up',
  pushup: 'push-up',
  pullup: 'pull-up',
  chinup: 'chin-up',
  alternating: 'alternate',
  flye: 'fly',
  flyes: 'fly',
  flys: 'fly',
  bicep: 'biceps',
  tricep: 'triceps',
}
const STOP = new Set(['the', 'a', 'an', 'with', 'on', 'and', 'to', 'of', 'in', 'version', 'v'])

/** Normalised token set: lowercase, brackets dropped, synonyms folded, plural "s" trimmed. */
export function nameTokens(name: string): Set<string> {
  const words = name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9-]+/g, ' ')
    .split(/\s+/)
    .flatMap((w) => (SYNONYM[w] ?? w).split(/(?<=^(?:pull|push|sit|chin))-/))
    .map((w) => SYNONYM[w] ?? w)
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
  return new Set(words.filter((w) => w && !STOP.has(w)))
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0
  a.forEach((x) => b.has(x) && inter++)
  return inter / (a.size + b.size - inter || 1)
}

const equipmentCompatible = (a: string[], b: string[]) =>
  !a.length || !b.length || a.some((x) => b.includes(x)) || (a.includes('Machine') && b.includes('Smith Machine'))

export const gifId = (g: GifExercise) => 'gif-' + g.id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()

export interface GifMergeReport {
  matched: number
  added: number
}

/**
 * Attach a GIF to library exercises it matches (keeping their real instructions),
 * and add unmatched GIFs as new exercises. Each GIF and each exercise is used at most once,
 * best scores first.
 */
export function mergeGifs(lib: Exercise[], gifs: GifExercise[], minScore = 0.8): { exercises: Exercise[]; report: GifMergeReport } {
  const libTokens = lib.map((e) => [nameTokens(e.name), ...e.aliases.map(nameTokens)])
  const pairs: [number, number, number][] = [] // score, libIndex, gifIndex
  gifs.forEach((g, gi) => {
    const t = nameTokens(g.name)
    const eq = [GIF_EQUIPMENT[g.equipment] ?? 'Other']
    lib.forEach((e, li) => {
      if (!equipmentCompatible(e.equipment, eq)) return
      const score = Math.max(...libTokens[li].map((x) => jaccard(t, x)))
      if (score >= minScore) pairs.push([score, li, gi])
    })
  })
  pairs.sort((a, b) => b[0] - a[0])
  const libUsed = new Map<number, number>()
  const gifUsed = new Set<number>()
  for (const [, li, gi] of pairs) {
    if (libUsed.has(li) || gifUsed.has(gi)) continue
    libUsed.set(li, gi)
    gifUsed.add(gi)
  }

  const exercises = lib.map((e, li) => {
    const gi = libUsed.get(li)
    if (gi == null) return e
    const g = gifs[gi]
    return { ...e, gif: g.file, aliases: e.aliases.includes(g.name) || e.name === g.name ? e.aliases : [...e.aliases, g.name] }
  })
  gifs.forEach((g, gi) => {
    if (gifUsed.has(gi)) return
    exercises.push({
      id: gifId(g),
      name: g.name,
      aliases: [],
      primary: [GIF_MUSCLE[g.muscle] ?? titleCase(g.muscle)],
      secondary: uniq(g.secondaryMuscles.map((m) => GIF_MUSCLE[m] ?? titleCase(m))),
      equipment: [GIF_EQUIPMENT[g.equipment] ?? 'Other'],
      pattern: [],
      category: GIF_CATEGORY[g.category] ?? 'Strength',
      difficulty: '',
      mechanic: null,
      force: null,
      instructions: g.instructions,
      frames: [],
      gif: g.file,
    })
  })
  exercises.sort((a, b) => a.name.localeCompare(b.name))
  return { exercises, report: { matched: libUsed.size, added: gifs.length - gifUsed.size } }
}

// ───────── Filling gaps (hand-checked twins, written steps) ─────────

export interface GapReport {
  twinMedia: number
  twinSteps: number
  written: number
  /** Ids in the twin map or the written steps that are not in the library (typo or removed upstream). */
  unknown: string[]
}

const hasMedia = (e: Exercise) => !!(e.gif || e.video || e.frames.length)

/**
 * Fill exercises that have no demo or no steps:
 * 1. from their twin (`twins`: exercise id → id of the same movement), borrowing only what is missing;
 * 2. then any still without steps from `written` (id → steps). Existing steps are never replaced.
 */
export function fillGaps(lib: Exercise[], twins: Record<string, string>, written: Record<string, string[]>): { exercises: Exercise[]; report: GapReport } {
  const byId = new Map(lib.map((e) => [e.id, e]))
  const report: GapReport = { twinMedia: 0, twinSteps: 0, written: 0, unknown: [] }
  for (const [id, twinId] of Object.entries(twins)) for (const x of [id, twinId]) if (!byId.has(x)) report.unknown.push(x)
  for (const id of Object.keys(written)) if (!byId.has(id)) report.unknown.push(id)

  const exercises = lib.map((e) => {
    let out = e
    const twin = byId.get(twins[e.id])
    if (twin) {
      if (!hasMedia(out) && hasMedia(twin)) {
        out = { ...out, gif: twin.gif, frames: twin.frames }
        report.twinMedia++
      }
      if (!out.instructions.length && twin.instructions.length) {
        out = { ...out, instructions: twin.instructions }
        report.twinSteps++
      }
    }
    if (!out.instructions.length && written[e.id]?.length) {
      out = { ...out, instructions: written[e.id] }
      report.written++
    }
    return out
  })
  return { exercises, report }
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
