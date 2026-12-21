import { Fragment } from 'react'
import { Link } from 'react-router'
import { getLeague } from '@shared/leagues'
import type { StandingsGroup, StandingsRow } from '@shared/types'
import { t } from '@/i18n'
import { ParentOrgTag } from './ParentOrg'
import { TeamLogo } from './TeamLogo'
import { cx, teamPath, useTeamColour } from './ui'

const CLINCH_TITLE: Record<string, string> = {
  x: 'standings.clinchX',
  y: 'standings.clinchY',
  z: 'standings.clinchZ',
  w: 'standings.clinchW',
  e: 'standings.clinchE'
}

type Col = 'W' | 'L' | 'T' | 'PCT' | 'GB' | 'HOME' | 'AWAY' | 'L10' | 'STRK' | 'RS' | 'RA' | 'DIFF'

function TeamCell({ r, fav, compact }: { r: StandingsRow; fav: boolean; compact?: boolean }) {
  const colour = useTeamColour(r.team.id, getLeague(r.team.league)?.accent ?? '#888')
  return (
    <div className="relative flex items-center gap-3">
      <span className="absolute -left-[13px] top-1/2 h-5 w-[3px] -translate-y-1/2" style={{ background: colour }} />
      <TeamLogo team={r.team} size={22} />
      <Link to={teamPath(r.team)} className={cx('t-cond text-[15px] hover:underline decoration-1 underline-offset-4', fav ? 'text-acc' : 'text-fg')}>
        {compact ? r.team.shortName : r.team.name}
      </Link>
      {!compact && r.team.parent && <ParentOrgTag parent={r.team.parent} />}
      {r.clinch && (
        <span className="t-mono text-[10.5px] text-gold" title={t(CLINCH_TITLE[r.clinch] ?? '')}>
          {r.clinch}
        </span>
      )}
    </div>
  )
}

/** Columns left out on a phone, where W, L, PCT, GB, streak and run differential fit. */
const PHONE_HIDDEN: ReadonlySet<string> = new Set(['HOME', 'AWAY', 'L10', 'RS', 'RA'])

export function StandingsTable({ group, favorites = [], compact }: { group: StandingsGroup; favorites?: string[]; compact?: boolean }) {
  const noRuns = group.rows.every((r) => !r.runsScored && !r.runsAllowed)
  const empty: Partial<Record<Col, boolean>> = {
    HOME: group.rows.every((r) => !r.home),
    AWAY: group.rows.every((r) => !r.away),
    L10: group.rows.every((r) => !r.lastTen),
    STRK: group.rows.every((r) => !r.streak),
    RS: noRuns,
    RA: noRuns,
    DIFF: noRuns
  }
  // Columns the source does not fill are left out rather than shown blank or as zeros.
  // Ties (NPB) get their own column only where the league has them.
  const hasTies = group.rows.some((r) => (r.ties ?? 0) > 0)
  const cols = (
    compact ? (['W', 'L', 'T', 'PCT', 'GB', 'STRK', 'L10'] as Col[]) : (['W', 'L', 'T', 'PCT', 'GB', 'HOME', 'AWAY', 'L10', 'STRK', 'RS', 'RA', 'DIFF'] as Col[])
  ).filter((c) => !empty[c] && (c !== 'T' || hasTies))
  const maxPct = Math.max(...group.rows.map((r) => Number(r.pct) || 0), 0.001)
  return (
    <div className="hud overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h3 className="t-cond text-[16px] text-fg">{group.name}</h3>
        {group.playoffSpots && <span className="label text-[9.5px]">{t('standings.topAdvance', { n: group.playoffSpots })}</span>}
      </div>
      <div className="no-scrollbar overflow-x-auto">
      <table className="w-full border-collapse text-[13.5px]">
        <thead>
          <tr className="label text-[9.5px]">
            <th className="w-10 py-2.5 pl-5 text-left font-medium max-md:w-7 max-md:pl-3">#</th>
            <th className="py-2.5 pl-3 text-left font-medium">{t('standings.team')}</th>
            {cols.map((c) => (
              <th key={c} className={cx('px-2.5 py-2.5 text-right font-medium last:pr-5 max-md:px-2', PHONE_HIDDEN.has(c) && 'max-md:hidden')}>
                {t(`standings.col.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {group.rows.map((r) => {
            const fav = favorites.includes(r.team.id)
            const cutoff = group.playoffSpots !== undefined && r.rank === group.playoffSpots && r.rank < group.rows.length
            const cells: Record<Col, string | number> = {
              W: r.wins,
              L: r.losses,
              T: r.ties ?? 0,
              PCT: r.pct,
              GB: r.gb,
              HOME: r.home ?? '',
              AWAY: r.away ?? '',
              L10: r.lastTen ?? '',
              STRK: r.streak ?? '',
              RS: r.runsScored,
              RA: r.runsAllowed,
              DIFF: r.runDiff > 0 ? `+${r.runDiff}` : r.runDiff
            }
            return (
              <Fragment key={r.team.id}>
                <tr className={cx('border-t border-line transition-colors hover:bg-panel-2', fav && 'bg-[color-mix(in_srgb,var(--volt)_6%,transparent)]')}>
                  <td className="py-2 pl-5 t-mono text-[11.5px] text-fg-3 max-md:pl-3">{String(r.rank).padStart(2, '0')}</td>
                  <td className="py-2 pl-3">
                    <TeamCell r={r} fav={fav} compact={compact} />
                  </td>
                  {cols.map((c) => (
                    <td
                      key={c}
                      className={cx(
                        'relative px-2.5 py-2 text-right t-mono text-[12.5px] last:pr-5 max-md:px-2',
                        PHONE_HIDDEN.has(c) && 'max-md:hidden',
                        c === 'W' || c === 'L' || c === 'PCT' ? 'text-fg' : 'text-fg-2',
                        c === 'DIFF' && r.runDiff > 0 && 'text-win',
                        c === 'DIFF' && r.runDiff < 0 && 'text-live'
                      )}
                    >
                      {c === 'PCT' && (
                        <span
                          aria-hidden
                          className="absolute bottom-1 right-2.5 h-[2px] bg-line-strong"
                          style={{ width: `${Math.round(((Number(r.pct) || 0) / maxPct) * 34)}px` }}
                        />
                      )}
                      {cells[c]}
                    </td>
                  ))}
                </tr>
                {cutoff && (
                  <tr aria-hidden>
                    <td colSpan={cols.length + 2} className="p-0">
                      <div className="h-px bg-[repeating-linear-gradient(90deg,var(--acc)_0_6px,transparent_6px_10px)]" />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      </div>
    </div>
  )
}
