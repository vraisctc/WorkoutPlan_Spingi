import { PanelLink } from '../components/PanelLink'
import { usePanelNav } from '../lib/panel'
import { ExerciseList } from '../components/ExerciseList'
import { Page } from '../components/Page'
import { useT } from '../lib/i18n'

export default function Library() {
  const { forward } = usePanelNav()
  const t = useT()
  return (
    <Page
      title={t('library.title')}
      action={
        <PanelLink to="/exercise/new" className="btn btn-bar">
          {t('library.custom')}
        </PanelLink>
      }
    >
      <ExerciseList onPick={(e) => forward('/exercise/' + encodeURIComponent(e.id))} />
    </Page>
  )
}
