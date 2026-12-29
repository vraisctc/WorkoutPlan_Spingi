import { useQuery } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useSearchParams } from 'react-router-dom'
import { Empty, ErrorNote, Page } from '../components/Page'
import { db } from '../lib/db'
import { listPrograms } from '../lib/repo'
import { WEEKDAYS, isoWeekday } from '../lib/util'

export default function Today() {
  const programs = useQuery({ queryKey: ['programs'], queryFn: listPrograms })
  const active = useLiveQuery(() => db.active.get('active'))
  const recent = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().limit(8).toArray()) ?? []
  const [params] = useSearchParams()
  const justDone = params.get('done')
  const finishedSets = useLiveQuery(() => (justDone ? db.logs.where('sessionId').equals(justDone).count() : 0), [justDone])
  const wd = isoWeekday()
  const today = (programs.data ?? []).flatMap((p) => p.days.filter((d) => d.weekdays.includes(wd)).map((d) => ({ p, d })))
  const others = (programs.data ?? []).flatMap((p) => p.days.filter((d) => !d.weekdays.includes(wd) && d.items.length).map((d) => ({ p, d })))

  return (
    <Page title={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}>
      <ErrorNote error={programs.error} />
      {justDone && (
        <div className="mt-2 rounded-md bg-accent px-4 py-3 text-accent-ink">
          <p className="font-bold">Workout done.</p>
          <p className="text-sm">{finishedSets ?? 0} sets logged. Nice work.</p>
        </div>
      )}
      {active && !active.session.finishedAt && (
        <Link to={`/workout/${active.session.programId}/${active.session.dayId}`} className="mt-3 block rounded-md bg-rack px-4 py-3">
          <span className="label text-accent">In progress</span>
          <span className="mt-0.5 block text-lg font-semibold">Resume {active.session.dayName}</span>
        </Link>
      )}

      <section className="mt-5">
        <h2 className="label mb-1">Scheduled · {WEEKDAYS[wd - 1]}</h2>
        {today.length ? (
          <ul>
            {today.map(({ p, d }) => (
              <DayLink key={d.id} to={`/workout/${p.id}/${d.id}`} title={d.name} sub={`${p.title} · ${d.items.filter((i) => i.kind === 'exercise').length} exercises`} primary />
            ))}
          </ul>
        ) : (
          programs.isSuccess && <p className="py-2 text-dim">{programs.data.length ? 'Rest day. Or pick any workout below.' : ''}</p>
        )}
      </section>

      {programs.isSuccess && !programs.data.length && (
        <Empty title="Nothing to train yet">
          <Link className="text-accent" to="/programs">Build a program</Link> or ask your coach for an invite link.
        </Empty>
      )}

      {others.length > 0 && (
        <section className="mt-6">
          <h2 className="label mb-1">Other workouts</h2>
          <ul>
            {others.map(({ p, d }) => (
              <DayLink key={d.id} to={`/workout/${p.id}/${d.id}`} title={d.name} sub={`${p.title}${d.weekdays.length ? ' · ' + d.weekdays.map((w) => WEEKDAYS[w - 1]).join(' ') : ''}`} />
            ))}
          </ul>
        </section>
      )}

      {recent.some((s) => s.finishedAt) && (
        <section className="mt-6">
          <h2 className="label mb-1">History</h2>
          <ul className="font-mono text-sm">
            {recent
              .filter((s) => s.finishedAt)
              .map((s) => (
                <li key={s.id} className="flex justify-between py-1.5 text-dim">
                  <span className="text-chalk">{s.dayName}</span>
                  <span>{new Date(s.startedAt).toLocaleDateString()}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </Page>
  )
}

function DayLink({ to, title, sub, primary }: { to: string; title: string; sub: string; primary?: boolean }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 py-3 active:opacity-70" style={{ boxShadow: '0 1px 0 #ffffff0d' }}>
        <span className="min-w-0 flex-1">
          <span className={primary ? 'block text-xl font-bold' : 'block font-semibold'}>{title}</span>
          <span className="block truncate font-mono text-xs text-dim">{sub}</span>
        </span>
        <span className={primary ? 'btn btn-accent px-4 py-2 text-sm' : 'font-mono text-sm text-faint'}>{primary ? 'Start' : '›'}</span>
      </Link>
    </li>
  )
}
