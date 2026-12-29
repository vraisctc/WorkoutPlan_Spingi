import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { getProfile, pullHistory, syncNow } from './repo'
import { supabase } from './supabase'
import type { Profile } from './types'

interface AuthState {
  cloud: boolean
  ready: boolean
  session: Session | null
  profile: Profile | null
  isCoach: boolean
}

const Ctx = createContext<AuthState>({ cloud: false, ready: true, session: null, profile: null, isCoach: true })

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
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      qc.invalidateQueries()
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

  const profile = useQuery({ queryKey: ['profile', session?.user.id], queryFn: getProfile, enabled: !!session })

  const value: AuthState = {
    cloud: !!supabase,
    ready: ready && (!session || !profile.isLoading),
    session,
    profile: profile.data ?? null,
    // On-device mode: one person is both coach and athlete.
    isCoach: !supabase || profile.data?.role === 'coach',
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
