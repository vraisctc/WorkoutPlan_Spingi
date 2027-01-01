import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PanelLink } from '../components/PanelLink'
import { usePanelNav } from '../lib/panel'
import { Avatar } from '../components/Avatar'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { Sheet, useSheetValue } from '../components/Sheet'
import { FloatingAction, ItemLine, WorkoutCard, exerciseCount, workoutMeta } from '../components/WorkoutBits'
import { useAuth } from '../lib/auth'
import { useWorkouts } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { copyWorkout, deleteWorkout } from '../lib/repo'
import type { Workout } from '../lib/types'
import { SEP, cx } from '../lib/util'
import { ShareSheet } from './ShareSheet'
import { DonePanel } from '../components/WorkoutDone'

type Tab = 'overview' | 'details'

/** By the first training day of the week, then name; unscheduled ones last. */
const byWeek = (a: Workout, b: Workout) => (Math.min(...a.weekdays, 8) - Math.min(...b.weekdays, 8)) || a.title.localeCompare(b.title)

/** Overview (selectable cards) and Details (the selected workout's exercises), as two tabs. */
export default function Workouts() {
  const { t } = useI18n()
  const workouts = useWorkouts()
  const [params, setParams] = useSearchParams()
  const list = workouts.data ?? []
  const mine = list.filter((w) => !w.sharedWithMe).sort(byWeek)
  const shared = list.filter((w) => w.sharedWithMe).sort(byWeek)
  const selected = list.find((w) => w.id === params.get('w')) ?? mine[0] ?? shared[0]
  const tab: Tab = params.get('tab') === 'details' ? 'details' : 'overview'
  const done = params.get('done')
  // Fade Details in only when the user switches to it here (not when arriving by a back swipe).
  const switched = useRef(false)
  const go = (next: { w?: string; tab?: Tab }) => (
    next.tab && next.tab !== tab && (switched.current = true),
    setParams({ w: next.w ?? selected?.id ?? '', ...((next.tab ?? tab) === 'details' ? { tab: 'details' } : {}) }, { replace: true })
  )
  const [menuFor, setMenuFor] = useState<Workout | null>(null)
  const [menuShown, menuOpen] = useSheetValue(menuFor)
  const [shareFor, setShareFor] = useState<Workout | null>(null)
  const [shareShown, shareOpen] = useSheetValue(shareFor)

  const card = (w: Workout) => (
    <li key={w.id}>
      <WorkoutCard
        w={w}
        selected={w.id === selected?.id}
        onSelect={() => go(w.id === selected?.id ? { tab: 'details' } : { w: w.id })}
        onMore={() => setMenuFor(w)}
      />
    </li>
  )

  return (
    <Page
      title={t('workouts.title')}
      action={
        <PanelLink to="/workout/new" className="btn btn-bar">
          {t('workouts.new')}
        </PanelLink>
      }
    >
      <Tabs tab={tab} onChange={(next) => go({ tab: next })} />
      <ErrorNote error={workouts.error} />
      {workouts.isLoading && !list.length ? (
        <Skeleton rows={3} height={150} />
      ) : !list.length ? (
        <Empty title={t('workouts.emptyTitle')}>{t('workouts.emptyBody')}</Empty>
      ) : tab === 'overview' ? (
        <>
          <ul className="flex flex-col gap-3">{mine.map(card)}</ul>
          {shared.length > 0 && (
            <>
              <h2 className="label mt-6 mb-2">{t('workouts.shared')}</h2>
              <ul className="flex flex-col gap-3">{shared.map(card)}</ul>
            </>
          )}
        </>
      ) : selected ? (
        <Details w={selected} animate={switched.current} onShare={() => setShareFor(selected)} />
      ) : (
        <Empty title={t('workouts.pickOne')} />
      )}

      {done && <DonePanel key={done} sessionId={done} onClose={() => go({})} />}
      {selected && !done && <FloatingAction to={`/train/${selected.id}`} label={t('workout.start')} disabled={!exerciseCount(selected)} />}
      {menuShown && <ActionSheet w={menuShown} open={menuOpen} onClose={() => setMenuFor(null)} onShare={() => (setShareFor(menuShown), setMenuFor(null))} />}
      {shareShown && <ShareSheet workout={shareShown} open={shareOpen} onClose={() => setShareFor(null)} />}
    </Page>
  )
}

/** Underline tabs, sticky under the top bar. */
function Tabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const { t } = useI18n()
  return (
    <div role="tablist" className="sticky top-[calc(max(env(safe-area-inset-top),12px)+56px)] z-10 -mx-4 mb-3 flex gap-7 bg-ink/80 px-4 backdrop-blur-xl">
      {(['overview', 'details'] as const).map((k) => (
        <button
          key={k}
          role="tab"
          aria-selected={tab === k}
          onClick={() => onChange(k)}
          className={cx('relative h-11 text-[17px] font-semibold transition-colors duration-[165ms]', tab === k ? 'text-chalk' : 'text-faint')}
        >
          {t(k === 'overview' ? 'workouts.overview' : 'workouts.details')}
          <span
            className={cx('absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[image:var(--brand)] transition-opacity duration-[220ms]', tab === k ? 'opacity-100' : 'opacity-0')}
          />
        </button>
      ))}
    </div>
  )
}

function Details({ w, onShare, animate }: { w: Workout; onShare: () => void; animate: boolean }) {
  const { t, dayLabel } = useI18n()
  const { cloud } = useAuth()
  let n = 0
  return (
    <section className={animate ? 'tab-in' : undefined}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="label">{dayLabel(w.weekdays)}</p>
          <h2 className="display mt-1 text-[30px] leading-none">{w.title || t('workout.untitled')}</h2>
          <p className="meta mt-1.5 flex items-center gap-1.5">
            {w.sharedWithMe && w.ownerName && <Avatar name={w.ownerName} url={w.ownerAvatar} size={16} />}
            {workoutMeta(w, t)}
            {w.sharedWithMe && w.ownerName ? `${SEP}${t('workout.from', { name: w.ownerName })}` : ''}
          </p>
        </div>
        {!w.sharedWithMe && (
          <div className="flex gap-1.5">
            {cloud && (
              <button className="btn btn-sm" onClick={onShare}>
                {t('share')}
              </button>
            )}
            <PanelLink className="btn btn-sm" to={`/workout/${w.id}/edit`}>
              {t('edit')}
            </PanelLink>
          </div>
        )}
      </div>
      {w.description && <p className="mt-3 text-dim">{w.description}</p>}
      {w.items.length ? (
        <ul className="glass mt-3 px-2 py-1">
          {w.items.map((i) => (
            <ItemLine key={i.id} item={i} n={i.kind === 'exercise' || i.kind === 'circuit' ? ++n : n} />
          ))}
        </ul>
      ) : (
        <p className="glass mt-3 px-4 py-6 text-center text-dim">{t('workouts.noExercises')}</p>
      )}
    </section>
  )
}

/** The card's ⋯ menu: Edit / Share / Duplicate / Delete, or Copy for a friend's workout. */
function ActionSheet({ w, open, onClose, onShare }: { w: Workout; open: boolean; onClose: () => void; onShare: () => void }) {
  const { t } = useI18n()
  const { cloud } = useAuth()
  const { forward } = usePanelNav()
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ['workouts'] })
  const copy = useMutation({
    mutationFn: () => copyWorkout(w, t(w.sharedWithMe ? 'workouts.myCopyTitle' : 'workouts.copyTitle', { title: w.title })),
    onSuccess: (c) => {
      refresh()
      onClose()
      forward(`/workout/${c.id}/edit`)
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteWorkout(w.id),
    onSuccess: () => {
      qc.setQueryData<Workout[]>(['workouts'], (l) => l?.filter((x) => x.id !== w.id))
      refresh()
      onClose()
    },
  })
  const item = 'flex h-[52px] w-full items-center px-1 text-left text-[17px] active:opacity-70'
  return (
    <Sheet open={open} onClose={onClose} title={w.title || t('workout.untitled')}>
      <div className="flex flex-col">
        {w.sharedWithMe ? (
          <button className={item} onClick={() => copy.mutate()} disabled={copy.isPending}>
            {t('copy')}
          </button>
        ) : (
          <>
            <PanelLink className={item} to={`/workout/${w.id}/edit`} onClick={onClose}>
              {t('edit')}
            </PanelLink>
            {cloud && (
              <button className={item} onClick={onShare}>
                {t('share')}
              </button>
            )}
            <button className={item} onClick={() => copy.mutate()} disabled={copy.isPending}>
              {t('workouts.duplicate')}
            </button>
            <button className={cx(item, 'text-warn')} onClick={() => confirm(t('workouts.confirmDelete', { title: w.title })) && remove.mutate()} disabled={remove.isPending}>
              {t('workouts.delete')}
            </button>
          </>
        )}
      </div>
      <ErrorNote error={copy.error ?? remove.error} />
    </Sheet>
  )
}
