import { useState } from 'react'
import { Link } from 'react-router'
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import type { AwardSection, AwardWinner, SeasonAward } from '@shared/types'
import { t } from '@/i18n'
import { openExternal } from '@/lib/api'
import { useLeagueAwards } from '@/lib/queries'
import { TeamLogo } from './TeamLogo'
import { Empty, ErrorBox, PlayerName, SectionTitle, Skeleton, cx, teamPath, useReadableColour, useTeamColour } from './ui'

/** "American League" -> "AL", "Central League" -> "CL", "International League" -> "INT"... */
function sideCode(side?: string): string {
  if (!side) return ''
  const known: Record<string, string> = { 'American League': 'AL', 'National League': 'NL', 'Central League': 'CL', 'Pacific League': 'PL' }
  return known[side] ?? side.replace(/\s*League$/, '').split(/\s+/).map((w) => w[0]).join('').toUpperCase()
}

/** Awards given once per league (AL / NL) are shown side by side in one card. */
function byName(awards: SeasonAward[]): { name: string; awards: SeasonAward[] }[] {
  const out: { name: string; awards: SeasonAward[] }[] = []
  for (const a of awards) {
    const g = out.find((x) => x.name === a.name)
    if (g) g.awards.push(a)
    else out.push({ name: a.name, awards: [a] })
  }
  return out
}

function TeamTag({ winner, season }: { winner: AwardWinner; season: number }) {
  if (!winner.team) return null
  return (
    <Link to={teamPath(winner.team, season)} className="flex shrink-0 items-center gap-1.5 text-fg-3 hover:text-fg" title={winner.team.name}>
      <TeamLogo team={winner.team} size={18} />
      <span className="t-mono text-[10.5px]">{winner.team.abbreviation}</span>
    </Link>
  )
}

/** The winner's name, or the team's when the source names no one (NPB managers). */
function WinnerName({ winner, className }: { winner: AwardWinner; className?: string }) {
  if (winner.player) return <PlayerName player={winner.player} className={className} />
  return <span className={cx(className, 'text-fg-2')}>{winner.team ? t('awards.teamOnly', { team: winner.team.name }) : '–'}</span>
}

function WinnerLine({ winner, side, season, big }: { winner: AwardWinner; side?: string; season: number; big: boolean }) {
  const colour = useReadableColour(useTeamColour(winner.team?.id ?? '', 'var(--fg-3)'))
  return (
    <div className="flex items-center gap-2.5">
      {side && <span className="label w-6 shrink-0 text-[9.5px] text-fg-3">{side}</span>}
      <span className="h-3.5 w-[3px] shrink-0" style={{ background: colour }} aria-hidden />
      <span className={cx('min-w-0 flex-1 truncate', big ? 't-cond text-[16px] text-fg' : 'text-[13px] text-fg')}>
        <WinnerName winner={winner} />
        {winner.position && <span className="t-mono ml-2 text-[10.5px] text-fg-3">{winner.position}</span>}
      </span>
      <TeamTag winner={winner} season={season} />
    </div>
  )
}

function AwardCards({ section, season, accent, big }: { section: AwardSection; season: number; accent: string; big: boolean }) {
  return (
    <div className={cx('grid gap-3', big ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 xl:grid-cols-4')}>
      {byName(section.awards).map((g) => (
        <div key={g.name} className="hud hud-sm border-l-2 px-4 py-3" style={{ borderLeftColor: accent }}>
          <div className="label mb-2.5 text-[9.5px] text-fg-2">{g.name}</div>
          <div className="space-y-2">
            {g.awards.flatMap((a) => a.winners.map((w, i) => <WinnerLine key={`${a.id}-${i}`} winner={w} side={sideCode(a.side)} season={season} big={big} />))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** One winner per position, the two leagues in columns. */
function PositionTable({ section, season }: { section: AwardSection; season: number }) {
  const sides = section.awards
  const order: string[] = []
  for (const a of sides) for (const w of a.winners) if (!order.includes(w.position ?? '')) order.push(w.position ?? '')
  const rows: { pos: string; cells: (AwardWinner | undefined)[] }[] = []
  for (const pos of order) {
    const lists = sides.map((a) => a.winners.filter((w) => (w.position ?? '') === pos))
    const n = Math.max(...lists.map((l) => l.length))
    for (let i = 0; i < n; i++) rows.push({ pos: i === 0 ? pos : '', cells: lists.map((l) => l[i]) })
  }
  return (
    <div className="hud hud-sm overflow-hidden">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-line">
            <th className="label w-14 px-4 py-2 text-left text-[9.5px] text-fg-3">{t('awards.pos')}</th>
            {sides.map((a) => (
              <th key={a.id} className="label px-4 py-2 text-left text-[9.5px] text-fg-3">
                {a.side ?? a.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={cx('border-line/60', r.pos && i > 0 && 'border-t')}>
              <td className="t-mono px-4 py-1.5 text-[11px] text-fg-2">{r.pos}</td>
              {r.cells.map((w, j) => (
                <td key={j} className="px-4 py-1.5">
                  {w && (
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 truncate">
                        <WinnerName winner={w} className="text-fg" />
                      </span>
                      <TeamTag winner={w} season={season} />
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const ROSTER_PREVIEW = 12

function Roster({ award, season }: { award: SeasonAward; season: number }) {
  const [all, setAll] = useState(false)
  const list = all ? award.winners : award.winners.slice(0, ROSTER_PREVIEW)
  return (
    <div className="hud hud-sm px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="label text-[9.5px] text-fg-2">{award.side && award.name !== award.side ? `${award.name} · ${award.side}` : (award.side ?? award.name)}</span>
        <span className="t-mono text-[10.5px] text-fg-3">{award.winners.length}</span>
      </div>
      <ul className="grid grid-cols-2 gap-x-5 gap-y-1">
        {list.map((w, i) => (
          <li key={`${w.player?.id ?? ''}-${i}`} className="flex items-center gap-2 text-[12.5px]">
            <span className="t-mono w-7 shrink-0 text-[10px] text-fg-3">{w.position}</span>
            <span className="min-w-0 flex-1 truncate">
              <WinnerName winner={w} className="text-fg" />
            </span>
            <TeamTag winner={w} season={season} />
          </li>
        ))}
      </ul>
      {award.winners.length > ROSTER_PREVIEW && (
        <button type="button" onClick={() => setAll(!all)} className="t-cond mt-2 text-[11.5px] text-fg-3 hover:text-acc">
          {all ? t('awards.showLess') : t('awards.showAll', { n: award.winners.length })}
        </button>
      )}
    </div>
  )
}

/** The Awards tab of a league season. */
export function LeagueAwardsView({ league, season }: { league: LeagueDef; season?: number }) {
  const q = useLeagueAwards(league.id, season)
  if (q.isPending)
    return (
      <div className="space-y-3">
        <Skeleton className="h-[180px]" />
        <Skeleton className="h-[260px]" />
      </div>
    )
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  const data = q.data
  if (!data || !data.sections.length)
    return <Empty word={t('awards.emptyWord')}>{t('awards.empty', { season: data ? seasonLabel(league, data.season) : '' })}</Empty>
  return (
    <div>
      {data.sections.map((s, i) => (
        <section key={s.title} aria-label={s.title} className="mt-10 first:mt-0">
          <SectionTitle n={String(i + 1).padStart(2, '0')}>{s.title}</SectionTitle>
          {s.layout === 'cards' && <AwardCards section={s} season={data.season} accent={league.accent} big={i === 0} />}
          {s.layout === 'positions' && <PositionTable section={s} season={data.season} />}
          {s.layout === 'roster' && (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {s.awards.map((a) => (
                <Roster key={a.id} award={a} season={data.season} />
              ))}
            </div>
          )}
        </section>
      ))}
      <p className="t-mono mt-6 text-[10.5px] text-fg-3">
        {t('awards.source', { season: seasonLabel(league, data.season) })}{' '}
        <button type="button" onClick={() => void openExternal(data.source.url)} className="underline decoration-fg-3/50 underline-offset-2 hover:text-acc">
          {data.source.label}
        </button>
      </p>
    </div>
  )
}
