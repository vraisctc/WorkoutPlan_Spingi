import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { NavLink, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { PanelLink } from '../components/PanelLink'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { useI18n } from '../lib/i18n'
import { followBack, listPeople, removeFollower, unfollow } from '../lib/repo'
import type { Person } from '../lib/types'
import { cx } from '../lib/util'

/** /profile/following and /profile/followers */
export default function People() {
  const which = useParams().which === 'followers' ? 'followers' : 'following'
  const { t } = useI18n()
  const qc = useQueryClient()
  const people = useQuery({ queryKey: ['people'], queryFn: listPeople })
  const done = () => {
    qc.invalidateQueries({ queryKey: ['people'] })
    qc.invalidateQueries({ queryKey: ['stats'] })
    qc.invalidateQueries({ queryKey: ['shares'] })
    qc.invalidateQueries({ queryKey: ['workouts'] })
  }
  const act = useMutation({
    mutationFn: ({ kind, id }: { kind: 'back' | 'unfollow' | 'remove'; id: string }) =>
      kind === 'back' ? followBack(id) : kind === 'unfollow' ? unfollow(id) : removeFollower(id),
    onSuccess: done,
  })
  const list = people.data?.[which] ?? []
  const name = (p: Person) => p.displayName || t('people.unnamed')

  return (
    <Page title={t(which === 'followers' ? 'profile.followers' : 'profile.following')} back>
      <div role="tablist" className="mb-4 flex gap-6">
        {(['following', 'followers'] as const).map((k) => (
          <NavLink
            key={k}
            to={`/profile/${k}`}
            replace
            role="tab"
            aria-selected={k === which}
            className={cx('relative pb-2 text-[17px] font-semibold', k === which ? 'text-chalk' : 'text-faint')}
          >
            {t(k === 'followers' ? 'profile.followers' : 'profile.following')}
            {people.data && <span className="ml-1.5 font-label text-[15px] text-faint">{people.data[k].length}</span>}
            {k === which && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[image:var(--brand)]" />}
          </NavLink>
        ))}
      </div>
      <ErrorNote error={people.error ?? act.error} />
      {people.isLoading ? (
        <Skeleton rows={3} height={68} />
      ) : list.length ? (
        <ul className="flex flex-col gap-2">
          {list.map((p) => (
            <li key={p.id} className="glass flex h-[68px] items-center gap-3 pr-2 pl-3">
              {/* Opens their profile (/u/:id), in their theme. */}
              <PanelLink to={`/u/${p.id}`} className="flex h-full min-w-0 flex-1 items-center gap-3 active:opacity-75">
                <Avatar name={name(p)} url={p.avatarUrl} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{name(p)}</p>
                  <p className="meta truncate">
                    {p.iFollow && p.followsMe ? t('people.mutual') : p.followsMe ? t('people.followsYou') : t('people.youFollow')}
                  </p>
                </div>
              </PanelLink>
              {which === 'followers' && !p.iFollow && (
                <button className="btn btn-primary btn-sm" disabled={act.isPending} onClick={() => act.mutate({ kind: 'back', id: p.id })}>
                  {t('people.followBack')}
                </button>
              )}
              {which === 'followers' ? (
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={act.isPending}
                  onClick={() => confirm(t('people.confirmRemove', { name: name(p) })) && act.mutate({ kind: 'remove', id: p.id })}
                >
                  {t('remove')}
                </button>
              ) : (
                <button
                  className="btn btn-sm"
                  disabled={act.isPending}
                  onClick={() => confirm(t('people.confirmUnfollow', { name: name(p) })) && act.mutate({ kind: 'unfollow', id: p.id })}
                >
                  {t('people.unfollow')}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : which === 'followers' ? (
        <Empty title={t('people.emptyFollowers')}>{t('people.emptyFollowersBody')}</Empty>
      ) : (
        <Empty title={t('people.emptyFollowing')}>{t('people.emptyFollowingBody')}</Empty>
      )}
    </Page>
  )
}
