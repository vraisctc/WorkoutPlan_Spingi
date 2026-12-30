import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

type Detail = { instructions: string[]; pattern: string[]; mechanic: string | null; force: string | null }

const root = resolve(__dirname, '../..')
const read = <T>(p: string): T => JSON.parse(readFileSync(resolve(root, p), 'utf8')) as T

const details = read<Record<string, Detail>>('public/data/details.json')
const detailsIt = read<Record<string, Detail>>('public/data/details.it.json')
const stepsIt = read<Record<string, string>>('scripts/i18n/steps.it.json')

describe('Italian exercise steps', () => {
  it('has a non-empty Italian translation for every sentence in details.json', () => {
    const missing = new Set<string>()
    for (const d of Object.values(details)) {
      for (const s of d.instructions) {
        const t = stepsIt[s]
        if (typeof t !== 'string' || (s.trim() !== '' && t.trim() === '')) missing.add(s)
      }
    }
    expect([...missing]).toEqual([])
  })

  it('details.it.json has the same ids and step counts as details.json', () => {
    expect(Object.keys(detailsIt).sort()).toEqual(Object.keys(details).sort())
    for (const [id, d] of Object.entries(details)) {
      expect(detailsIt[id].instructions.length, id).toBe(d.instructions.length)
    }
  })

  it('details.it.json copies pattern, mechanic and force and uses the translations', () => {
    for (const [id, d] of Object.entries(details)) {
      const t = detailsIt[id]
      expect({ pattern: t.pattern, mechanic: t.mechanic, force: t.force }, id).toEqual({
        pattern: d.pattern,
        mechanic: d.mechanic,
        force: d.force,
      })
      expect(t.instructions, id).toEqual(d.instructions.map((s) => stepsIt[s]))
    }
  })
})
