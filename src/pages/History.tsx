import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Empty, Page, Skeleton } from '../components/Page'
import { ProfileThemeProvider } from '../components/ProfileTheme'
import { myTheme } from '../components/ProfileView'
import { DonePanel } from '../components/WorkoutDone'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { useI18n } from '../lib/i18n'
import { workoutTime } from '../lib/stats'
import { SEP } from '../lib/util'

/** Every finished workout, newest first, by month, in your profile theme. Tap one for its card (time, volume). */
export default function History() {
  const { t, lang } = useI18n()
  const mine = myTheme(useAuth().profile)
  const [open, setOpen] = useState<string | null>(null)
  const data = useLiveQuery(async () => {
    const sessions = (await db.sessions.orderBy('startedAt').reverse().toArray()).filter((s) => s.finishedAt)
    const sets = new Map<string, number>()
    await db.logs.each((l) => l.exerciseRef !== 'warmup' && sets.set(l.sessionId, (sets.get(l.sessionId) ?? 0) + 1))
    return { sessions, sets }
  })
  const month = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' })
  const day = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' })

  const groups: { label: string; items: NonNullable<typeof data>['sessions'] }[] = []
  for (const s of data?.sessions ?? []) {
    const label = month.format(new Date(s.startedAt))
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] })
    groups.at(-1)!.items.push(s)
  }

  return (
    <ProfileThemeProvider themeId={mine.theme} accentId={mine.accent}>
      <Page title={t('profile.workoutsDone')} back backTo="/profile" titleClassName="pth-display pth-text">
        <div className="pth-text">
          {!data ? (
            <Skeleton rows={4} height={56} className="pth-card" />
          ) : !groups.length ? (
            <Empty title={t('history.empty')} className="pth-card" />
          ) : (
            groups.map((g) => (
              <section key={g.label} className="mb-6">
                <h2 className="pth-section mb-2">{g.label}</h2>
                <ul className="pth-card px-1 py-1">
                  {g.items.map((s) => {
                    const time = workoutTime(new Date(s.finishedAt!).getTime() - new Date(s.startedAt).getTime())
                    return (
                      <li key={s.id}>
                        <button
                          className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-[12px] px-3 text-left active:bg-white/[0.05]"
                          onClick={() => setOpen(s.id)}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[16px] font-semibold">{s.title || t('player.exercise')}</span>
                            <span className="pth-meta block truncate">
                              {`${time.value}${time.unit ? ' ' + time.unit : ''}`}
                              {SEP}
                              {t('done.sets', { n: data.sets.get(s.id) ?? 0 })}
                            </span>
                          </span>
                          <span className="pth-meta shrink-0">{day.format(new Date(s.startedAt))}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
        {open && <DonePanel key={open} sessionId={open} onClose={() => setOpen(null)} />}
      </Page>
    </ProfileThemeProvider>
  )
}
