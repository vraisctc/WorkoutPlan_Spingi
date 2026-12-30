import { Link, useNavigate } from 'react-router-dom'
import { ExerciseList } from '../components/ExerciseList'
import { Page } from '../components/Page'
import { useT } from '../lib/i18n'

export default function Library() {
  const nav = useNavigate()
  const t = useT()
  return (
    <Page
      title={t('library.title')}
      action={
        <Link to="/exercise/new" className="btn btn-ghost btn-sm -mr-3">
          {t('library.custom')}
        </Link>
      }
    >
      <ExerciseList onPick={(e) => nav('/exercise/' + encodeURIComponent(e.id))} />
    </Page>
  )
}
