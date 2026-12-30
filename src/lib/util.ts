export const uid = () => crypto.randomUUID()

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** 1 = Mon … 7 = Sun, like the reference app. */
export const isoWeekday = (d = new Date()) => ((d.getDay() + 6) % 7) + 1

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.ceil(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function cx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(' ')
}

export const WORK_SEC_PER_SET = 40
export const WARMUP_MIN = 5

type Timed = { kind: string; sets: number; restSec: number; restAfterSec?: number; workSec?: number; restBetweenSec?: number; children?: Timed[] }

/**
 * Rough session length: each set ~40 s of work (or its own work time) plus its rest (none after
 * the last set), warmups 5 min. A circuit: per round, every exercise's work and the short rests
 * between them; the long rest between rounds.
 */
export function estimateMinutes(items: Timed[]): number {
  const work = (i: Timed) => i.workSec || WORK_SEC_PER_SET
  let sec = 0
  for (const i of items) {
    if (i.kind === 'warmup') sec += WARMUP_MIN * 60
    else if (i.kind === 'exercise' && i.sets > 0) sec += i.sets * work(i) + (i.sets - 1) * i.restSec + (i.restAfterSec ?? 60) // rest after it (default: 1 min to change station)
    else if (i.kind === 'circuit' && i.sets > 0 && i.children?.length) {
      const round = i.children.reduce((s, c) => s + work(c), 0) + (i.children.length - 1) * (i.restBetweenSec ?? 0)
      sec += i.sets * round + (i.sets - 1) * i.restSec + 60
    }
  }
  if (!sec) return 0
  return Math.max(5, Math.round(sec / 60 / 5) * 5)
}

export const weekdayLabel = (days: number[]) => (days.length === 7 ? 'Every day' : days.map((d) => WEEKDAYS[d - 1]).join(' · '))
