// Builds the exercise library from pinned upstream sources. Run: npm run data
//   public/data/exercises.json  list payload (search, filters, thumbnails, media paths)
//   public/data/details.json    instructions + extra facts, loaded when a detail page opens
//   public/thumbs/<id>.webp     160 px static thumbnails (cached; existing files are reused)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { TWINS } from './data/twins'
import { fillGaps, mergeExercises, mergeGifs, type Crosswalk, type Exercise, type FeExercise, type GifExercise, type MkExercise } from './merge'

export const MOVEKIT_TAG = 'v1.0.20261229'
export const FREE_DB_SHA = 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1'
export const GIF_DB_TAG = 'v1.1.0'

const MK = `https://raw.githubusercontent.com/movekit-dev/exercise-database/${MOVEKIT_TAG}/data`
const FE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${FREE_DB_SHA}/dist/exercises.json`
const MEDIA_BASE = `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@${FREE_DB_SHA}/exercises/`
const GIF_BASE = `https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@${GIF_DB_TAG}/`
const THUMB_DIR = 'public/thumbs'
const THUMB_PX = 160

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return (await r.json()) as T
}

const [mk, cx, fe, gifDb] = await Promise.all([
  get<{ exercises: MkExercise[] }>(`${MK}/exercises.json`),
  get<Crosswalk>(`${MK}/crosswalk-free-exercise-db.json`),
  get<FeExercise[]>(FE),
  get<{ exercises: GifExercise[] }>(`${GIF_BASE}api/en/exercises.json`),
])

const base = mergeExercises(mk.exercises, fe, cx)
const withGifs = mergeGifs(base, gifDb.exercises, 0.75)
const report = withGifs.report
// Steps written for this app where no source has any (their Italian is in scripts/i18n/steps.it.json).
const written = JSON.parse(readFileSync('scripts/data/written-steps.json', 'utf8')) as Record<string, string[]>
const { exercises, report: gaps } = fillGaps(withGifs.exercises, TWINS, written)
if (gaps.unknown.length) throw new Error(`Unknown exercise ids in twins.ts / written-steps.json: ${gaps.unknown.join(', ')}`)

// ───────── Thumbnails ─────────
mkdirSync(THUMB_DIR, { recursive: true })
const thumbSource = (e: Exercise) => (e.gif ? GIF_BASE + e.gif : e.frames[0] ? MEDIA_BASE + e.frames[0] : null)

async function makeThumb(e: Exercise): Promise<boolean> {
  const out = `${THUMB_DIR}/${e.id}.webp`
  if (existsSync(out)) return true
  const src = thumbSource(e)
  if (!src) return false
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(src)
      if (!r.ok) throw new Error(String(r.status))
      await sharp(Buffer.from(await r.arrayBuffer()), { pages: 1 })
        .resize(THUMB_PX, THUMB_PX, { fit: 'contain', background: '#ffffff' })
        .flatten({ background: '#ffffff' })
        .webp({ quality: 68 })
        .toFile(out)
      return true
    } catch (err) {
      if (attempt === 2) console.warn(`thumb failed ${e.id}: ${(err as Error).message}`)
    }
  }
  return false
}

let done = 0
const queue = [...exercises]
await Promise.all(
  Array.from({ length: 12 }, async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      if (await makeThumb(e)) e.thumb = `/thumbs/${e.id}.webp`
      if (++done % 200 === 0) console.log(`thumbnails ${done}/${exercises.length}`)
    }
  }),
)

// ───────── Payloads ─────────
const list = exercises.map(({ instructions: _i, pattern: _p, mechanic: _m, force: _f, ...rest }) => rest)
const details = Object.fromEntries(
  exercises.map((e) => [e.id, { instructions: e.instructions, pattern: e.pattern, mechanic: e.mechanic, force: e.force }]),
)

writeFileSync(
  'public/data/exercises.json',
  JSON.stringify({
    version: `${MOVEKIT_TAG}+${FREE_DB_SHA.slice(0, 7)}+gifs-${GIF_DB_TAG}`,
    mediaBase: MEDIA_BASE,
    gifBase: GIF_BASE,
    credits: [
      'Exercise metadata by MoveKit (movekit.com), licensed CC BY 4.0.',
      'Exercise instructions and photos from free-exercise-db (github.com/yuhonas/free-exercise-db), public domain (Unlicense).',
      'Animations from ExerciseGymGifsDB (github.com/JahelCuadrado/ExerciseGymGifsDB). The GIFs belong to their respective authors.',
    ],
    exercises: list,
  }),
)
writeFileSync('public/data/details.json', JSON.stringify(details))

const gifs = exercises.filter((e) => e.gif).length
const photos = exercises.filter((e) => !e.gif && e.frames.length).length
console.log(
  `Wrote ${exercises.length} exercises: ${gifs} GIF (${report.matched} matched, ${report.added} added), ${photos} photo-only, ` +
    `${exercises.filter((e) => e.thumb).length} thumbnails.\n` +
    `Gaps: ${gaps.twinMedia} demos and ${gaps.twinSteps} step lists from twins, ${gaps.written} written step lists; ` +
    `${exercises.filter((e) => !e.instructions.length).length} still without steps, ` +
    `${exercises.filter((e) => !e.gif && !e.video && !e.frames.length).length} without a demo.`,
)
