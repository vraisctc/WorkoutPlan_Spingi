import type { CustomExercise, Exercise, ExerciseDetails } from './types'

export interface Library {
  version: string
  mediaBase: string
  gifBase: string
  credits: string[]
  exercises: Exercise[]
}

let libCache: Promise<Library> | null = null
const detailCache: Partial<Record<'en' | 'it', Promise<Record<string, ExerciseDetails>>>> = {}

const getJson = <T,>(url: string, what: string) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Could not load the ${what}`)
    return r.json() as Promise<T>
  })

/** The searchable list (precached by the service worker, so instant after the first visit). */
export function loadLibrary(): Promise<Library> {
  libCache ??= getJson<Library>('/data/exercises.json', 'exercise library').catch((e) => {
    libCache = null
    throw e
  })
  return libCache
}

/**
 * Instructions and extra facts, only needed on detail pages. Italian overlays the machine-translated
 * steps on the English file; anything missing (or the whole file, if absent) stays English.
 */
export function loadDetails(lang: 'en' | 'it' = 'en'): Promise<Record<string, ExerciseDetails>> {
  type D = Record<string, ExerciseDetails>
  detailCache[lang] ??= (
    lang === 'en'
      ? getJson<D>('/data/details.json', 'exercise details')
      : Promise.all([loadDetails('en'), getJson<D>('/data/details.it.json', 'Italian steps').catch(() => ({}) as D)]).then(([base, it]) => ({ ...base, ...it }))
  ).catch((e) => {
    delete detailCache[lang]
    throw e
  })
  return detailCache[lang]!
}

export const CUSTOM_PREFIX = 'custom:'

export function customToExercise(c: CustomExercise): Exercise {
  return {
    id: CUSTOM_PREFIX + c.id,
    name: c.name,
    aliases: [],
    primary: c.primary,
    secondary: [],
    equipment: c.equipment,
    category: 'Custom',
    difficulty: '',
    frames: [],
    video: c.videoUrl ?? undefined,
  }
}

export const hasMotion = (e: Exercise) => !!(e.gif || e.video || e.frames.length > 1)
/** Any demo at all: video, GIF or photos. */
export const hasDemo = (e: Exercise) => !!(e.gif || e.video || e.frames.length)

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]+/g, ' ')

export interface Filters {
  q: string
  muscle?: string
  equipment?: string
  /** Only exercises with a demo. */
  demo?: boolean
  /** Translated labels for muscles/equipment, so "petto" finds chest exercises. */
  term?: (value: string) => string
}

/** Token match over name, aliases, muscles and equipment; name hits rank first, then animated ones. */
export function searchExercises(list: Exercise[], f: Filters): Exercise[] {
  const tokens = norm(f.q).split(' ').filter(Boolean)
  const scored: [number, Exercise][] = []
  for (const e of list) {
    if (f.muscle && !e.primary.includes(f.muscle) && !e.secondary.includes(f.muscle)) continue
    if (f.equipment && !e.equipment.includes(f.equipment)) continue
    if (f.demo && !hasDemo(e)) continue
    let score = 0
    if (tokens.length) {
      const name = norm(e.name)
      const tags = [...e.primary, ...e.equipment]
      const rest = norm([...e.aliases, ...tags, ...(f.term ? tags.map(f.term) : [])].join(' '))
      let ok = true
      for (const t of tokens) {
        if (name.includes(t)) score += name.startsWith(t) ? 3 : 2
        else if (rest.includes(t)) score += 1
        else ok = false
      }
      if (!ok) continue
    }
    if (e.category === 'Custom') score += 2
    if (e.gif || e.video) score += 1
    else if (e.frames.length) score += 0.5
    if (f.muscle && e.primary.includes(f.muscle)) score += 0.5
    scored.push([score, e])
  }
  return scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1])
}

export function facets(list: Exercise[]) {
  const count = (pick: (e: Exercise) => string[]) => {
    const m = new Map<string, number>()
    list.forEach((e) => pick(e).forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)))
    return [...m.keys()].sort((a, b) => a.localeCompare(b))
  }
  return { muscles: count((e) => e.primary), equipment: count((e) => e.equipment) }
}
