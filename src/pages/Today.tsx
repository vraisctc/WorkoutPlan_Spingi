import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { InstallTile } from '../components/InstallTile'
import { Mascot } from '../components/Mascot'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { FloatingAction, WorkoutCard } from '../components/WorkoutBits'
import { db } from '../lib/db'
import { useWorkouts } from '../lib/hooks'
import { useI18n, weekdayNames } from '../lib/i18n'
import { isoWeekday } from '../lib/util'

export default function Today() {
  const { t, lang } = useI18n()
  const workouts = useWorkouts()
  const nav = useNavigate()
  const active = useLiveQuery(() => db.active.get('active'))
  const recent = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().limit(8).toArray()) ?? []
  const [params] = useSearchParams()
  const justDone = params.get('done')
  const finishedSets = useLiveQuery(() => (justDone ? db.logs.where('sessionId').equals(justDone).count() : 0), [justDone])
  const wd = isoWeekday()
  const list = workouts.data ?? []
  const today = list.filter((w) => w.weekdays.includes(wd) && w.items.length)
  const [pick, setPick] = useState<string | null>(null)
  const selected = today.find((w) => w.id === pick) ?? today[0]
  const resume = active && !active.session.finishedAt ? active.session : null
  const loggedSets = useLiveQuery(() => (resume ? db.logs.where('sessionId').equals(resume.id).count() : 0), [resume?.id])

  return (
    <Page
      title={new Date().toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'short' })}
      // The wordmark sits on black; screen blending drops the black on the dark page.
      lead={<img src="/brand/wordmark.webp" alt="SPINGI" width={76} height={24} className="h-6 w-auto mix-blend-screen" />}
      before={<Mascot />}
    >
      <InstallTile />
      <ErrorNote error={workouts.error} />
      {justDone && (
        <div className="glass mb-3 px-4 py-3">
          <p className="display brand-text text-[24px]">{t('today.done')}</p>
          <p className="meta">{t('today.doneBody', { n: finishedSets ?? 0 })}</p>
        </div>
      )}
      {resume && (
        <div className="mb-6">
          <WorkoutCard
            w={list.find((w) => w.id === resume.workoutId) ?? { id: resume.workoutId, ownerId: '', title: resume.title, description: '', weekdays: [], items: [], updatedAt: '' }}
            selected
            tag={t('today.inProgress')}
            meta={t('today.progressMeta', {
              n: loggedSets ?? 0,
              // Just the time when it started today; otherwise the day too ("Tue 3:36 PM").
              time: new Date(resume.startedAt).toLocaleString(lang, {
                ...(new Date(resume.startedAt).toDateString() === new Date().toDateString() ? {} : { weekday: 'short' }),
                hour: 'numeric',
                minute: '2-digit',
              }),
            })}
            action={<span className="btn btn-sm shrink-0 bg-white/90 text-ink">{t('today.resume')}</span>}
            onSelect={() => nav(`/train/${resume.workoutId}`)}
          />
        </div>
      )}

      <h2 className="label mb-2">{t('today.scheduled', { day: weekdayNames(lang, 'long')[wd - 1] })}</h2>
      {workouts.isLoading && !list.length ? (
        <Skeleton rows={2} height={150} />
      ) : today.length ? (
        <ul className="flex flex-col gap-3">
          {today.map((w) => (
            <li key={w.id}>
              <WorkoutCard w={w} selected={!resume && w.id === selected?.id} onSelect={() => (w.id === selected?.id ? nav(`/workouts?w=${w.id}&tab=details`) : setPick(w.id))} />
            </li>
          ))}
        </ul>
      ) : list.length ? (
        <div className="glass flex h-[72px] items-center justify-between pr-3 pl-4">
          <span className="text-dim">{t('today.restDay')}</span>
          <Link to="/workouts" className="btn btn-sm">
            {t('today.pick')}
          </Link>
        </div>
      ) : (
        <Empty title={t('today.emptyTitle')}>
          <Link className="text-chalk underline" to="/workout/new">
            {t('today.build')}
          </Link>{' '}
          {t('today.orShare')}
        </Empty>
      )}

      {recent.some((s) => s.finishedAt) && (
        <section className="mt-8">
          <h2 className="label mb-2">{t('today.history')}</h2>
          <ul className="glass px-4 py-1">
            {recent
              .filter((s) => s.finishedAt)
              .map((s) => (
                <li key={s.id} className="flex h-11 items-center justify-between gap-3 text-[15px]">
                  <span className="truncate">{s.title}</span>
                  <span className="meta shrink-0">{new Date(s.startedAt).toLocaleDateString(lang, { day: 'numeric', month: 'short' })}</span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {selected && !resume && <FloatingAction to={`/train/${selected.id}`} label={t('workout.start')} />}
    </Page>
  )
}
