import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ExerciseMedia } from '../components/ExerciseMedia'
import { Empty, Page } from '../components/Page'
import { RestTimer, unlockAudio } from '../components/RestTimer'
import { Sheet } from '../components/Sheet'
import { db } from '../lib/db'
import { useExercises, useUnit } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { deleteLog, getWorkout, recentLogs, saveLog, saveSession } from '../lib/repo'
import { startTimer, type TimerState } from '../lib/timer'
import type { SetLog, Workout, WorkoutItem, WorkoutSession } from '../lib/types'
import { cx, uid } from '../lib/util'
import { prescription } from '../components/WorkoutBits'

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
  const [overview, setOverview] = useState(false)
  const [timer, setTimerState] = useState<TimerState | null>(() => JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null'))
  const setTimer = useCallback((t: TimerState | null) => {
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t))
    else localStorage.removeItem(TIMER_KEY)
    setTimerState(t)
  }, [])
  const logs = useLiveQuery(() => db.logs.where('sessionId').equals(session.id).toArray(), [session.id]) ?? []
  const step = steps[Math.min(index, steps.length - 1)]
  const doneBy = (item: WorkoutItem) => logs.filter((l) => l.itemId === item.id).length
  const totalSets = steps.reduce((n, s) => n + (s.kind === 'exercise' ? s.sets : 0), 0)
  const elapsed = useElapsed(session.startedAt)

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
          <Link to="/" className="btn btn-ghost btn-sm -ml-3">{t('player.exit')}</Link>
          <button className="min-w-0 flex-1 text-left" onClick={() => setOverview(true)}>
            <span className="block truncate font-semibold">{session.title}</span>
            <span className="block font-mono text-xs text-dim">
              {t('player.progress', { time: elapsed, done: logs.length, total: totalSets, step: index + 1, steps: steps.length })}
            </span>
          </button>
          <button className="btn btn-primary btn-sm" onClick={finish}>{t('player.finish')}</button>
        </div>
        <div className="mt-2 flex gap-0.5">
          {steps.map((s, i) => (
            <button
              key={s.id}
              aria-label={t('player.goTo', { n: i + 1 })}
              onClick={() => setIndex(i)}
              className={cx('h-1 flex-1 rounded-full', i === index ? 'bg-[image:var(--brand)]' : (s.kind === 'exercise' ? doneBy(s) >= s.sets : doneBy(s) > 0) ? 'bg-blue' : 'bg-white/10')}
            />
          ))}
        </div>
      </header>

      {step.kind === 'warmup' ? (
        <WarmupStep item={step} session={session} logs={logs} onNext={() => setIndex(Math.min(index + 1, steps.length - 1))} />
      ) : (
        <ExerciseStep key={step.id} item={step} session={session} logs={logs.filter((l) => l.itemId === step.id)} onRest={(s) => s > 0 && setTimer(startTimer(s))} />
      )}

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-ink via-ink/90 to-transparent">
        <div className="mx-auto flex max-w-xl gap-2 px-4 pt-6 pb-2">
          <button className="btn flex-1" disabled={index === 0} onClick={() => setIndex(index - 1)}>{t('player.previous')}</button>
          {index < steps.length - 1 ? (
            <button className="btn flex-1" onClick={() => setIndex(index + 1)}>{t('player.next')}</button>
          ) : (
            <button className="btn btn-primary flex-1" onClick={finish}>{t('player.finishWorkout')}</button>
          )}
        </div>
      </div>
      <RestTimer timer={timer} onChange={setTimer} />

      <Sheet open={overview} onClose={() => setOverview(false)} title={session.title}>
        <ol>
          {steps.map((s, i) => (
            <OverviewRow key={s.id} item={s} n={i + 1} current={i === index} done={doneBy(s)} onClick={() => { setIndex(i); setOverview(false) }} />
          ))}
        </ol>
      </Sheet>
    </div>
  )
}

function OverviewRow({ item, n, current, done, onClick }: { item: WorkoutItem; n: number; current: boolean; done: number; onClick: () => void }) {
  const { byId } = useExercises()
  const { t } = useI18n()
  const name = item.kind === 'warmup' ? t('player.warmupName', { label: item.label ?? '' }) : (byId.get(item.exerciseRef)?.name ?? t('player.exercise'))
  return (
    <li>
      <button className="flex w-full items-center gap-3 py-2.5 text-left" onClick={onClick}>
        <span className={cx('w-5 font-mono text-xs', current ? 'text-blue' : 'text-faint')}>{n}</span>
        <span className={cx('flex-1 truncate', current && 'font-semibold')}>{name}</span>
        {item.kind === 'exercise' && <span className={cx('font-mono text-xs', done >= item.sets ? 'text-blue' : 'text-dim')}>{done}/{item.sets}</span>}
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

function ExerciseStep({ item, session, logs, onRest }: { item: WorkoutItem; session: WorkoutSession; logs: SetLog[]; onRest: (sec: number) => void }) {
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

  return (
    <section>
      {ex && <ExerciseMedia exercise={ex} className="mt-2 aspect-[4/3] w-full rounded-[16px]" />}
      <div className="mt-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="display text-[28px] leading-none">{ex?.name ?? t('player.exercise')}</h1>
          <p className="mt-1.5 font-mono text-[15px] text-dim">{prescription(item, t)}</p>
        </div>
        {ex && <Link className="btn btn-ghost btn-sm -mr-3" to={'/exercise/' + encodeURIComponent(ex.id)}>{t('player.howTo')}</Link>}
      </div>
      {item.notes && <p className="glass mt-3 px-4 py-3 text-[15px]">{item.notes}</p>}

      <div className="mt-4 grid grid-cols-[28px_1fr_1fr_1fr_48px] items-center gap-2">
        <span className="label">{t('player.set')}</span>
        <span className="label">{t('player.last')}</span>
        <span className="label">{unit}</span>
        <span className="label">{t('player.reps')}</span>
        <span />
        {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
          <SetRow
            key={n}
            n={n}
            log={logs.find((l) => l.setNo === n)}
            prev={prev.get(n) ?? prev.get(prev.size)}
            defaultWeight={prev.get(n)?.weight ?? item.targetWeight ?? logs.at(-1)?.weight}
            defaultReps={Number.isFinite(targetReps) ? targetReps : prev.get(n)?.reps}
            onDone={async (weight, reps) => {
              unlockAudio()
              await saveLog({ id: uid(), sessionId: session.id, itemId: item.id, exerciseRef: item.exerciseRef, setNo: n, reps, weight, unit, doneAt: new Date().toISOString() })
              onRest(item.restSec)
            }}
            onUndo={(id) => deleteLog(id)}
          />
        ))}
      </div>
      <button className="btn btn-ghost btn-sm mt-2 w-full" onClick={() => setExtra(extra + 1)}>{t('player.addSet')}</button>
    </section>
  )
}

function SetRow(props: {
  n: number
  log?: SetLog
  prev?: SetLog
  defaultWeight?: number
  defaultReps?: number
  onDone: (weight: number, reps: number) => void
  onUndo: (id: string) => void
}) {
  const { log, prev } = props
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
      <span className="truncate font-mono text-xs text-faint">{prev ? `${prev.weight}×${prev.reps}` : '—'}</span>
      <input
        className={cx('field px-1 text-center font-mono', done && 'opacity-60')}
        inputMode="decimal"
        value={weight}
        disabled={done}
        placeholder="0"
        aria-label={t('player.weightOf', { n: props.n })}
        onChange={(e) => setWeight(e.target.value.replace(',', '.'))}
      />
      <input
        className={cx('field px-1 text-center font-mono', done && 'opacity-60')}
        inputMode="numeric"
        value={reps}
        disabled={done}
        placeholder="0"
        aria-label={t('player.repsOf', { n: props.n })}
        onChange={(e) => setReps(e.target.value)}
      />
      <button
        aria-label={done ? t('player.undoSet', { n: props.n }) : t('player.logSet', { n: props.n })}
        aria-pressed={done}
        className={cx('h-11 rounded-[12px] font-bold', done ? 'bg-blue text-white' : 'bg-white/8 text-faint')}
        onClick={() => (done ? props.onUndo(log.id) : props.onDone(Number(weight) || 0, parseInt(reps, 10) || 0))}
      >
        ✓
      </button>
    </>
  )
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
