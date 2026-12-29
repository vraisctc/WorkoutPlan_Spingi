import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Empty, ErrorNote, Page } from '../components/Page'
import { acceptInvite, copyProgram, getSharedProgram } from '../lib/repo'
import { summary } from './Programs'

/** /join/:code — link the signed-in user to the coach who made the invite. */
export function Join() {
  const { code } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const join = useMutation({
    mutationFn: () => acceptInvite(code!),
    onSuccess: () => {
      qc.invalidateQueries()
      setTimeout(() => nav('/programs', { replace: true }), 1200)
    },
  })
  useEffect(() => {
    join.mutate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])
  return (
    <Page title="Join your coach">
      {join.isPending && <p className="mt-6 text-dim">Connecting…</p>}
      {join.isSuccess && <Empty title="You're connected">Programs your coach assigns will appear under Programs.</Empty>}
      <ErrorNote error={join.error} />
    </Page>
  )
}

/** /import/:token — save a copy of a shared program. */
export function ImportProgram() {
  const { token } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const shared = useQuery({ queryKey: ['shared', token], queryFn: () => getSharedProgram(token!) })
  const save = useMutation({
    mutationFn: () => copyProgram(shared.data!),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ['programs'] })
      nav('/program/' + p.id, { replace: true })
    },
  })
  return (
    <Page title="Shared program">
      <ErrorNote error={shared.error ?? save.error} />
      {shared.isSuccess && !shared.data && <Empty title="This link no longer works" />}
      {shared.data && (
        <div className="mt-4">
          <p className="text-2xl font-bold">{shared.data.title}</p>
          <p className="mt-1 font-mono text-xs text-dim">{summary(shared.data)}</p>
          {shared.data.description && <p className="mt-3 text-dim">{shared.data.description}</p>}
          <ul className="mt-4 text-sm">
            {shared.data.days.map((d) => (
              <li key={d.id} className="py-1">
                {d.name} <span className="font-mono text-xs text-faint">· {d.items.filter((i) => i.kind === 'exercise').length} exercises</span>
              </li>
            ))}
          </ul>
          <button className="btn btn-accent mt-6 w-full" onClick={() => save.mutate()} disabled={save.isPending}>
            Save a copy to my programs
          </button>
        </div>
      )}
    </Page>
  )
}
