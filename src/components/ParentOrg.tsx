import { Link } from 'react-router'
import type { ParentOrg } from '@shared/types'
import { t } from '@/i18n'
import { TeamLogo } from './TeamLogo'
import { cx, teamPath } from './ui'

/**
 * The MLB organisation of a minor league team: small club logo plus its abbreviation
 * (or name), linking to the club's page for that season.
 */
export function ParentOrgTag({ parent, season, size = 'sm', className }: { parent: ParentOrg; season?: number; size?: 'sm' | 'md'; className?: string }) {
  const label = size === 'md' ? parent.name : (parent.abbreviation ?? parent.shortName ?? parent.name)
  return (
    <Link
      to={teamPath({ id: parent.id, league: 'mlb' }, season)}
      onClick={(e) => e.stopPropagation()}
      title={t('team.affiliateOf', { team: parent.name })}
      aria-label={t('team.affiliateOf', { team: parent.name })}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 border border-line bg-panel/60 hover:border-acc hover:text-fg',
        size === 'md' ? 'px-2 py-1 t-cond text-[13px] text-fg' : 'px-1.5 py-[1px] t-mono text-[10.5px] text-fg-2',
        className
      )}
    >
      <TeamLogo team={{ id: parent.id, league: 'mlb', name: parent.name, abbreviation: parent.abbreviation ?? '', logoUrl: 'source' }} size={size === 'md' ? 20 : 14} />
      {label}
    </Link>
  )
}
