// Builds public/data/exercises.json from pinned upstream sources. Run: npm run data
import { writeFileSync } from 'node:fs'
import { mergeExercises, type Crosswalk, type FeExercise, type MkExercise } from './merge'

export const MOVEKIT_TAG = 'v1.0.20261229'
export const FREE_DB_SHA = 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1'

const MK = `https://raw.githubusercontent.com/movekit-dev/exercise-database/${MOVEKIT_TAG}/data`
const FE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${FREE_DB_SHA}/dist/exercises.json`

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return (await r.json()) as T
}

const [mk, cx, fe] = await Promise.all([
  get<{ exercises: MkExercise[] }>(`${MK}/exercises.json`),
  get<Crosswalk>(`${MK}/crosswalk-free-exercise-db.json`),
  get<FeExercise[]>(FE),
])

const exercises = mergeExercises(mk.exercises, fe, cx)
const payload = {
  version: `${MOVEKIT_TAG}+${FREE_DB_SHA.slice(0, 7)}`,
  mediaBase: `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@${FREE_DB_SHA}/exercises/`,
  credits: [
    'Exercise metadata by MoveKit (movekit.com), licensed CC BY 4.0.',
    'Exercise instructions and images from free-exercise-db (github.com/yuhonas/free-exercise-db), public domain (Unlicense).',
  ],
  exercises,
}
writeFileSync('public/data/exercises.json', JSON.stringify(payload))
const withMedia = exercises.filter((e) => e.frames.length).length
console.log(`Wrote ${exercises.length} exercises (${withMedia} animated).`)
