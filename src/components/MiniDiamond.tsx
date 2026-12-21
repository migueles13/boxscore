import type { Bases } from '@shared/types'
import { t } from '@/i18n'

export function basesLabel(bases: Bases, outs: number): string {
  const on = [bases.first && t('game.first'), bases.second && t('game.second'), bases.third && t('game.third')].filter(Boolean)
  const runners = on.length === 0 ? t('game.basesEmpty') : on.length === 3 ? t('game.basesLoaded') : t('game.runnersOn', { bases: on.join(' & ') })
  return `${runners}, ${t(outs === 1 ? 'game.outOne' : 'game.outMany', { outs })}`
}

/**
 * Small diamond with lit bases and out dots for scoreboard tiles.
 * Occupied bases are filled AND outlined thicker, so state never depends on colour alone.
 */
export function MiniDiamond({ bases, outs, size = 34 }: { bases: Bases; outs: number; size?: number }) {
  const base = (x: number, y: number, on: boolean) => (
    <rect
      x={x - 5}
      y={y - 5}
      width="10"
      height="10"
      transform={`rotate(45 ${x} ${y})`}
      fill={on ? 'var(--volt)' : 'transparent'}
      stroke={on ? 'var(--volt)' : 'var(--fg-3)'}
      strokeWidth={on ? 2 : 1.3}
      style={on ? { filter: 'drop-shadow(0 0 3px var(--volt))' } : undefined}
    />
  )
  return (
    <svg width={size} height={size * 1.05} viewBox="0 0 40 42" role="img" aria-label={basesLabel(bases, outs)}>
      {base(20, 8, !!bases.second)}
      {base(31, 19, !!bases.first)}
      {base(9, 19, !!bases.third)}
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx={12 + i * 8}
          cy={36}
          r="2.8"
          fill={i < outs ? 'var(--live)' : 'transparent'}
          stroke={i < outs ? 'var(--live)' : 'var(--fg-3)'}
          strokeWidth="1.2"
        />
      ))}
    </svg>
  )
}
