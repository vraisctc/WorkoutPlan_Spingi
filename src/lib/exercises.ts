import type { CustomExercise, Exercise, ExerciseDetails } from './types'

export interface Library {
  version: string
  mediaBase: string
  gifBase: string
  credits: string[]
  exercises: Exercise[]
}

let libCache: Promise<Library> | null = null
let detailCache: Promise<Record<string, ExerciseDetails>> | null = null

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

/** Instructions and extra facts, only needed on detail pages. */
export function loadDetails(): Promise<Record<string, ExerciseDetails>> {
  detailCache ??= getJson<Record<string, ExerciseDetails>>('/data/details.json', 'exercise details').catch((e) => {
    detailCache = null
    throw e
  })
  return detailCache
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

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]+/g, ' ')

export interface Filters {
  q: string
  muscle?: string
  equipment?: string
}

/** Token match over name, aliases, muscles and equipment; name hits rank first, then animated ones. */
export function searchExercises(list: Exercise[], f: Filters): Exercise[] {
  const tokens = norm(f.q).split(' ').filter(Boolean)
  const scored: [number, Exercise][] = []
  for (const e of list) {
    if (f.muscle && !e.primary.includes(f.muscle) && !e.secondary.includes(f.muscle)) continue
    if (f.equipment && !e.equipment.includes(f.equipment)) continue
    let score = 0
    if (tokens.length) {
      const name = norm(e.name)
      const rest = norm([...e.aliases, ...e.primary, ...e.equipment].join(' '))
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
