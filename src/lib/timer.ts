// Rest timer math. Stores an absolute end time so the countdown stays right
// when iOS suspends the page (screen locked, app switched).

export interface TimerState {
  endsAt: number // epoch ms
  total: number // seconds
}

export const startTimer = (seconds: number, now = Date.now()): TimerState => ({
  endsAt: now + seconds * 1000,
  total: seconds,
})

export const remainingSec = (t: TimerState, now = Date.now()) => Math.max(0, (t.endsAt - now) / 1000)

export const addTime = (t: TimerState, seconds: number, now = Date.now()): TimerState => {
  const left = remainingSec(t, now)
  return { endsAt: now + (left + seconds) * 1000, total: Math.max(t.total, left + seconds) }
}

export const progress = (t: TimerState, now = Date.now()) =>
  t.total <= 0 ? 1 : 1 - remainingSec(t, now) / t.total
