import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, Page } from '../components/Page'
import { TimerBar, beep, tick, unlockAudio } from '../components/RestTimer'
import { TimerModePicker } from '../components/TimerModePicker'
import { Sheet } from '../components/Sheet'
import { db } from '../lib/db'
import { useExercises, useTimerMode, useUnit } from '../lib/hooks'
import { afterUnit } from '../lib/flow'
import { circuitCursor, expectedSets } from '../lib/workout'
import { useI18n } from '../lib/i18n'
import { deleteLog, getWorkout, recentLogs, saveLog, saveSession } from '../lib/repo'
import { remainingSec, startTimer, type Next, type TimerState, type Unit } from '../lib/timer'
import type { SetLog, Workout, WorkoutItem, WorkoutSession } from '../lib/types'
import { cx, uid } from '../lib/util'
import { circuitDose, prescription } from '../components/WorkoutBits'

const TIMER_KEY = 'rest-timer'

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
  return <Player steps={steps} session={session} index={index} setIndex={setIndex} />
}

function Player({ steps, session, index, setIndex }: { steps: WorkoutItem[]; session: WorkoutSession; index: number; setIndex: (n: number) => void }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const { t } = useI18n()
  const [unit] = useUnit()
  const [mode, setMode] = useTimerMode()
  const [overview, setOverview] = useState(false)
  const [timerSheet, setTimerSheet] = useState(false)
  const [timer, setTimerState] = useState<TimerState | null>(() => JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null'))
  const setTimer = useCallback((t: TimerState | null) => {
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t))
    else localStorage.removeItem(TIMER_KEY)
    setTimerState(t)
  }, [])
  // Count-up for the reps set in progress (timer on, no countdown running).
  const [clock, setClock] = useState<number | null>(null)
  const now = useNow(timer || clock != null ? 250 : null)
  const logs = useLiveQuery(() => db.logs.where('sessionId').equals(session.id).toArray(), [session.id]) ?? []
  const step = steps[Math.min(index, steps.length - 1)]
  const doneBy = (item: WorkoutItem) =>
    item.kind === 'circuit' ? logs.filter((l) => item.children?.some((c) => c.id === l.itemId)).length : logs.filter((l) => l.itemId === item.id).length
  const totalSets = steps.reduce((n, s) => n + expectedSets(s), 0)
  const elapsed = useElapsed(session.startedAt)
  const go = (i: number) => (setClock(null), setIndex(i))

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
    if (mode === 'wait' && next && next.step !== u.step) setIndex(next.step)
    return null
  }
  /** A countdown reached zero (maybe long ago, while the phone was locked): handle it and what follows. */
  const settle = async (tm: TimerState, at: number): Promise<TimerState | null> => {
    let cur: TimerState | null = tm
    for (let guard = 0; cur && !cur.ended && at >= cur.endsAt && guard < 100; guard++) {
      const end: number = cur.endsAt
      if (at - end < 2000) beep()
      if (cur.phase === 'work' && cur.unit) {
        await logUnit(cur.unit, cur.unit.workSec ?? 0, itemOf(cur.unit)?.targetWeight ?? 0, end)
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
  // Timer off: "Go!" shows briefly, then the bar goes away.
  useEffect(() => {
    if (!timer?.ended || mode !== 'off') return
    const id = setTimeout(() => setTimer(null), 1500)
    return () => clearTimeout(id)
  }, [timer, mode, setTimer])

  const startWork = (u: Unit) => {
    unlockAudio()
    setClock(null)
    setTimer(startTimer(u.workSec!, Date.now(), { phase: 'work', unit: u }))
  }
  const logged = async (u: Unit, weight: number, reps: number) => {
    unlockAudio()
    const at = Date.now()
    await logUnit(u, reps, weight, at)
    setTimer(await afterLogged(u, at))
  }
  const skip = () => {
    if (!timer) return
    if (timer.phase === 'work') setTimer(null)
    else setTimer({ ...timer, endsAt: Date.now() })
  }
  const waitingNext = timer?.ended ? (timer.next ?? null) : undefined
  const continueLabel =
    waitingNext === null ? t('player.finish') : waitingNext && waitingNext.step !== index ? t('timer.next') : t('timer.start')
  const running = timer?.phase === 'work' && !timer.ended ? timer.unit : undefined

  const finish = async () => {
    if (logs.length < totalSets && !confirm(t('player.unlogged'))) return
    const done = { ...session, finishedAt: new Date().toISOString() }
    await saveSession(done)
    await db.active.delete('active')
    setTimer(null)
    qc.invalidateQueries({ queryKey: ['logs'] })
    nav('/?done=' + session.id, { replace: true })
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-48">
      <header className="pt-safe sticky top-0 z-20 -mx-4 bg-ink/80 px-4 pb-2 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-2">
          <Link to="/" className="btn btn-bar">{t('player.exit')}</Link>
          <button className="min-w-0 flex-1 text-left" onClick={() => setOverview(true)}>
            <span className="block truncate font-semibold">{session.title}</span>
            <span className="block truncate font-mono text-xs text-dim">
              {t('player.progress', { time: elapsed, done: logs.length, total: totalSets, step: index + 1, steps: steps.length })}
            </span>
          </button>
          <button className={cx('btn btn-bar w-10 px-0', mode !== 'off' && 'text-chalk')} aria-label={t('player.timer')} onClick={() => setTimerSheet(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={mode !== 'off' ? 'url(#brand-stroke)' : 'currentColor'} strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="13.5" r="7.5" />
              <path d="M12 9.5v4l2.5 1.5M10 2.5h4M12 2.5V6" />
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
        <WarmupStep item={step} session={session} logs={logs} onNext={() => go(Math.min(index + 1, steps.length - 1))} />
      ) : step.kind === 'circuit' ? (
        <CircuitStep key={step.id} item={step} stepIndex={index} logs={logs} running={running} onLog={logged} onStart={startWork} onUndo={(id) => deleteLog(id)} />
      ) : (
        <ExerciseStep
          key={step.id}
          item={step}
          stepIndex={index}
          session={session}
          logs={logs.filter((l) => l.itemId === step.id)}
          running={running}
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
      <TimerBar
        timer={timer}
        now={now}
        clock={timer || mode === 'off' ? null : clock}
        onChange={setTimer}
        onSkip={skip}
        continueLabel={continueLabel}
        onContinue={
          mode === 'off'
            ? undefined
            : () => {
                unlockAudio()
                if (waitingNext === null) void finish()
                else setTimer(begin(waitingNext ?? null, Date.now()))
              }
        }
      />

      <Sheet open={overview} onClose={() => setOverview(false)} title={session.title}>
        <ol>
          {steps.map((s, i) => (
            <OverviewRow key={s.id} item={s} n={i + 1} current={i === index} done={doneBy(s)} onClick={() => { go(i); setOverview(false) }} />
          ))}
        </ol>
      </Sheet>
      <Sheet open={timerSheet} onClose={() => setTimerSheet(false)} title={t('timer.title')}>
        <TimerModePicker mode={mode} onChange={setMode} />
      </Sheet>
    </div>
  )
}

function OverviewRow({ item, n, current, done, onClick }: { item: WorkoutItem; n: number; current: boolean; done: number; onClick: () => void }) {
  const { byId } = useExercises()
  const { t } = useI18n()
  const name =
    item.kind === 'warmup'
      ? t('player.warmupName', { label: item.label ?? '' })
      : item.kind === 'circuit'
        ? item.label || t('circuit.title')
        : (byId.get(item.exerciseRef)?.name ?? t('player.exercise'))
  const total = expectedSets(item)
  return (
    <li>
      <button className="flex w-full items-center gap-3 py-2.5 text-left" onClick={onClick}>
        <span className={cx('w-5 font-mono text-xs', current ? 'text-blue' : 'text-faint')}>{n}</span>
        <span className={cx('flex-1 truncate', current && 'font-semibold')}>{name}</span>
        {total > 0 && <span className={cx('font-mono text-xs', done >= total ? 'text-blue' : 'text-dim')}>{done}/{total}</span>}
      </button>
    </li>
  )
}

function WarmupStep({ item, session, logs, onNext }: { item: WorkoutItem; session: WorkoutSession; logs: SetLog[]; onNext: () => void }) {
  const done = logs.some((l) => l.itemId === item.id)
  const { t } = useI18n()
  return (
    <section className="py-10 text-center">
      <p className="label">{t('player.warmup')}</p>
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
  onLog: (u: Unit, weight: number, reps: number) => void
  onStart: (u: Unit) => void
}

function ExerciseStep({ item, session, logs, stepIndex, running, onLog, onStart }: StepProps & { item: WorkoutItem; session: WorkoutSession; logs: SetLog[] }) {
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

  return (
    <section>
      {ex && <ExerciseMedia exercise={ex} className="mt-2 aspect-[4/3] w-full rounded-[16px]" />}
      <div className="mt-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="display text-[28px] leading-none">{ex?.name ?? t('player.exercise')}</h1>
          <p className="mt-1.5 font-mono text-[15px] text-dim">{prescription(item, t)}</p>
        </div>
        {ex && <Link className="btn btn-bar" to={'/exercise/' + encodeURIComponent(ex.id)}>{t('player.howTo')}</Link>}
      </div>
      {item.notes && <p className="glass mt-3 px-4 py-3 text-[15px]">{item.notes}</p>}

      <div className="mt-4 grid grid-cols-[28px_1fr_1fr_1fr_48px] items-center gap-2">
        <span className="label">{t('player.set')}</span>
        <span className="label">{t('player.last')}</span>
        <span className="label">{unit}</span>
        <span className="label">{item.workSec ? t('editor.modeTime') : t('player.reps')}</span>
        <span />
        {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
          <SetRow
            key={n}
            n={n}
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
      </div>
      <button className="btn btn-ghost btn-sm mt-2 w-full" onClick={() => setExtra(extra + 1)}>{t('player.addSet')}</button>
    </section>
  )
}

/**
 * A circuit: the current exercise of the current round, big, with its reps/kg and Done (or Start
 * for a timed one), then the round's exercises with ticks. The position comes from the logs.
 */
function CircuitStep({ item, stepIndex, logs, running, onLog, onStart, onUndo }: StepProps & { item: WorkoutItem; logs: SetLog[]; onUndo: (id: string) => void }) {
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
      <p className="label mt-2">
        {item.label || t('circuit.title')} · {at ? t('circuit.round', { n: round, total: item.sets }) : t('circuit.done')}
      </p>
      {kid && u ? (
        <>
          {ex && <ExerciseMedia exercise={ex} className="mt-2 aspect-[4/3] w-full rounded-[16px]" />}
          <div className="mt-3 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="display text-[28px] leading-none">{ex?.name ?? t('player.exercise')}</h1>
              <p className="mt-1.5 font-mono text-[15px] text-dim">{circuitDose(kid, t)}</p>
            </div>
            {ex && <Link className="btn btn-bar" to={'/exercise/' + encodeURIComponent(ex.id)}>{t('player.howTo')}</Link>}
          </div>
          <CircuitInput key={`${kid.id}#${round}`} kid={kid} unitLabel={unit} running={isRunning} onDone={(w, r) => onLog(u, w, r)} onStart={() => onStart(u)} />
        </>
      ) : (
        <p className="glass mt-3 px-4 py-6 text-center text-lg font-semibold">{t('circuit.done')}</p>
      )}
      <ol className="glass mt-4 px-2 py-1">
        {kids.map((k, i) => {
          const done = logOf(k, round)
          const name = byId.get(k.exerciseRef)?.name ?? t('player.exercise')
          return (
            <li key={k.id} className={cx('flex h-12 items-center gap-3 rounded-[10px] px-2', at?.index === i && 'selected')}>
              <span className="w-5 font-mono text-xs text-faint">{String.fromCharCode(97 + i)}</span>
              <span className={cx('min-w-0 flex-1 truncate', at?.index === i && 'font-semibold')}>{name}</span>
              <span className="meta shrink-0">{circuitDose(k, t)}</span>
              <button
                className={cx('h-8 w-8 shrink-0 rounded-full text-[14px] font-bold', done ? 'bg-blue text-white' : 'bg-white/8 text-faint')}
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
        {running ? `${kid.workSec}s…` : t('player.startTimed', { n: kid.workSec })}
      </button>
    )
  return (
    <div className="mt-4 grid grid-cols-[1fr_1fr_1.3fr] items-end gap-2">
      <label>
        <span className="label">{unitLabel}</span>
        <input className="field mt-1 px-1 text-center font-mono" inputMode="decimal" value={weight} placeholder="0" onChange={(e) => setWeight(e.target.value.replace(',', '.'))} />
      </label>
      <label>
        <span className="label">{t('player.reps')}</span>
        <input className="field mt-1 px-1 text-center font-mono" inputMode="numeric" value={reps} placeholder="0" onChange={(e) => setReps(e.target.value)} />
      </label>
      <button className="btn btn-primary" onClick={() => onDone(Number(weight) || 0, parseInt(reps, 10) || 0)}>
        {t('done')}
      </button>
    </div>
  )
}

function SetRow(props: {
  n: number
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
    <>
      <span className={cx('font-mono text-sm', done ? 'text-blue' : 'text-dim')}>{props.n}</span>
      <span className="truncate font-mono text-xs text-faint">{prev ? (workSec ? `${prev.reps}s` : `${prev.weight}×${prev.reps}`) : '—'}</span>
      <input
        className={cx('field px-1 text-center font-mono', done && 'opacity-60')}
        inputMode="decimal"
        value={weight}
        disabled={done}
        placeholder="0"
        aria-label={t('player.weightOf', { n: props.n })}
        onChange={(e) => setWeight(e.target.value.replace(',', '.'))}
      />
      {workSec ? (
        <span className={cx('text-center font-mono', done ? 'text-dim' : 'text-chalk')}>{workSec}s</span>
      ) : (
        <input
          className={cx('field px-1 text-center font-mono', done && 'opacity-60')}
          inputMode="numeric"
          value={reps}
          disabled={done}
          placeholder="0"
          aria-label={t('player.repsOf', { n: props.n })}
          onChange={(e) => setReps(e.target.value)}
        />
      )}
      <button
        aria-label={done ? t('player.undoSet', { n: props.n }) : workSec ? t('player.startTimed', { n: workSec }) : t('player.logSet', { n: props.n })}
        aria-pressed={done}
        disabled={props.running}
        className={cx('h-11 rounded-[12px] font-bold', done ? 'bg-blue text-white' : props.running ? 'bg-[image:var(--brand)] text-white' : 'bg-white/8 text-faint')}
        onClick={() => (done ? props.onUndo(log.id) : workSec ? props.onStart() : props.onDone(Number(weight) || 0, parseInt(reps, 10) || 0))}
      >
        {done ? '✓' : workSec ? (props.running ? '…' : '▶') : '✓'}
      </button>
    </>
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
