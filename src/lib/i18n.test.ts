import { describe, expect, it as test } from 'vitest'
import { en } from '../i18n/en'
import { it } from '../i18n/it'
import { format, translate, weekdayNames } from './i18n'

describe('dictionaries', () => {
  test('Italian has every English key, none empty', () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      const v = it[k]
      expect(v, k).toBeDefined()
      const parts = typeof v === 'string' ? [v] : [v.one, v.other]
      for (const p of parts) expect(p.trim().length, k).toBeGreaterThan(0)
    }
  })

  test('placeholders match between languages', () => {
    const holes = (m: unknown) => JSON.stringify(m).match(/\{\w+\}/g)?.sort().join() ?? ''
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(holes(it[k]), k).toBe(holes(en[k]))
  })
})

describe('format', () => {
  test('fills placeholders and picks plural forms', () => {
    expect(translate('en')('workout.exercises', { n: 1 })).toBe('1 exercise')
    expect(translate('en')('workout.exercises', { n: 3 })).toBe('3 exercises')
    expect(translate('it')('workout.exercises', { n: 1 })).toBe('1 esercizio')
    expect(translate('it')('workout.exercises', { n: 12 })).toBe('12 esercizi')
    expect(format('en', 'Hi {name}', { name: 'Enri' })).toBe('Hi Enri')
  })

  test('weekday names start on Monday', () => {
    expect(weekdayNames('en')[0]).toBe('Mon')
    expect(weekdayNames('it')[0].toLowerCase()).toBe('lun')
  })
})
