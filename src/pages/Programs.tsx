import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { Empty, ErrorNote, Page } from '../components/Page'
import { listPrograms, newProgram } from '../lib/repo'
import type { Program } from '../lib/types'
import { WEEKDAYS } from '../lib/util'

export default function Programs() {
  const nav = useNavigate()
  const programs = useQuery({ queryKey: ['programs'], queryFn: listPrograms })
  const create = useMutation({ mutationFn: () => newProgram(), onSuccess: (p) => nav('/program/' + p.id) })

  const assigned = programs.data?.filter((p) => p.assigned) ?? []
  const mine = programs.data?.filter((p) => !p.assigned) ?? []

  return (
    <Page
      title="Programs"
      action={
        <button className="btn btn-accent" onClick={() => create.mutate()} disabled={create.isPending}>
          New
        </button>
      }
    >
      <ErrorNote error={programs.error ?? create.error} />
      {assigned.length > 0 && <ProgramGroup title="From your coach" list={assigned} />}
      {mine.length > 0 && <ProgramGroup title={assigned.length ? 'Your own' : 'Your programs'} list={mine} />}
      {programs.isSuccess && !programs.data.length && (
        <Empty title="No programs yet">Tap New to build your first one: add days, pick exercises, set sets and reps.</Empty>
      )}
    </Page>
  )
}

function ProgramGroup({ title, list }: { title: string; list: Program[] }) {
  return (
    <section className="mt-4">
      <h2 className="label mb-1">{title}</h2>
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <Link to={'/program/' + p.id} className="block py-3 active:opacity-70" style={{ boxShadow: '0 1px 0 #ffffff0d' }}>
              <span className="block text-[17px] font-semibold">{p.title || 'Untitled'}</span>
              <span className="mt-0.5 block font-mono text-xs text-dim">{summary(p)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function summary(p: Program) {
  const ex = p.days.reduce((n, d) => n + d.items.filter((i) => i.kind === 'exercise').length, 0)
  const days = [...new Set(p.days.flatMap((d) => d.weekdays))].sort().map((d) => WEEKDAYS[d - 1])
  return [
    `${p.days.length} day${p.days.length === 1 ? '' : 's'}`,
    `${ex} exercise${ex === 1 ? '' : 's'}`,
    days.length ? days.join(' ') : null,
    p.assigned && p.ownerName ? `by ${p.ownerName}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
