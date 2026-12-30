import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorNote } from '../components/Page'
import { Sheet } from '../components/Sheet'
import { listFriends, listShares, setShared, shareToken } from '../lib/repo'
import type { Workout } from '../lib/types'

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

export function ShareSheet({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const qc = useQueryClient()
  const friends = useQuery({ queryKey: ['friends'], queryFn: listFriends })
  const shares = useQuery({ queryKey: ['shares'], queryFn: listShares })
  const [note, setNote] = useState('')
  const sharedWith = new Set(shares.data?.filter((s) => s.workoutId === workout.id).map((s) => s.userId))

  const toggle = useMutation({
    mutationFn: ({ friendId, on }: { friendId: string; on: boolean }) => setShared(workout.id, friendId, on),
    onSettled: () => qc.invalidateQueries({ queryKey: ['shares'] }),
  })
  const link = useMutation({
    mutationFn: async () => {
      const token = await shareToken(workout.id)
      return shareOrCopy(`${location.origin}/import/${token}`, `${workout.title} · SPINGI`)
    },
    onSuccess: (r) => setNote(r === 'copied' ? 'Link copied.' : ''),
  })

  return (
    <Sheet open onClose={onClose} title={`Share “${workout.title}”`}>
      <h3 className="label mt-1">With friends</h3>
      <p className="mt-1 text-[15px] text-dim">They see it under Workouts and get your saved edits automatically.</p>
      <ul className="mt-2">
        {friends.data?.map((f) => {
          const on = sharedWith.has(f.id)
          return (
            <li key={f.id}>
              <button
                className="flex h-[52px] w-full items-center gap-3 text-left"
                aria-pressed={on}
                disabled={toggle.isPending || shares.isLoading}
                onClick={() => toggle.mutate({ friendId: f.id, on: !on })}
              >
                <span className="flex-1 truncate">{f.displayName}</span>
                <span className={on ? 'chip bg-blue/25 font-semibold text-chalk' : 'chip'} aria-hidden>
                  {on ? 'Shared' : 'Share'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {friends.isSuccess && !friends.data.length && (
        <p className="py-2 text-[15px] text-dim">
          No friends yet.{' '}
          <Link className="text-chalk underline" to="/friends" onClick={onClose}>
            Invite one
          </Link>
          .
        </p>
      )}
      <ErrorNote error={toggle.error ?? friends.error} />

      <h3 className="label mt-6">Or send a copy</h3>
      <p className="mt-1 text-[15px] text-dim">Anyone signed in with the link gets their own copy to keep and edit. Later edits are not sent.</p>
      <button className="btn mt-3 w-full" onClick={() => link.mutate()} disabled={link.isPending}>
        Share copy link
      </button>
      {note && <p className="mt-2 text-[15px] text-dim">{note}</p>}
      <ErrorNote error={link.error} />
    </Sheet>
  )
}
