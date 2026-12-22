import type { SeasonPhase } from '@shared/types'
import { t } from '@/i18n'
import { cx } from './ui'

const COLOUR: Record<SeasonPhase, string> = {
  regular: 'var(--win)',
  postseason: 'var(--gold)',
  preseason: 'var(--acc)',
  offseason: 'var(--fg-3)'
}

/** Season phase: a square lamp plus the word (never colour alone). Nothing is claimed until it is known. */
export function PhaseChip({ phase }: { phase?: SeasonPhase }) {
  if (!phase) return <span role="img" aria-label={t('phase.unknown')} className="skeleton inline-block h-3 w-20 align-middle" />
  const p = phase
  return (
    <span className="inline-flex items-center gap-2 t-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: COLOUR[p] }}>
      <span className={cx('h-1.5 w-1.5', p !== 'offseason' && 'shadow-[0_0_8px_currentColor]')} style={{ background: COLOUR[p] }} />
      {t(`phase.${p}`)}
    </span>
  )
}

/** Lamp only, for the sidebar (the phase name is in the tooltip and the accessible name). */
export function PhaseDot({ phase }: { phase?: SeasonPhase }) {
  if (!phase) {
    return (
      <span title={t('phase.unknown')} aria-label={t('phase.unknown')} role="img" className="flex h-3 w-3 items-center justify-center">
        <span className="h-[2px] w-[5px] bg-line-strong" />
      </span>
    )
  }
  const p = phase
  const label = t(`phase.${p}`)
  return (
    <span title={label} aria-label={label} role="img" className="flex h-3 w-3 items-center justify-center">
      <span
        className={cx(p === 'offseason' ? 'h-[5px] w-[5px] border border-fg-3' : 'h-[6px] w-[6px]')}
        style={p === 'offseason' ? undefined : { background: COLOUR[p], boxShadow: `0 0 6px ${COLOUR[p]}` }}
      />
    </span>
  )
}
