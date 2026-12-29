import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { db } from './db'
import { customToExercise, loadLibrary } from './exercises'
import { listCustomExercises } from './repo'
import type { Exercise } from './types'

/** Built-in library + the user's (and their coach's) custom exercises. */
export function useExercises() {
  const lib = useQuery({ queryKey: ['library'], queryFn: loadLibrary, staleTime: Infinity })
  const custom = useQuery({ queryKey: ['custom-exercises'], queryFn: listCustomExercises })
  const all = useMemo<Exercise[]>(
    () => [...(custom.data ?? []).map(customToExercise), ...(lib.data?.exercises ?? [])],
    [lib.data, custom.data],
  )
  const byId = useMemo(() => new Map(all.map((e) => [e.id, e])), [all])
  return { all, byId, mediaBase: lib.data?.mediaBase ?? '', credits: lib.data?.credits ?? [], isLoading: lib.isLoading, error: lib.error }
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
