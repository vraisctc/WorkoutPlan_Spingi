// Extracts every unique how-to sentence from public/data/details.json into
// scripts/i18n/steps.en.json (sorted array). steps.it.json maps these to Italian.
// Usage: node scripts/i18n/extract-steps.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')

const details = JSON.parse(readFileSync(resolve(root, 'public/data/details.json'), 'utf8'))

const unique = new Set()
let total = 0
for (const d of Object.values(details)) {
  for (const s of d.instructions ?? []) {
    total++
    unique.add(s)
  }
}

const sorted = [...unique].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
writeFileSync(resolve(here, 'steps.en.json'), JSON.stringify(sorted, null, 2) + '\n')

const chars = sorted.reduce((n, s) => n + s.length, 0)
console.log(`${total} sentences, ${sorted.length} unique (${chars} chars) -> scripts/i18n/steps.en.json`)
