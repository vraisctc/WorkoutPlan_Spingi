import { Link, type LinkProps } from 'react-router-dom'
import { usePanelNav } from '../lib/panel'

/** A `Link` one level deeper: the new screen slides in from the right (see `lib/panel.ts`). */
export function PanelLink({ onClick, to, replace, ...rest }: LinkProps) {
  const { forward } = usePanelNav()
  return (
    <Link
      {...rest}
      to={to}
      replace={replace}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        forward(to, { replace })
      }}
    />
  )
}
