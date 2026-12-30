import { useLayoutEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { BottomNav } from './components/BottomNav'
import { useAuth } from './lib/auth'
import { useT } from './lib/i18n'
import CustomExerciseForm from './pages/CustomExerciseForm'
import ExerciseDetail from './pages/ExerciseDetail'
import { ImportWorkout, Join } from './pages/Join'
import Library from './pages/Library'
import Login from './pages/Login'
import People from './pages/People'
import Profile from './pages/Profile'
import Today from './pages/Today'
import WorkoutEditor from './pages/WorkoutEditor'
import WorkoutPlayer from './pages/WorkoutPlayer'
import Workouts from './pages/Workouts'

export default function App() {
  const { cloud, ready, session } = useAuth()
  const loc = useLocation()
  const t = useT()
  useScrollMemory(loc.pathname)

  if (!ready) return null
  if (cloud && !session) {
    const reason = loc.pathname.startsWith('/join/')
      ? t('login.reasonJoin')
      : loc.pathname.startsWith('/import/')
        ? t('login.reasonImport')
        : undefined
    return <Login reason={reason} />
  }

  const focused = loc.pathname.startsWith('/train/') || loc.pathname.startsWith('/workout/')
  return (
    <>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/workouts" element={<Workouts />} />
        <Route path="/workout/new" element={<WorkoutEditor />} />
        <Route path="/workout/:id/edit" element={<WorkoutEditor />} />
        <Route path="/train/:id" element={<WorkoutPlayer />} />
        <Route path="/library" element={<Library />} />
        <Route path="/exercise/new" element={<CustomExerciseForm />} />
        <Route path="/exercise/edit/:id" element={<CustomExerciseForm />} />
        <Route path="/exercise/:id" element={<ExerciseDetail />} />
        <Route path="/join/:code" element={<Join />} />
        <Route path="/import/:token" element={<ImportWorkout />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/profile/:which" element={cloud ? <People /> : <Navigate to="/profile" replace />} />
        {/* v1 links */}
        <Route path="/programs" element={<Navigate to="/workouts" replace />} />
        <Route path="/clients" element={<Navigate to="/profile/followers" replace />} />
        <Route path="/friends" element={<Navigate to="/profile/following" replace />} />
        <Route path="/settings" element={<Navigate to="/profile" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {!focused && <BottomNav />}
    </>
  )
}

/** Each path keeps its own scroll position, so switching tabs returns you where you were. */
function useScrollMemory(path: string) {
  const saved = useRef(new Map<string, number>())
  const current = useRef(path)
  useLayoutEffect(() => {
    const onScroll = () => saved.current.set(current.current, window.scrollY)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useLayoutEffect(() => {
    current.current = path
    window.scrollTo(0, saved.current.get(path) ?? 0)
  }, [path])
}
