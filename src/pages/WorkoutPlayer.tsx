import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, Page, Skeleton } from '../components/Page'
import { TimerBar, TimerDial, beep, tick, unlockAudio, wakeAudio } from '../components/RestTimer'
import { TimerModePicker } from '../components/TimerModePicker'
import { Sheet } from '../components/Sheet'
import { usePanelNav } from '../lib/panel'
import { haptic } from '../lib/haptics'
import { db } from '../lib/db'
import { useExerciseDetails, useExercises, useSetting, useUnit } from '../lib/hooks'
import { afterUnit, firstUnit } from '../lib/flow'
import { clearAlarm, disablePush, enablePush, pushState, setAlarm } from '../lib/push'
import { circuitCursor, expectedSets } from '../lib/workout'
import { useI18n } from '../lib/i18n'
import { deleteLog, getWorkout, recentLogs, saveLog, saveSession } from '../lib/repo'
import { addTime, remainingSec, startTimer, type Next, type TimerState, type Unit } from '../lib/timer'
import type { SetLog, TimerMode, Workout, WorkoutItem, WorkoutSession } from '../lib/types'
import { SEP, cx, formatDuration, formatSec, uid } from '../lib/util'
import { circuitDose, prescription } from '../components/WorkoutBits'

const TIMER_KEY = 'rest-timer'
/** Count-up of the reps set in progress: `{ s: sessionId, at: epoch ms }`. Kept so it survives a reload. */
const CLOCK_KEY = 'player-clock'

export default function WorkoutPlayer() {
  const { id } = useParams()
  const qc = useQueryClient()
  const workout = useQuery({
    queryKey: ['workout', id],
    queryFn: () => getWorkout(id!),
    // Start instantly from the list cache; refresh in the background.
    initialData: () => qc.getQueryData<Workout[]>(['workouts'])?.find((w) => w.id === id),
    initialDataUpdatedAt: 0,
  })
  const w = workout.data
  const [session, setSession] = useState<WorkoutSession | null>(null)
  const [index, setIndex] = useState(0)

  // Resume the active session of this workout, or start a new one.
  useEffect(() => {
    if (!w) return
    let live = true
    db.active.get('active').then(async (a) => {
      if (!live) return
      if (a && a.session.workoutId === w.id && !a.session.finishedAt) {
        setSession(a.session)
        setIndex(a.index)
        return
      }
      const s: WorkoutSession = { id: uid(), workoutId: w.id, title: w.title, startedAt: new Date().toISOString() }
      await db.active.put({ key: 'active', session: s, index: 0 })
      await saveSession(s)
      if (live) setSession(s)
    })
    return () => {
      live = false
    }
  }, [w?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (session) void db.active.update('active', { index })
  }, [index, session])

  const steps = w?.items.filter((i) => i.kind !== 'divider') ?? []
  const { t } = useI18n()
  if (workout.isLoading || (w && !session)) return <Page title="" back compact>{null}</Page>
  if (!w || !session || !steps.length)
    return (
      <Page title={t('workouts.title')} back compact>
        <Empty title={w ? t('player.noExercises') : t('player.notFound')} />
      </Page>
    )
  return <Player steps={steps} session={session} index={index} setIndex={setIndex} workoutTimer={w.timer ?? 'off'} />
}

function Player(props: { steps: WorkoutItem[]; session: WorkoutSession; index: number; setIndex: (n: number) => void; workoutTimer: TimerMode }) {
  const { steps, session, index, setIndex } = props
  const qc = useQueryClient()
  const { t } = useI18n()
  const { byId } = useExercises()
  const [unit] = useUnit()
  // The workout sets the timer; the header button changes it for this session only.
  const [override, setOverride] = useSetting<TimerMode | null>('timer:' + session.id, null)
  const mode = override ?? props.workoutTimer
  // Lock-screen alerts, a per-device choice (see lib/push.ts).
  const [pushOn, setPushOn] = useSetting<boolean>('push', false)
  const [overview, setOverview] = useState(false)
  const [timerSheet, setTimerSheet] = useState(false)
  const [howTo, setHowTo] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const panel = usePanelNav()
  const [timer, setTimerState] = useState<TimerState | null>(() => JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null'))
  const setTimer = useCallback((t: TimerState | null) => {
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t))
    else localStorage.removeItem(TIMER_KEY)
    setTimerState(t)
  }, [])
  // Count-up for the reps set in progress (no countdown running).
  const [clock, setClockState] = useState<number | null>(() => {
    const c = JSON.parse(localStorage.getItem(CLOCK_KEY) ?? 'null') as { s: string; at: number } | null
    return c?.s === session.id ? c.at : null
  })
  const setClock = useCallback(
    (at: number | null) => {
      if (at == null) localStorage.removeItem(CLOCK_KEY)
      else localStorage.setItem(CLOCK_KEY, JSON.stringify({ s: session.id, at }))
      setClockState(at)
    },
    [session.id],
  )
  const now = useNow(timer || clock != null ? 250 : null)
  // Keep sound working: any tap re-unlocks it (iOS stops it after a lock, call or other app's audio).
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && wakeAudio()
    document.addEventListener('pointerdown', unlockAudio, true)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('pointerdown', unlockAudio, true)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  const logs = useLiveQuery(() => db.logs.where('sessionId').equals(session.id).toArray(), [session.id]) ?? []
  const step = steps[Math.min(index, steps.length - 1)]
  const doneBy = (item: WorkoutItem) =>
    item.kind === 'circuit' ? logs.filter((l) => item.children?.some((c) => c.id === l.itemId)).length : logs.filter((l) => l.itemId === item.id).length
  const totalSets = steps.reduce((n, s) => n + expectedSets(s), 0)
  const elapsed = useElapsed(session.startedAt)
  const go = (i: number) => (setClock(null), setIndex(i))
  const cur = firstUnit(steps, index, logs)

  // ── Timer engine ──────────────────────────────────────────────────────────
  const freshLogs = () => db.logs.where('sessionId').equals(session.id).toArray()
  const itemOf = (u: Unit) => {
    const s = steps[u.step]
    return s?.kind === 'circuit' ? s.children?.find((c) => c.id === u.itemId) : s
  }
  const logUnit = (u: Unit, reps: number, weight: number, at = Date.now()) =>
    saveLog({ id: uid(), sessionId: session.id, itemId: u.itemId, exerciseRef: u.exerciseRef, setNo: u.setNo, reps, weight, unit, doneAt: new Date(at).toISOString() })

  /** Show what comes next from time `from`; returns its work countdown if it is timed. */
  const begin = (next: Next, from: number): TimerState | null => {
    if (!next) return null
    setIndex(next.step)
    if (next.unit?.workSec) return startTimer(next.unit.workSec, from, { phase: 'work', unit: next.unit })
    setClock(next.unit && mode !== 'off' ? from : null)
    return null
  }
  /** After a unit is logged: the rest before what's next, or what's next straight away. */
  const afterLogged = async (u: Unit, at: number): Promise<TimerState | null> => {
    setClock(null)
    const { next, rest } = afterUnit(steps, u, await freshLogs())
    if (rest > 0) {
      if (mode !== 'off' && next && next.step !== u.step) setIndex(next.step)
      return startTimer(rest, at, { phase: 'rest', next })
    }
    if (mode === 'auto') return begin(next, at)
    // A finished warm-up always moves on; otherwise only "On tap" walks to the next step.
    if ((mode === 'wait' || steps[u.step]?.kind === 'warmup') && next && next.step !== u.step) setIndex(next.step)
    return null
  }
  /** A countdown reached zero (maybe long ago, while the phone was locked): handle it and what follows. */
  const settle = async (tm: TimerState, at: number): Promise<TimerState | null> => {
    let cur: TimerState | null = tm
    for (let guard = 0; cur && !cur.ended && at >= cur.endsAt && guard < 100; guard++) {
      const end: number = cur.endsAt
      if (at - end < 2000) beep()
      if (cur.phase === 'work' && cur.unit) {
        const u: Unit = cur.unit
        // Logged by hand meanwhile (a warm-up ticked off early): don't log it twice.
        if (!(await freshLogs()).some((l) => l.itemId === u.itemId && l.setNo === u.setNo)) await logUnit(u, u.workSec ?? 0, itemOf(u)?.targetWeight ?? 0, end)
        cur = await afterLogged(cur.unit, end)
      } else if (mode === 'auto') cur = begin(cur.next ?? null, end)
      else cur = { ...cur, ended: true }
    }
    return cur
  }
  const busy = useRef(false)
  const lastTick = useRef('')
  useEffect(() => {
    if (!timer || timer.ended || busy.current) return
    const left = remainingSec(timer, now)
    const sec = Math.ceil(left)
    if (sec > 0 && sec <= 3 && lastTick.current !== `${timer.endsAt}:${sec}`) {
      lastTick.current = `${timer.endsAt}:${sec}`
      tick()
    }
    if (left > 0) return
    busy.current = true
    void settle(timer, now)
      .then(setTimer)
      .finally(() => (busy.current = false))
  }, [now, timer]) // eslint-disable-line react-hooks/exhaustive-deps
  // Timer off: "Go!" shows briefly, then the timer goes away.
  useEffect(() => {
    if (!timer?.ended || mode !== 'off') return
    const id = setTimeout(() => setTimer(null), 1500)
    return () => clearTimeout(id)
  }, [timer, mode, setTimer])

  const startWork = (u: Unit) => {
    haptic('tap')
    unlockAudio()
    setClock(null)
    setTimer(startTimer(u.workSec!, Date.now(), { phase: 'work', unit: u }))
  }
  const startUnit = (u: Unit) => {
    unlockAudio()
    if (u.workSec) startWork(u)
    else setClock(Date.now())
  }
  const logged = async (u: Unit, weight: number, reps: number) => {
    haptic('success')
    unlockAudio()
    const at = Date.now()
    await logUnit(u, reps, weight, at)
    setTimer(await afterLogged(u, at))
  }
  const skip = () => {
    if (!timer) return
    haptic('tap')
    if (timer.phase === 'work') setTimer(null)
    else setTimer({ ...timer, endsAt: Date.now() })
  }
  const waitingNext = timer?.ended ? (timer.next ?? null) : undefined
  const continueLabel =
    waitingNext === null ? t('player.finish') : waitingNext && waitingNext.step !== index ? t('timer.next') : t('timer.start')
  const onContinue =
    mode === 'off'
      ? undefined
      : () => {
          haptic('tap')
          unlockAudio()
          if (waitingNext === null) void finish()
          else setTimer(begin(waitingNext ?? null, Date.now()))
        }
  const running = timer?.phase === 'work' && !timer.ended ? timer.unit : undefined

  const finish = async () => {
    haptic('success')
    if (logs.length < totalSets && !confirm(t('player.unlogged'))) return
    const done = { ...session, finishedAt: new Date().toISOString() }
    await saveSession(done)
    await db.active.delete('active')
    setTimer(null)
    setClock(null)
    if (pushOn) void clearAlarm().catch(() => {})
    localStorage.removeItem('setting:timer:' + session.id)
    qc.invalidateQueries({ queryKey: ['logs'] })
    panel.back('/workouts?done=' + session.id, root.current, { replace: true })
  }

  // ── What the dial says ────────────────────────────────────────────────────
  const stepName = (item?: WorkoutItem) =>
    !item
      ? ''
      : item.kind === 'warmup'
        ? t('player.warmupName', { label: item.label ?? '' })
        : item.kind === 'circuit'
          ? item.label || t('circuit.title')
          : (byId.get(item.exerciseRef)?.name ?? t('player.exercise'))
  const unitName = (u: Unit) => (u.exerciseRef === 'warmup' ? stepName(steps[u.step]) : (byId.get(u.exerciseRef)?.name ?? t('player.exercise')))
  const unitLabel = (u: Unit) =>
    steps[u.step]?.kind === 'circuit'
      ? t('circuit.round', { n: u.setNo, total: steps[u.step].sets })
      : steps[u.step]?.kind === 'warmup'
        ? t('player.warmup')
        : t('timer.setN', { n: u.setNo })
  let label = ''
  let sub: string | undefined
  if (timer?.phase === 'work') {
    label = t('timer.work')
    sub = timer.unit && (steps[timer.unit.step]?.kind === 'circuit' ? unitName(timer.unit) : unitLabel(timer.unit))
  } else if (timer) {
    label = timer.ended ? t('timer.restDone') : t('timer.rest')
    const n = timer.next
    const what =
      n === null
        ? t('player.finish')
        : !n
          ? undefined
          : n.unit
          ? steps[n.step]?.kind === 'exercise' && n.unit.itemId === steps[index]?.id
            ? unitLabel(n.unit)
            : unitName(n.unit)
          : stepName(steps[n.step])
    sub = what ? t('circuit.next', { name: what }) : undefined
  } else if (clock != null) {
    label = cur ? unitLabel(cur) : t('timer.work')
    sub = step.kind === 'circuit' ? (cur ? unitName(cur) : undefined) : t('timer.clockHint')
  }
  // Lock-screen alert for the running countdown: moved whenever it changes, cleared when none runs.
  useEffect(() => {
    if (!pushOn) return
    const live = timer && !timer.ended ? timer : null
    const work = live?.phase === 'work' && live.unit
    const done = !live ? clearAlarm() : work ? setAlarm(live.endsAt, t('push.timeUp'), `${unitName(work)}, ${unitLabel(work)}`) : setAlarm(live.endsAt, t('timer.restDone'), sub ?? '')
    done.catch(() => {})
  }, [pushOn, timer?.endsAt, timer?.ended, !!timer]) // eslint-disable-line react-hooks/exhaustive-deps
  const phase = JSON.stringify([timer?.phase, timer?.unit?.itemId, timer?.unit?.setNo, timer?.next?.step, timer?.next?.unit?.itemId, timer?.next?.unit?.setNo, !!timer?.ended, clock])
  const pill = 'btn btn-bar absolute bottom-3'
  const dial =
    timer || clock != null ? (
      <TimerDial timer={timer} now={now} clock={timer ? null : clock} label={label} sub={sub} go={!!timer?.ended && !onContinue}>
        {timer && !timer.ended && (
          <>
            <button className={cx(pill, 'left-3')} onClick={() => (haptic('tap'), setTimer(addTime(timer, 15, now)))}>
              +15s
            </button>
            <button className={cx(pill, 'right-3')} aria-label={timer.phase === 'work' ? t('timer.stop') : undefined} onClick={skip}>
              {timer.phase === 'work' ? '✕' : t('timer.skip')}
            </button>
          </>
        )}
        {timer?.ended && onContinue && (
          <button className={cx(pill, 'btn-primary right-3 px-6')} onClick={onContinue}>
            {continueLabel}
          </button>
        )}
        {!timer && (
          <button className={cx(pill, 'right-3')} aria-label={t('timer.stop')} onClick={() => setClock(null)}>
            ✕
          </button>
        )}
      </TimerDial>
    ) : null
  // Nothing running: a Start pill over the demo when the timer is on (or the set is timed).
  const startable = !timer && clock == null && cur && (mode !== 'off' || (step.kind !== 'circuit' && cur.workSec)) && !(step.kind === 'circuit' && cur.workSec)
  const start = startable ? (
    <button className="btn btn-primary btn-bar absolute bottom-3 left-3 shadow-lg" onClick={() => (haptic('tap'), startUnit(cur))}>
      ▶ {cur.workSec ? t('player.startTimed', { n: formatSec(cur.workSec) }) : step.kind === 'circuit' ? t('timer.start') : t('timer.startSet', { n: cur.setNo })}
    </button>
  ) : null
  const left = timer ? remainingSec(timer, now) : clock != null ? (now - clock) / 1000 : 0
  const stage = (media: ReactNode) => <Stage media={media} dial={dial} start={start} chip={timer?.ended ? '0:00' : formatDuration(left)} phase={phase} />

  return (
    <div ref={root} className="mx-auto max-w-xl px-4 pb-48">
      <header className="pt-safe sticky top-0 z-20 -mx-4 bg-ink/80 px-4 pb-2 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-2">
          <button className="btn btn-bar" onClick={() => panel.back(undefined, root.current)}>
            {t('player.exit')}
          </button>
          <button className="min-w-0 flex-1 text-left" onClick={() => setOverview(true)}>
            <span className="block truncate font-semibold">{session.title}</span>
            <span className="block truncate font-label text-[15px] text-dim">
              {t('player.progress', { time: elapsed, done: logs.length, total: totalSets, step: index + 1, steps: steps.length })}
            </span>
          </button>
          <button className="btn btn-bar relative w-10 px-0" aria-label={t('player.timer')} onClick={() => setTimerSheet(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <defs>
                <linearGradient id="player-timer-icon" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#ff3b4e" />
                  <stop offset="0.52" stopColor="#b23cff" />
                  <stop offset="1" stopColor="#3d6bff" />
                </linearGradient>
              </defs>
              <g stroke={mode !== 'off' ? 'url(#player-timer-icon)' : 'currentColor'}>
                <circle cx="12" cy="13.5" r="7.5" />
                <path d="M12 9.5v4l2.5 1.5M10 2.5h4M12 2.5V6" />
              </g>
            </svg>
          </button>
          <button className="btn btn-primary btn-bar" onClick={finish}>{t('player.finish')}</button>
        </div>
        <div className="mt-2 flex gap-0.5">
          {steps.map((s, i) => (
            <button
              key={s.id}
              aria-label={t('player.goTo', { n: i + 1 })}
              onClick={() => go(i)}
              className={cx('h-1 flex-1 rounded-full', i === index ? 'bg-[image:var(--brand)]' : (s.kind === 'warmup' ? doneBy(s) > 0 : doneBy(s) >= expectedSets(s)) ? 'bg-blue' : 'bg-white/10')}
            />
          ))}
        </div>
      </header>

      {step.kind === 'warmup' ? (
        <WarmupStep key={step.id} item={step} session={session} logs={logs} stage={stage} onNext={() => {
            if (timer?.unit?.itemId === step.id) setTimer(null)
            go(Math.min(index + 1, steps.length - 1))
          }} />
      ) : step.kind === 'circuit' ? (
        <CircuitStep key={step.id} item={step} stepIndex={index} logs={logs} running={running} stage={stage} onHowTo={setHowTo} onLog={logged} onStart={startWork} onUndo={(id) => deleteLog(id)} />
      ) : (
        <ExerciseStep
          key={step.id}
          item={step}
          stepIndex={index}
          session={session}
          logs={logs.filter((l) => l.itemId === step.id)}
          running={running}
          stage={stage}
          onHowTo={setHowTo}
          onLog={logged}
          onStart={startWork}
        />
      )}

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-ink via-ink/90 to-transparent">
        <div className="mx-auto flex max-w-xl gap-2 px-4 pt-6 pb-2">
          <button className="btn flex-1" disabled={index === 0} onClick={() => go(index - 1)}>{t('player.previous')}</button>
          {index < steps.length - 1 ? (
            <button className="btn flex-1" onClick={() => go(index + 1)}>{t('player.next')}</button>
          ) : (
            <button className="btn btn-primary flex-1" onClick={finish}>{t('player.finishWorkout')}</button>
          )}
        </div>
      </div>
      {/* An untimed warmup has no stage for the dial: the timer shows as a bar there. */}
      {step.kind === 'warmup' && !step.workSec && (
        <TimerBar timer={timer} now={now} clock={timer ? null : clock} onChange={setTimer} onSkip={skip} continueLabel={continueLabel} onContinue={onContinue} />
      )}

      <Sheet open={overview} onClose={() => setOverview(false)} title={session.title}>
        <ol className="flex flex-col gap-2">
          {steps.map((s, i) => (
            <OverviewRow key={s.id} item={s} name={stepName(s)} n={i + 1} current={i === index} done={doneBy(s)} onClick={() => { go(i); setOverview(false) }} />
          ))}
        </ol>
      </Sheet>
      <Sheet open={timerSheet} onClose={() => setTimerSheet(false)} title={t('timer.title')}>
        <TimerModePicker mode={mode} onChange={setOverride} />
        <p className="meta mt-3">{t('timer.sessionOnly')}</p>
        <AlertsSwitch on={pushOn} onChange={setPushOn} />
      </Sheet>
      <HowToSheet exerciseRef={howTo} onClose={() => setHowTo(null)} />
    </div>
  )
}

/** Lock-screen alerts on/off, with what to do when this device can't have them yet. */
function AlertsSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const state = pushState(on)
  if (state === 'unavailable') return null
  const toggle = async () => {
    haptic('tap')
    setBusy(true)
    setError('')
    try {
      if (state === 'on') {
        await disablePush()
        onChange(false)
      } else {
        await enablePush()
        onChange(true)
      }
    } catch (e) {
      setError(e instanceof Error && e.message === 'denied' ? t('push.blocked') : t('push.failed'))
    } finally {
      setBusy(false)
    }
  }
  const blocked = state === 'needs-home-screen' || state === 'denied'
  return (
    <section className="mt-6">
      <h3 className="label mb-2">{t('push.title')}</h3>
      <button role="switch" aria-checked={state === 'on'} disabled={busy || blocked} className="tile flex h-[52px] w-full items-center justify-between gap-3 px-4 text-left text-[17px] disabled:opacity-60" onClick={toggle}>
        <span>{t('push.toggle')}</span>
        <span className={cx('switch', state === 'on' && 'is-on')} aria-hidden />
      </button>
      <p className="meta mt-2">{state === 'needs-home-screen' ? t('push.needsHome') : state === 'denied' ? t('push.blocked') : t('push.hint')}</p>
      {error && <p className="mt-1 text-[14px] text-warn">{error}</p>}
    </section>
  )
}

/**
 * The 4:3 box at the top of a step. Shows the demo, or the timer dial while a countdown or set
 * clock runs; a chip in the corner flips between the two (it shows the time while the demo is up).
 * A new phase brings the dial back.
 */
function Stage({ media, dial, start, chip, phase }: { media: ReactNode; dial: ReactNode; start: ReactNode; chip: string; phase: string }) {
  const { t } = useI18n()
  // The phase in which the demo was asked for; any other phase shows the dial again.
  const [demoIn, setDemoIn] = useState<string | null>(null)
  const demo = !!dial && demoIn === phase
  if (!dial && !media) return null
  return (
    <div className="relative mt-2 aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-white/5">
      {dial && !demo ? dial : (media ?? null)}
      {dial && (
        <button
          className="absolute top-2.5 right-2.5 min-h-9 rounded-full bg-ink/75 px-3.5 font-label text-[15px] text-chalk backdrop-blur-md"
          aria-label={demo ? t('timer.show') : t('timer.demo')}
          onClick={() => setDemoIn(demo ? null : phase)}
        >
          {demo ? `◷ ${chip}` : t('timer.demo')}
        </button>
      )}
      {!dial && start}
    </div>
  )
}

function HowToSheet({ exerciseRef, onClose }: { exerciseRef: string | null; onClose: () => void }) {
  const { byId } = useExercises()
  const { t } = useI18n()
  const details = useExerciseDetails(exerciseRef ?? '')
  const ex = exerciseRef ? byId.get(exerciseRef) : undefined
  return (
    <Sheet open={!!exerciseRef} onClose={onClose} title={ex?.name ?? t('player.howTo')}>
      {ex && <ExerciseMedia exercise={ex} className="aspect-[4/3] w-full rounded-[18px]" />}
      {details === undefined ? (
        <div className="mt-3">
          <Skeleton rows={1} height={120} />
        </div>
      ) : details.instructions.length > 0 ? (
        <ol className="mt-3 flex flex-col gap-2">
          {details.instructions.map((s, i) => (
            <li key={i} className="tile flex gap-3 px-4 py-3 leading-relaxed">
              <span className="w-5 shrink-0 pt-0.5 font-label text-[16px] text-faint">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-dim">{t('exercise.noSteps')}</p>
      )}
    </Sheet>
  )
}

/** Round exercise thumbnail, like the workout cards. */
function Thumb({ exerciseRef, size = 'h-10 w-10' }: { exerciseRef: string; size?: string }) {
  const { byId } = useExercises()
  const ex = byId.get(exerciseRef)
  return (
    <span className={cx(size, 'shrink-0 overflow-hidden rounded-full', ex ? 'bg-white' : 'bg-white/8')}>
      {ex && <ExerciseMedia exercise={ex} variant="thumb" className="h-full w-full rounded-none" />}
    </span>
  )
}

function OverviewRow({ item, name, n, current, done, onClick }: { item: WorkoutItem; name: string; n: number; current: boolean; done: number; onClick: () => void }) {
  const total = expectedSets(item)
  const ref = item.kind === 'circuit' ? item.children?.[0]?.exerciseRef : item.kind === 'exercise' ? item.exerciseRef : undefined
  return (
    <li>
      <button className={cx('tile flex min-h-14 w-full items-center gap-3 py-2 pr-4 pl-2 text-left', current && 'is-selected')} onClick={onClick}>
        {ref ? <Thumb exerciseRef={ref} /> : <span className="h-10 w-10 shrink-0" />}
        <span className="w-5 shrink-0 font-label text-[15px] text-faint">{n}</span>
        <span className={cx('min-w-0 flex-1 truncate', current && 'font-semibold')}>{name}</span>
        {total > 0 && <span className={cx('font-label text-[15px]', done >= total ? 'text-blue' : 'text-dim')}>{done}/{total}</span>}
      </button>
    </li>
  )
}

/** A warm-up: its name, and for a timed one the stage with the countdown (it logs itself at zero). */
function WarmupStep(props: { item: WorkoutItem; session: WorkoutSession; logs: SetLog[]; stage: StepProps['stage']; onNext: () => void }) {
  const { item, session, logs, onNext } = props
  const done = logs.some((l) => l.itemId === item.id)
  const { t } = useI18n()
  const art = item.workSec ? (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(120%_90%_at_50%_0%,rgba(178,60,255,.28),transparent_70%)]">
      <span className="display text-[64px] leading-none">{formatSec(item.workSec)}</span>
      <span className="label mt-2">{t('player.warmup')}</span>
    </div>
  ) : null
  return (
    <section className={cx('text-center', item.workSec ? 'pt-2 pb-10' : 'py-10')}>
      {art && props.stage(art)}
      <p className={cx('label', art && 'mt-6')}>{t('player.warmup')}</p>
      <p className="display mt-2 text-[30px]">{item.label}</p>
      <button
        className={cx('btn mt-8 w-full', !done && 'btn-primary')}
        onClick={async () => {
          if (!done) await saveLog({ id: uid(), sessionId: session.id, itemId: item.id, exerciseRef: 'warmup', setNo: 1, reps: 0, weight: 0, unit: 'kg', doneAt: new Date().toISOString() })
          onNext()
        }}
      >
        {done ? t('player.doneNext') : t('player.markDone')}
      </button>
    </section>
  )
}

type StepProps = {
  stepIndex: number
  running?: Unit
  /** Renders the 4:3 box: the demo given here, or the timer dial. */
  stage: (media: ReactNode) => ReactNode
  onHowTo: (exerciseRef: string) => void
  onLog: (u: Unit, weight: number, reps: number) => void
  onStart: (u: Unit) => void
}

const SET_GRID = 'grid grid-cols-[28px_1fr_1fr_1fr_44px] items-center gap-2 pr-1.5 pl-3'

function ExerciseStep({ item, session, logs, stepIndex, running, stage, onHowTo, onLog, onStart }: StepProps & { item: WorkoutItem; session: WorkoutSession; logs: SetLog[] }) {
  const { byId } = useExercises()
  const ex = byId.get(item.exerciseRef)
  const { t } = useI18n()
  const [unit] = useUnit()
  const [extra, setExtra] = useState(0)
  const history = useQuery({
    queryKey: ['logs', item.exerciseRef, 'prev'],
    queryFn: async () => (await recentLogs(item.exerciseRef, 40)).filter((l) => l.sessionId !== session.id),
  })
  // The previous session's sets for this exercise, by set number.
  const prev = useMemo(() => {
    const h = history.data ?? []
    const last = h[0]?.sessionId
    return new Map(h.filter((l) => l.sessionId === last).map((l) => [l.setNo, l]))
  }, [history.data])
  const count = Math.max(item.sets + extra, ...logs.map((l) => l.setNo))
  const targetReps = parseInt(item.reps, 10)
  const unitOf = (setNo: number): Unit => ({ step: stepIndex, itemId: item.id, exerciseRef: item.exerciseRef, setNo, workSec: item.workSec })
  const nums = Array.from({ length: count }, (_, i) => i + 1)
  const current = nums.find((n) => !logs.some((l) => l.setNo === n))

  return (
    <section>
      {stage(ex && <ExerciseMedia exercise={ex} className="h-full w-full rounded-none" />)}
      <div className="mt-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="display text-[28px] leading-none">{ex?.name ?? t('player.exercise')}</h1>
          <p className="mt-1.5 font-label text-[17px] text-dim">{prescription(item, t)}</p>
        </div>
        {ex && (
          <button className="btn btn-bar" onClick={() => onHowTo(ex.id)}>
            {t('player.howTo')}
          </button>
        )}
      </div>
      {item.notes && <p className="tile mt-3 px-4 py-3 text-[15px]">{item.notes}</p>}

      <div className={cx(SET_GRID, 'mt-4 mb-1.5')}>
        <span className="label">{t('player.set')}</span>
        <span className="label">{t('player.last')}</span>
        <span className="label">{unit}</span>
        <span className="label">{item.workSec ? t('editor.modeTime') : t('player.reps')}</span>
        <span />
      </div>
      <ol className="flex flex-col gap-1.5">
        {nums.map((n) => (
          <SetRow
            key={n}
            n={n}
            current={n === current}
            log={logs.find((l) => l.setNo === n)}
            prev={prev.get(n) ?? prev.get(prev.size)}
            workSec={item.workSec}
            running={running?.itemId === item.id && running.setNo === n}
            defaultWeight={prev.get(n)?.weight ?? item.targetWeight ?? logs.at(-1)?.weight}
            defaultReps={Number.isFinite(targetReps) ? targetReps : prev.get(n)?.reps}
            onDone={(weight, reps) => onLog(unitOf(n), weight, reps)}
            onStart={() => onStart(unitOf(n))}
            onUndo={(id) => deleteLog(id)}
          />
        ))}
      </ol>
      <button className="btn btn-ghost btn-sm mt-2 w-full" onClick={() => setExtra(extra + 1)}>{t('player.addSet')}</button>
    </section>
  )
}

/**
 * A circuit: the current exercise of the current round, big, with its reps/kg and Done (or Start
 * for a timed one), then the round's exercises with ticks. The position comes from the logs.
 */
function CircuitStep({ item, stepIndex, logs, running, stage, onHowTo, onLog, onStart, onUndo }: StepProps & { item: WorkoutItem; logs: SetLog[]; onUndo: (id: string) => void }) {
  const { byId } = useExercises()
  const { t } = useI18n()
  const [unit] = useUnit()
  const kids = item.children ?? []
  const at = circuitCursor(item, logs)
  const round = at?.round ?? item.sets
  const kid = at ? kids[at.index] : undefined
  const ex = kid && byId.get(kid.exerciseRef)
  const logOf = (k: WorkoutItem, r: number) => logs.find((l) => l.itemId === k.id && l.setNo === r)
  const u: Unit | undefined = kid && at ? { step: stepIndex, itemId: kid.id, exerciseRef: kid.exerciseRef, setNo: at.round, workSec: kid.workSec } : undefined
  const isRunning = !!u && running?.itemId === u.itemId && running.setNo === u.setNo

  return (
    <section>
      {kid && u ? (
        <>
          {stage(ex && <ExerciseMedia exercise={ex} className="h-full w-full rounded-none" />)}
          <p className="label mt-3">
            {item.label || t('circuit.title')}{SEP}{t('circuit.round', { n: round, total: item.sets })}
          </p>
          <div className="mt-1.5 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="display text-[28px] leading-none">{ex?.name ?? t('player.exercise')}</h1>
              <p className="mt-1.5 font-label text-[17px] text-dim">{circuitDose(kid, t)}</p>
            </div>
            {ex && (
              <button className="btn btn-bar" onClick={() => onHowTo(ex.id)}>
                {t('player.howTo')}
              </button>
            )}
          </div>
          <CircuitInput key={`${kid.id}#${round}`} kid={kid} unitLabel={unit} running={isRunning} onDone={(w, r) => onLog(u, w, r)} onStart={() => onStart(u)} />
        </>
      ) : (
        <>
          {stage(null)}
          <p className="tile mt-3 px-4 py-6 text-center text-lg font-semibold">{t('circuit.done')}</p>
        </>
      )}
      <ol className="mt-4 flex flex-col gap-1.5">
        {kids.map((k, i) => {
          const done = logOf(k, round)
          const on = at?.index === i
          return (
            <li key={k.id} className={cx('tile flex h-14 items-center gap-3 pr-2 pl-2', on && 'is-selected')}>
              <Thumb exerciseRef={k.exerciseRef} />
              <span className="w-3 shrink-0 font-label text-[15px] text-faint">{String.fromCharCode(97 + i)}</span>
              <span className={cx('min-w-0 flex-1 truncate', on && 'font-semibold')}>{byId.get(k.exerciseRef)?.name ?? t('player.exercise')}</span>
              <span className="meta shrink-0">{circuitDose(k, t)}</span>
              <button
                className={cx('h-9 w-9 shrink-0 rounded-full text-[14px] font-bold', done ? 'bg-blue text-white' : 'bg-white/8 text-faint')}
                disabled={!done}
                aria-label={done ? t('player.undoSet', { n: round }) : undefined}
                onClick={() => done && onUndo(done.id)}
              >
                {done ? '✓' : ''}
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function CircuitInput({ kid, unitLabel, running, onDone, onStart }: { kid: WorkoutItem; unitLabel: string; running: boolean; onDone: (weight: number, reps: number) => void; onStart: () => void }) {
  const { t } = useI18n()
  const [weight, setWeight] = useState(kid.targetWeight?.toString() ?? '')
  const [reps, setReps] = useState(String(parseInt(kid.reps, 10) || ''))
  if (kid.workSec)
    return (
      <button className="btn btn-primary mt-4 w-full" disabled={running} onClick={onStart}>
        {running ? `${formatSec(kid.workSec!)}…` : t('player.startTimed', { n: formatSec(kid.workSec!) })}
      </button>
    )
  return (
    <div className="mt-4 grid grid-cols-[1fr_1fr_1.3fr] items-end gap-2">
      <label>
        <span className="label">{unitLabel}</span>
        <input className="field mt-1 px-1 text-center font-label text-[19px] font-semibold" inputMode="decimal" value={weight} placeholder="0" onChange={(e) => setWeight(e.target.value.replace(',', '.'))} />
      </label>
      <label>
        <span className="label">{t('player.reps')}</span>
        <input className="field mt-1 px-1 text-center font-label text-[19px] font-semibold" inputMode="numeric" value={reps} placeholder="0" onChange={(e) => setReps(e.target.value)} />
      </label>
      <button className="btn btn-primary" onClick={() => onDone(Number(weight) || 0, parseInt(reps, 10) || 0)}>
        {t('done')}
      </button>
    </div>
  )
}

function SetRow(props: {
  n: number
  current: boolean
  log?: SetLog
  prev?: SetLog
  workSec?: number
  running: boolean
  defaultWeight?: number
  defaultReps?: number
  onDone: (weight: number, reps: number) => void
  onStart: () => void
  onUndo: (id: string) => void
}) {
  const { log, prev, workSec } = props
  const { t } = useI18n()
  const [weight, setWeight] = useState(log?.weight?.toString() ?? props.defaultWeight?.toString() ?? '')
  const [reps, setReps] = useState(log?.reps?.toString() ?? props.defaultReps?.toString() ?? '')
  useEffect(() => {
    if (!log && props.defaultWeight != null && weight === '') setWeight(props.defaultWeight.toString())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.defaultWeight])
  const done = !!log
  return (
    <li className={cx('tile py-1.5', SET_GRID, props.current && 'is-selected')}>
      <span className={cx('font-label text-[16px]', done ? 'text-blue' : props.current ? 'text-chalk' : 'text-dim')}>{props.n}</span>
      <span className="truncate font-label text-[15px] text-faint">{prev ? (workSec ? `${prev.reps}s` : `${prev.weight}×${prev.reps}`) : '—'}</span>
      <input
        className={cx('field px-1 py-2.5 text-center font-label text-[19px] font-semibold', done && 'opacity-60')}
        inputMode="decimal"
        value={weight}
        disabled={done}
        placeholder="0"
        aria-label={t('player.weightOf', { n: props.n })}
        onChange={(e) => setWeight(e.target.value.replace(',', '.'))}
      />
      {workSec ? (
        <span className={cx('text-center font-label text-[19px] font-semibold', done ? 'text-dim' : 'text-chalk')}>{formatSec(workSec)}</span>
      ) : (
        <input
          className={cx('field px-1 py-2.5 text-center font-label text-[19px] font-semibold', done && 'opacity-60')}
          inputMode="numeric"
          value={reps}
          disabled={done}
          placeholder="0"
          aria-label={t('player.repsOf', { n: props.n })}
          onChange={(e) => setReps(e.target.value)}
        />
      )}
      <button
        aria-label={done ? t('player.undoSet', { n: props.n }) : workSec ? t('player.startTimed', { n: formatSec(workSec) }) : t('player.logSet', { n: props.n })}
        aria-pressed={done}
        disabled={props.running}
        className={cx('h-11 w-11 rounded-full font-bold', done ? 'bg-blue text-white' : props.running ? 'bg-[image:var(--brand)] text-white' : props.current ? 'bg-white/15 text-chalk' : 'bg-white/8 text-faint')}
        onClick={() => (done ? props.onUndo(log.id) : workSec ? props.onStart() : props.onDone(Number(weight) || 0, parseInt(reps, 10) || 0))}
      >
        {done ? '✓' : workSec ? (props.running ? '…' : '▶') : '✓'}
      </button>
    </li>
  )
}

/** Current time, refreshed every `ms` while `ms` is set. */
function useNow(ms: number | null) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (ms == null) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function useElapsed(since: string) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(id)
  }, [])
  const min = Math.floor((now - new Date(since).getTime()) / 60000)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${min % 60}m`
}
