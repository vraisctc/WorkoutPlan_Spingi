import { Link, useNavigate } from 'react-router-dom'
import { ExerciseList } from '../components/ExerciseList'
import { Page } from '../components/Page'
import { useAuth } from '../lib/auth'

export default function Library() {
  const nav = useNavigate()
  const { isCoach } = useAuth()
  return (
    <Page
      title="Library"
      action={
        isCoach && (
          <Link to="/exercise/new" className="btn btn-ghost -mr-3 text-accent">
            + Custom
          </Link>
        )
      }
    >
      <ExerciseList onPick={(e) => nav('/exercise/' + encodeURIComponent(e.id))} />
    </Page>
  )
}
