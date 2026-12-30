// Builds public/data/details.it.json: same shape as details.json, with each
// instruction sentence replaced by its Italian translation from
// scripts/i18n/steps.it.json. pattern / mechanic / force are copied unchanged.
// Sentences missing from the map stay English and are listed below.
// Usage: node scripts/build-details-it.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'))

const details = read('public/data/details.json')
const it = read('scripts/i18n/steps.it.json')

const missing = new Set()
const out = {}
let steps = 0
for (const [id, d] of Object.entries(details)) {
  out[id] = {
    ...d,
    instructions: (d.instructions ?? []).map((s) => {
      steps++
      if (Object.hasOwn(it, s)) return it[s]
      missing.add(s)
      return s
    }),
  }
}

writeFileSync(resolve(root, 'public/data/details.it.json'), JSON.stringify(out))

console.log(`${Object.keys(out).length} exercises, ${steps} steps -> public/data/details.it.json`)
console.log(`${missing.size} missing translation${missing.size === 1 ? '' : 's'}`)
for (const s of missing) console.log(`  - ${s}`)
