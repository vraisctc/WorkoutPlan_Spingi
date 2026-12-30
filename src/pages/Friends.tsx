import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { useWorkouts } from '../lib/hooks'
import { createInvite, listFriends, listShares, removeFriend } from '../lib/repo'
import { shareOrCopy } from './ShareSheet'

export default function Friends() {
  const qc = useQueryClient()
  const friends = useQuery({ queryKey: ['friends'], queryFn: listFriends })
  const shares = useQuery({ queryKey: ['shares'], queryFn: listShares })
  const workouts = useWorkouts()
  const [inviteUrl, setInviteUrl] = useState('')
  const [note, setNote] = useState('')

  const invite = useMutation({
    mutationFn: async () => {
      const url = `${location.origin}/join/${await createInvite()}`
      setInviteUrl(url)
      return shareOrCopy(url, 'Train with me on SPINGI')
    },
    onSuccess: (r) => setNote(r === 'copied' ? 'Link copied. Send it to a friend.' : ''),
  })
  const remove = useMutation({
    mutationFn: removeFriend,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['friends'] })
      qc.invalidateQueries({ queryKey: ['shares'] })
      qc.invalidateQueries({ queryKey: ['workouts'] })
    },
  })

  const list = workouts.data ?? []
  const mine = new Set(list.filter((w) => !w.sharedWithMe).map((w) => w.id))
  return (
    <Page
      title="Friends"
      action={
        <button className="btn btn-primary btn-sm" onClick={() => invite.mutate()} disabled={invite.isPending}>
          Invite
        </button>
      }
    >
      {inviteUrl && (
        <div className="glass mb-3 px-4 py-3">
          <p className="label">Invite link · valid 30 days</p>
          <p className="mt-1 font-mono text-[14px] break-all select-all">{inviteUrl}</p>
          {note && <p className="meta mt-1">{note}</p>}
        </div>
      )}
      <ErrorNote error={invite.error ?? friends.error ?? remove.error} />
      {friends.isLoading ? (
        <Skeleton rows={3} height={72} />
      ) : friends.data?.length ? (
        <ul className="flex flex-col gap-2">
          {friends.data.map((f) => {
            const fromThem = list.filter((w) => w.sharedWithMe && w.ownerId === f.id).length
            const toThem = shares.data?.filter((s) => s.userId === f.id && mine.has(s.workoutId)).length ?? 0
            return (
              <li key={f.id} className="glass flex h-[72px] items-center gap-3 px-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{f.displayName}</p>
                  <p className="meta truncate">
                    {fromThem} shared with you · {toThem} you share
                  </p>
                </div>
                <button
                  className="btn btn-ghost btn-sm -mr-2 text-dim"
                  onClick={() => confirm(`Remove ${f.displayName}? Workouts you share with each other stop being shared.`) && remove.mutate(f.id)}
                >
                  Remove
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <Empty title="No friends yet">Tap Invite and send the link. Once they join, share any saved workout with them.</Empty>
      )}
    </Page>
  )
}
