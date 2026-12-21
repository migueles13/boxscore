import type { SeasonPhase } from '@shared/types'
import { t } from '@/i18n'
import { cx } from './ui'

const COLOUR: Record<SeasonPhase, string> = {
  regular: 'var(--win)',
  postseason: 'var(--gold)',
  preseason: 'var(--acc)',
  offseason: 'var(--fg-3)'
}

/** Season phase: a square lamp plus the word (never colour alone). */
export function PhaseChip({ phase }: { phase?: SeasonPhase }) {
  const p = phase ?? 'offseason'
  return (
    <span className="inline-flex items-center gap-2 t-mono text-[10.5px] uppercase tracking-[0.12em]" style={{ color: COLOUR[p] }}>
      <span className={cx('h-1.5 w-1.5', p !== 'offseason' && 'shadow-[0_0_8px_currentColor]')} style={{ background: COLOUR[p] }} />
      {t(`phase.${p}`)}
    </span>
  )
}

/** Lamp only, for the sidebar (the phase name is in the tooltip and the accessible name). */
export function PhaseDot({ phase }: { phase?: SeasonPhase }) {
  const p = phase ?? 'offseason'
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
