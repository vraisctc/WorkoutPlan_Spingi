import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorNote, Page } from '../components/Page'
import { createInvite, listAssignments, listClients, listPrograms, removeClient } from '../lib/repo'
import { shareOrCopy } from './ShareSheet'

export default function Clients() {
  const qc = useQueryClient()
  const clients = useQuery({ queryKey: ['clients'], queryFn: listClients })
  const assignments = useQuery({ queryKey: ['assignments'], queryFn: listAssignments })
  const programs = useQuery({ queryKey: ['programs'], queryFn: listPrograms })
  const [inviteUrl, setInviteUrl] = useState('')
  const [note, setNote] = useState('')

  const invite = useMutation({
    mutationFn: async () => {
      const url = `${location.origin}/join/${await createInvite()}`
      setInviteUrl(url)
      return shareOrCopy(url, 'Train with me')
    },
    onSuccess: (r) => setNote(r === 'copied' ? 'Invite link copied. Send it to your client.' : ''),
  })
  const remove = useMutation({
    mutationFn: removeClient,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['assignments'] })
    },
  })

  const titles = new Map(programs.data?.map((p) => [p.id, p.title]))
  return (
    <Page
      title="Clients"
      action={
        <button className="btn btn-accent" onClick={() => invite.mutate()} disabled={invite.isPending}>
          Invite
        </button>
      }
    >
      {inviteUrl && (
        <div className="mt-2 rounded-md bg-floor p-3">
          <p className="label">Invite link · valid 30 days</p>
          <p className="mt-1 font-mono text-sm break-all select-all">{inviteUrl}</p>
          {note && <p className="mt-1 text-sm text-accent">{note}</p>}
        </div>
      )}
      <ErrorNote error={invite.error ?? clients.error ?? remove.error} />
      <ul className="mt-3">
        {clients.data?.map((c) => {
          const theirs = assignments.data?.filter((a) => a.clientId === c.id).map((a) => titles.get(a.programId)).filter(Boolean) ?? []
          return (
            <li key={c.id} className="flex items-start gap-3 py-3" style={{ boxShadow: '0 1px 0 #ffffff0d' }}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.displayName}</p>
                <p className="mt-0.5 truncate font-mono text-xs text-dim">{theirs.length ? theirs.join(' · ') : 'No programs assigned'}</p>
              </div>
              <button
                className="btn btn-ghost px-2 py-1 text-sm"
                onClick={() => confirm(`Remove ${c.displayName}? Their assigned programs are unassigned.`) && remove.mutate(c.id)}
              >
                Remove
              </button>
            </li>
          )
        })}
      </ul>
      {clients.isSuccess && !clients.data.length && (
        <Empty title="No clients yet">
          Tap Invite and send the link. Once they sign up, assign programs from a program's <Link className="text-accent" to="/programs">Share</Link> button.
        </Empty>
      )}
    </Page>
  )
}
