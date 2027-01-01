import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { ErrorNote } from '../components/Page'
import { Sheet } from '../components/Sheet'
import { useI18n } from '../lib/i18n'
import { listPeople, listShares, setShared, shareToken } from '../lib/repo'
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

/** Share a saved workout with your followers, or send a copy link. */
export function ShareSheet({ workout, open = true, onClose }: { workout: Workout; open?: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const people = useQuery({ queryKey: ['people'], queryFn: listPeople })
  const shares = useQuery({ queryKey: ['shares'], queryFn: listShares })
  const [note, setNote] = useState('')
  const sharedWith = new Set(shares.data?.filter((s) => s.workoutId === workout.id).map((s) => s.userId))
  const followers = people.data?.followers ?? []

  const toggle = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => setShared(workout.id, id, on),
    onSettled: () => qc.invalidateQueries({ queryKey: ['shares'] }),
  })
  const link = useMutation({
    mutationFn: async () => {
      const token = await shareToken(workout.id)
      return shareOrCopy(`${location.origin}/import/${token}`, `${workout.title} – SPINGI`)
    },
    onSuccess: (r) => setNote(r === 'copied' ? t('share.copied') : ''),
  })

  return (
    <Sheet open={open} onClose={onClose} title={t('share.title', { title: workout.title })}>
      <h3 className="label mt-1">{t('share.followers')}</h3>
      <p className="mt-1 text-[15px] text-dim">{t('share.followersBody')}</p>
      <ul className="mt-2">
        {followers.map((f) => {
          const on = sharedWith.has(f.id)
          const name = f.displayName || t('people.unnamed')
          return (
            <li key={f.id}>
              <button
                className="flex h-[56px] w-full items-center gap-3 text-left"
                aria-pressed={on}
                disabled={toggle.isPending || shares.isLoading}
                onClick={() => toggle.mutate({ id: f.id, on: !on })}
              >
                <Avatar name={name} url={f.avatarUrl} size={36} />
                <span className="flex-1 truncate">{name}</span>
                <span className={on ? 'chip bg-blue/45 font-semibold text-white' : 'chip'} aria-hidden>
                  {on ? t('share.shared') : t('share')}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {people.isSuccess && !followers.length && (
        <p className="py-2 text-[15px] text-dim">
          {t('share.none')}{' '}
          <Link className="text-chalk underline" to="/profile" onClick={onClose}>
            {t('share.noneLink')}
          </Link>
          .
        </p>
      )}
      <ErrorNote error={toggle.error ?? people.error} />

      <h3 className="label mt-6">{t('share.copyTitle')}</h3>
      <p className="mt-1 text-[15px] text-dim">{t('share.copyBody')}</p>
      <button className="btn mt-3 w-full" onClick={() => link.mutate()} disabled={link.isPending}>
        {t('share.copyLink')}
      </button>
      {note && <p className="mt-2 text-[15px] text-dim">{note}</p>}
      <ErrorNote error={link.error} />
    </Sheet>
  )
}
