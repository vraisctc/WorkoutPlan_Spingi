import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { en, type Dict, type Key, type Msg } from '../i18n/en'
import { it } from '../i18n/it'
import { TAXONOMY_IT } from '../i18n/taxonomy'

export type Lang = 'en' | 'it'
export const LANGS: Lang[] = ['en', 'it']
const DICTS: Record<Lang, Dict> = { en, it }
const STORAGE_KEY = 'lang'

/** Saved choice, else the phone's language (Italian phones get Italian). */
export function detectLang(): Lang {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  if (saved === 'en' || saved === 'it') return saved
  const nav = typeof navigator !== 'undefined' ? navigator.language : 'en'
  return nav?.toLowerCase().startsWith('it') ? 'it' : 'en'
}

export type Vars = Record<string, string | number>
export type T = (key: Key, vars?: Vars) => string

/** Pure formatter, also used by tests: placeholders, plus one/other forms picked by `n`. */
export function format(lang: Lang, msg: Msg, vars: Vars = {}): string {
  const text = typeof msg === 'string' ? msg : new Intl.PluralRules(lang).select(Number(vars.n ?? 0)) === 'one' ? msg.one : msg.other
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? (typeof vars[k] === 'number' ? (vars[k] as number).toLocaleString(lang) : String(vars[k])) : m))
}

export const translate = (lang: Lang): T => (key, vars) => format(lang, DICTS[lang][key] ?? en[key], vars)

/** Library values (muscles, equipment, movement types) keep English keys; this only changes the label. */
export const termFor = (lang: Lang) => (value: string) => (lang === 'it' ? (TAXONOMY_IT[value] ?? value) : value)

/** Weekday names, Monday first, from the platform (lun, mar… / Mon, Tue…). */
export function weekdayNames(lang: Lang, width: 'short' | 'long' = 'short'): string[] {
  const f = new Intl.DateTimeFormat(lang, { weekday: width })
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, i) => {
    const s = f.format(new Date(2024, 0, 1 + i)).replace('.', '')
    return s.charAt(0).toUpperCase() + s.slice(1)
  })
}

interface Ctx {
  lang: Lang
  setLang: (l: Lang) => void
  t: T
  term: (value: string) => string
  days: string[]
  /** "Mon · Thu", "Every day", or "Any day" for none. */
  dayLabel: (weekdays: number[]) => string
}

const I18nCtx = createContext<Ctx | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang)
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(STORAGE_KEY, l)
    setLangState(l)
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo<Ctx>(() => {
    const t = translate(lang)
    const days = weekdayNames(lang)
    return {
      lang,
      setLang,
      t,
      term: termFor(lang),
      days,
      dayLabel: (w) => (w.length === 7 ? t('workout.everyDay') : w.length ? w.map((d) => days[d - 1]).join(' · ') : t('workout.anyDay')),
    }
  }, [lang, setLang])
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>
}

export function useI18n(): Ctx {
  const c = useContext(I18nCtx)
  if (!c) throw new Error('useI18n outside I18nProvider')
  return c
}

export const useT = () => useI18n().t
