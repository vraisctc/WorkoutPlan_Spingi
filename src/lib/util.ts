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
