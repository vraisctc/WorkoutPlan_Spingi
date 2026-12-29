import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { BottomNav } from './components/BottomNav'
import { useAuth } from './lib/auth'
import Clients from './pages/Clients'
import CustomExerciseForm from './pages/CustomExerciseForm'
import ExerciseDetail from './pages/ExerciseDetail'
import { ImportProgram, Join } from './pages/Join'
import Library from './pages/Library'
import Login from './pages/Login'
import ProgramBuilder from './pages/ProgramBuilder'
import Programs from './pages/Programs'
import Settings from './pages/Settings'
import Today from './pages/Today'
import WorkoutPlayer from './pages/WorkoutPlayer'

export default function App() {
  const { cloud, ready, session, isCoach } = useAuth()
  const loc = useLocation()

  if (!ready) return null
  if (cloud && !session) {
    const reason = loc.pathname.startsWith('/join/')
      ? 'Sign in to connect with your coach.'
      : loc.pathname.startsWith('/import/')
        ? 'Sign in to save this shared program.'
        : undefined
    return <Login reason={reason} />
  }

  const inWorkout = loc.pathname.startsWith('/workout/')
  return (
    <>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/programs" element={<Programs />} />
        <Route path="/program/:id" element={<ProgramBuilder />} />
        <Route path="/workout/:programId/:dayId" element={<WorkoutPlayer />} />
        <Route path="/library" element={<Library />} />
        <Route path="/exercise/new" element={<CustomExerciseForm />} />
        <Route path="/exercise/edit/:id" element={<CustomExerciseForm />} />
        <Route path="/exercise/:id" element={<ExerciseDetail />} />
        <Route path="/clients" element={cloud && isCoach ? <Clients /> : <Navigate to="/" replace />} />
        <Route path="/join/:code" element={<Join />} />
        <Route path="/import/:token" element={<ImportProgram />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {!inWorkout && <BottomNav />}
    </>
  )
}
