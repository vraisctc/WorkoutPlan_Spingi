import { SEP } from '../lib/util'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/util'
import { db } from '../lib/db'
import { useUnit } from '../lib/hooks'
import { useI18n } from '../lib/i18n'
import { totalVolume, workoutTime } from '../lib/stats'

/**
 * Right after Finish, on Workouts: the card alone in the middle of the screen, over a blurred,
 * dimmed page (the nav stays usable). ✕ fades it away.
 */
export function DonePanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    if (!closing) return
    const id = setTimeout(onClose, 200)
    return () => clearTimeout(id)
  }, [closing, onClose])
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => void (document.body.style.overflow = prev)
  }, [])
  return createPortal(
    <div
      className={cx('done-panel pt-safe fixed inset-0 z-[29] flex items-center justify-center bg-ink/55 px-5 backdrop-blur-2xl', closing && 'is-closing')}
      style={{ paddingBottom: 'calc(var(--nav-h) + max(env(safe-area-inset-bottom), 12px) + 12px)' }}
    >
      <div className="w-full max-w-md">
        <WorkoutDone sessionId={sessionId} onClose={() => setClosing(true)} />
      </div>
    </div>,
    document.body,
  )
}

/** A big square card with the waving mascot, the time and the volume. */
export function WorkoutDone({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { t, lang } = useI18n()
  const [unit] = useUnit()
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId)
    if (!session) return null
    const logs = await db.logs.where('sessionId').equals(sessionId).toArray()
    const workout = await db.workouts.get(session.workoutId)
    return { session, logs, items: workout?.items ?? [] }
  }, [sessionId])
  if (!data) return null
  const { session, logs, items } = data
  const time = workoutTime(new Date(session.finishedAt ?? Date.now()).getTime() - new Date(session.startedAt).getTime())
  const volume = totalVolume(logs, items, unit)
  const sets = logs.filter((l) => l.exerciseRef !== 'warmup').length

  return (
    <section className="workout-card is-selected done-in relative flex aspect-square w-full flex-col overflow-hidden p-5" aria-label={t('done.great')}>
      <button className="btn btn-bar absolute top-4 right-4 w-10 px-0" aria-label={t('done.close')} onClick={onClose}>
        ✕
      </button>
      <WavingMascot />
      <div className="mt-auto">
        <p className="display text-[54px] leading-[0.9] text-chalk">{t('done.great')}</p>
        <p className="meta mt-2 truncate text-chalk/75">
          {session.title}{SEP}{t('done.sets', { n: sets })}
        </p>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3">
        <div>
          <dt className="label text-chalk/70">{t('done.time')}</dt>
          <dd className="display mt-1 text-[38px]">
            {time.value}
            {time.unit && <span className="ml-1 text-[20px] text-chalk/70">{time.unit}</span>}
          </dd>
        </div>
        <div>
          <dt className="label text-chalk/70">{t('done.volume')}</dt>
          <dd className="display mt-1 text-[38px]">
            {new Intl.NumberFormat(lang).format(volume)}
            <span className="ml-1 text-[20px] text-chalk/70">{unit}</span>
          </dd>
        </div>
      </dl>
    </section>
  )
}

/** The mascot waving, in a small round window. A still with Reduce Motion or when video won't play. */
function WavingMascot() {
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const video = useRef<HTMLVideoElement>(null)
  // Low Power Mode refuses autoplay: show the still then.
  useEffect(() => void video.current?.play().catch(() => setStill(true)), [])
  const box = 'h-[104px] w-[104px] shrink-0 overflow-hidden rounded-full bg-[#4a4c4d] shadow-[0_8px_24px_rgba(0,0,0,0.35)]'
  return (
    <div className={box}>
      {still ? (
        <img src="/mascot/wave.webp" alt="" className="h-full w-full object-cover" />
      ) : (
        <video
          src="/mascot/wave.mp4"
          poster="/mascot/wave.webp"
          className="h-full w-full object-cover"
          autoPlay
          loop
          muted
          playsInline
          aria-hidden
          onError={() => setStill(true)}
          ref={video}
        />
      )}
    </div>
  )
}
