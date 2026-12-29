import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorNote } from '../components/Page'
import { Sheet } from '../components/Sheet'
import { listAssignments, listClients, setAssigned, shareToken } from '../lib/repo'
import type { Program } from '../lib/types'

export async function shareOrCopy(url: string, title: string): Promise<'shared' | 'copied'> {
  if (navigator.share) {
    try {
      await navigator.share({ title, url })
      return 'shared'
    } catch {
      /* cancelled: fall through to copy */
    }
  }
  await navigator.clipboard.writeText(url)
  return 'copied'
}

export function ShareSheet({ program, onClose }: { program: Program; onClose: () => void }) {
  const qc = useQueryClient()
  const clients = useQuery({ queryKey: ['clients'], queryFn: listClients })
  const assignments = useQuery({ queryKey: ['assignments'], queryFn: listAssignments })
  const [note, setNote] = useState('')
  const assignedTo = new Set(assignments.data?.filter((a) => a.programId === program.id).map((a) => a.clientId))

  const toggle = useMutation({
    mutationFn: ({ clientId, on }: { clientId: string; on: boolean }) => setAssigned(program.id, clientId, on),
    onSettled: () => qc.invalidateQueries({ queryKey: ['assignments'] }),
  })
  const link = useMutation({
    mutationFn: async () => {
      const token = await shareToken(program.id)
      return shareOrCopy(`${location.origin}/import/${token}`, program.title)
    },
    onSuccess: (r) => setNote(r === 'copied' ? 'Link copied.' : ''),
  })

  return (
    <Sheet open onClose={onClose} title="Share program">
      <h3 className="label mt-1">Assign to clients</h3>
      <p className="mt-1 text-sm text-dim">They see it under Programs and get your edits automatically.</p>
      <ul className="mt-2">
        {clients.data?.map((c) => {
          const on = assignedTo.has(c.id)
          return (
            <li key={c.id}>
              <label className="flex items-center gap-3 py-2.5">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[var(--color-accent)]"
                  checked={on}
                  onChange={() => toggle.mutate({ clientId: c.id, on: !on })}
                />
                <span className="flex-1">{c.displayName}</span>
              </label>
            </li>
          )
        })}
      </ul>
      {clients.isSuccess && !clients.data.length && (
        <p className="py-2 text-sm text-dim">
          No clients yet. <Link className="text-accent" to="/clients" onClick={onClose}>Invite one</Link>.
        </p>
      )}
      <ErrorNote error={toggle.error ?? clients.error} />

      <h3 className="label mt-6">Or send a copy</h3>
      <p className="mt-1 text-sm text-dim">Anyone signed in with the link gets their own copy to keep and edit. Later edits are not sent.</p>
      <button className="btn mt-2 w-full" onClick={() => link.mutate()} disabled={link.isPending}>
        Share copy link
      </button>
      {note && <p className="mt-2 text-sm text-accent">{note}</p>}
      <ErrorNote error={link.error} />
    </Sheet>
  )
}
