import { useQuery } from '@tanstack/react-query'
import { Navigate, useParams } from 'react-router-dom'
import { Empty, ErrorNote, Page, Skeleton } from '../components/Page'
import { ProfileThemeProvider } from '../components/ProfileTheme'
import { ProfileHeaderView, StatTiles } from '../components/ProfileView'
import { useAuth } from '../lib/auth'
import { useI18n } from '../lib/i18n'
import { getPublicProfile, getRecentWorkouts } from '../lib/repo'

/**
 * /u/:id: someone's profile, read-only, in THEIR theme (opened from Following / Followers).
 * Header and follow counts for anyone who can see the profile; their recent workouts (titles and
 * dates) only if you follow them. Base skeleton while it loads, then the themed page all at once.
 */
export default function PublicProfile() {
  const id = useParams().id ?? ''
  const { session } = useAuth()
  const { t, lang } = useI18n()
  const me = session?.user.id
  const person = useQuery({ queryKey: ['public-profile', id], queryFn: () => getPublicProfile(id), enabled: !!id && id !== me })
  const canSee = person.data?.workoutsDone != null
  const recent = useQuery({ queryKey: ['recent-workouts', id], queryFn: () => getRecentWorkouts(id), enabled: canSee })
  const day = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

  if (id === me) return <Navigate to="/profile" replace />

  const p = person.data
  if (!p)
    return (
      <Page title={person.isLoading ? '' : t('public.unavailable')} back compact>
        {person.isLoading ? (
          <Skeleton rows={3} height={96} />
        ) : person.error ? (
          <ErrorNote error={person.error} />
        ) : (
          <Empty title={t('public.unavailable')}>{t('public.unavailableBody')}</Empty>
        )}
      </Page>
    )

  const name = p.displayName || t('people.unnamed')
  return (
    <ProfileThemeProvider themeId={p.theme} accentId={p.themeAccent}>
      <Page title={name} back compact>
        <div className="pth-text mt-3">
          <ProfileHeaderView name={name} avatarUrl={p.avatarUrl} />
          <StatTiles t={t} className="mt-5" stats={p} />
          <h2 className="pth-section mt-8 mb-2">{t('public.recent')}</h2>
          {!canSee ? (
            <p className="pth-card pth-dim px-4 py-3 text-[15px]">{t('public.followToSee', { name })}</p>
          ) : recent.isLoading ? (
            <Skeleton rows={3} height={56} className="pth-card" />
          ) : recent.data?.length ? (
            <ul className="pth-card px-1 py-1">
              {recent.data.map((w, i) => (
                <li key={`${w.startedAt}-${i}`} className="flex min-h-[56px] items-center justify-between gap-3 px-3">
                  <span className="min-w-0 truncate text-[16px] font-semibold">{w.title || t('player.exercise')}</span>
                  <span className="pth-meta shrink-0">{day.format(new Date(w.startedAt))}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pth-card pth-dim px-4 py-3 text-[15px]">{t('public.noWorkouts')}</p>
          )}
          <ErrorNote error={recent.error} />
        </div>
      </Page>
    </ProfileThemeProvider>
  )
}
