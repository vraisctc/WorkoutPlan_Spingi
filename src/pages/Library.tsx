import { Link, useNavigate } from 'react-router-dom'
import { ExerciseList } from '../components/ExerciseList'
import { Page } from '../components/Page'

export default function Library() {
  const nav = useNavigate()
  return (
    <Page
      title="Library"
      action={
        <Link to="/exercise/new" className="btn btn-ghost btn-sm -mr-3">
          + Custom
        </Link>
      }
    >
      <ExerciseList onPick={(e) => nav('/exercise/' + encodeURIComponent(e.id))} />
    </Page>
  )
}
