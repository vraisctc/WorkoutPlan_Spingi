import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db } from './db'
import { useI18n } from './i18n'
import { CUSTOM_PREFIX, customToExercise, loadDetails, loadLibrary } from './exercises'
import { listCustomExercises, listWorkouts } from './repo'
import type { Exercise, ExerciseDetails } from './types'

/** Built-in library + your and your friends' custom exercises. */
export function useExercises() {
  const lib = useQuery({ queryKey: ['library'], queryFn: loadLibrary, staleTime: Infinity })
  const custom = useQuery({ queryKey: ['custom-exercises'], queryFn: listCustomExercises })
  const all = useMemo<Exercise[]>(
    () => [...(custom.data ?? []).map(customToExercise), ...(lib.data?.exercises ?? [])],
    [lib.data, custom.data],
  )
  const byId = useMemo(() => new Map(all.map((e) => [e.id, e])), [all])
  return {
    all,
    byId,
    mediaBase: lib.data?.mediaBase ?? '',
    gifBase: lib.data?.gifBase ?? '',
    credits: lib.data?.credits ?? [],
    isLoading: lib.isLoading,
    error: lib.error,
  }
}

/** Instructions for one exercise (custom ones carry their own). */
export function useExerciseDetails(id: string): ExerciseDetails | undefined {
  const isCustom = id.startsWith(CUSTOM_PREFIX)
  const { lang } = useI18n()
  const details = useQuery({ queryKey: ['exercise-details', lang], queryFn: () => loadDetails(lang), staleTime: Infinity, enabled: !isCustom })
  const custom = useQuery({
    queryKey: ['custom-exercise', id],
    queryFn: () => db.customExercises.get(id.slice(CUSTOM_PREFIX.length)).then((x) => x ?? null),
    enabled: isCustom,
  })
  if (isCustom) return custom.data ? { instructions: custom.data.instructions, pattern: [], mechanic: null, force: null } : undefined
  return details.data?.[id]
}

/** Your workouts and the ones friends shared with you. Shows the device copy instantly, then refreshes. */
export function useWorkouts() {
  return useQuery({ queryKey: ['workouts'], queryFn: listWorkouts })
}

/** Resolves `local-video:<id>` (on-device uploads) to an object URL. */
export function useVideoSrc(src?: string | null) {
  const [url, setUrl] = useState<string | null>(src && !src.startsWith('local-video:') ? src : null)
  useEffect(() => {
    if (!src) return setUrl(null)
    if (!src.startsWith('local-video:')) return setUrl(src)
    let obj: string | null = null
    db.videos.get(src.slice('local-video:'.length)).then((v) => {
      if (v) setUrl((obj = URL.createObjectURL(v.blob)))
    })
    return () => {
      if (obj) URL.revokeObjectURL(obj)
    }
  }, [src])
  return url
}

export function useSetting<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    const raw = localStorage.getItem('setting:' + key)
    return raw == null ? initial : (JSON.parse(raw) as T)
  })
  const set = (next: T) => {
    localStorage.setItem('setting:' + key, JSON.stringify(next))
    setV(next)
  }
  return [v, set] as const
}

export const useUnit = () => useSetting<'kg' | 'lb'>('unit', 'kg')
export const useDefaultRest = () => useSetting<number>('rest', 90)
/** Workout timer: off (rest countdown only), auto (next set/exercise starts by itself) or wait (for a tap). */
export type { TimerMode } from './types'

/**
 * True while the user scrolls down (hide chrome), false when scrolling up or near the top/bottom.
 * `screen` is the current screen: a new one starts shown. A jump of most of a screen in one go is the
 * app restoring a scroll position, not a finger, so it doesn't count either.
 */
export function useScrollingDown(screen: string, threshold = 8) {
  const [down, setDown] = useState(false)
  const last = useRef(0)
  useEffect(() => {
    last.current = window.scrollY
    setDown(false)
  }, [screen])
  useEffect(() => {
    last.current = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const dy = y - last.current
      const atEdge = y < 40 || window.innerHeight + y >= document.documentElement.scrollHeight - 40
      if (atEdge) setDown(false)
      else if (Math.abs(dy) > threshold && Math.abs(dy) < window.innerHeight * 0.75) setDown(dy > 0)
      if (atEdge || Math.abs(dy) > threshold) last.current = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [threshold])
  return down
}
