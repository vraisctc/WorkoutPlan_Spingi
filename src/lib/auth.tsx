import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { db } from './db'
import { prefetchTheme } from '../profile-themes/assets'
import { THEME_KEY, getProfile, pullHistory, syncNow } from './repo'
import { supabase } from './supabase'
import type { Profile } from './types'

interface AuthState {
  cloud: boolean
  ready: boolean
  session: Session | null
  profile: Profile | null
}

const Ctx = createContext<AuthState>({ cloud: false, ready: true, session: null, profile: null })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)
  const qc = useQueryClient()

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_OUT') {
        // Another person may sign in on this phone next: drop the cached data.
        void Promise.all([db.workouts.clear(), db.customExercises.clear(), db.sessions.clear(), db.logs.clear(), db.active.clear()])
        localStorage.removeItem(THEME_KEY)
        qc.clear()
      } else if (event === 'SIGNED_IN') {
        qc.invalidateQueries()
      }
    })
    return () => data.subscription.unsubscribe()
  }, [qc])

  // Push queued workout logs whenever the device comes back online.
  useEffect(() => {
    if (!session && supabase) return
    void syncNow().then(() => pullHistory())
    const on = () => void syncNow()
    window.addEventListener('online', on)
    document.addEventListener('visibilitychange', on)
    return () => {
      window.removeEventListener('online', on)
      document.removeEventListener('visibilitychange', on)
    }
  }, [session])

  const profile = useQuery({ queryKey: ['profile', session?.user.id], queryFn: getProfile, enabled: !!session || !supabase })
  // Your own profile theme loads while the phone is idle, so Profile opens themed at once.
  const theme = profile.data?.theme
  useEffect(() => prefetchTheme(theme), [theme])

  const value: AuthState = { cloud: !!supabase, ready, session, profile: profile.data ?? null }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
