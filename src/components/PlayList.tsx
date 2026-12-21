import type { Game, PlaySummary } from '@shared/types'
import { t } from '@/i18n'
import { cx } from './ui'

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** Plays grouped by half-inning, newest first; scoring plays highlighted. */
export function PlayList({ plays, game, scoringOnly }: { plays: PlaySummary[]; game: Game; scoringOnly?: boolean }) {
  const list = (scoringOnly ? plays.filter((p) => p.isScoringPlay) : plays).slice().reverse()
  if (list.length === 0) return <p className="py-6 text-center text-fg-3">{t('game.noPlays')}</p>

  const groups: { key: string; label: string; plays: PlaySummary[] }[] = []
  for (const p of list) {
    const key = `${p.inning}-${p.half}`
    let g = groups.at(-1)
    if (!g || g.key !== key) {
      const team = p.half === 'top' ? game.away.team : game.home.team
      g = { key, label: `${p.half === 'top' ? '▲' : '▼'} ${ordinal(p.inning)} · ${team.shortName}`, plays: [] }
      groups.push(g)
    }
    g.plays.push(p)
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.key} className="hud overflow-hidden">
          <h3 className="border-b border-line px-5 py-2.5 t-cond text-[14px] text-fg-2">{g.label}</h3>
          <ol>
            {g.plays.map((p) => (
              <li
                key={p.index}
                className={cx(
                  'relative flex items-start gap-4 border-t border-line px-5 py-2.5 first:border-t-0',
                  p.isScoringPlay && 'bg-[color-mix(in_srgb,var(--volt)_7%,transparent)]'
                )}
              >
                <span
                  className={cx(
                    'mt-0.5 w-[104px] shrink-0 t-mono text-[10px] uppercase tracking-[0.1em]',
                    p.isScoringPlay ? 'text-acc' : p.isOut ? 'text-fg-3' : 'text-fg-2'
                  )}
                >
                  {p.event}
                </span>
                <span className="flex-1 text-[13.5px] text-fg">{p.description}</span>
                {p.isScoringPlay && <span className="absolute inset-y-0 left-0 w-[2px] bg-volt" />}
                {p.isScoringPlay && (
                  <span className="shrink-0 t-mono text-[15px] font-bold text-acc">
                    {p.awayScore}-{p.homeScore}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}
