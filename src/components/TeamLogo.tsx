import { useState } from 'react'
import type { TeamRef } from '@shared/types'
import { getLeague } from '@shared/leagues'
import { useImage } from '@/lib/useImage'
import { cx } from './ui'

/** Logos come from the browser's image store (cleaned once, kept in Cache Storage). */
const cachedSrc = (team: Pick<TeamRef, 'id' | 'logoUrl'>): string | null => (team.logoUrl ? `logo://team/${team.id}` : null)

export function TeamLogo({ team, size = 32, className }: { team: Pick<TeamRef, 'id' | 'abbreviation' | 'logoUrl' | 'league' | 'name'>; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false)
  const src = useImage(cachedSrc(team))
  if (src === undefined) {
    // Loading: keep the space, no monogram flash.
    return <span aria-hidden className={cx('team-logo inline-block shrink-0', className)} style={{ width: size, height: size }} />
  }
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        onError={() => setFailed(true)}
        className={cx('team-logo shrink-0 object-contain', className)}
        style={{ width: size, height: size }}
      />
    )
  }
  const accent = getLeague(team.league)?.accent ?? '#7b818c'
  return (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 items-center justify-center t-cond text-fg', className)}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `color-mix(in srgb, ${accent} 16%, transparent)`,
        boxShadow: `inset 0 0 0 1px ${accent}`,
        clipPath: 'polygon(22% 0, 100% 0, 100% 78%, 78% 100%, 0 100%, 0 22%)'
      }}
    >
      {team.abbreviation.slice(0, 3)}
    </span>
  )
}
