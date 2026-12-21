import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { seasonLabel, type LeagueDef } from '@shared/leagues'
import type { HistoryAward, LeagueHistory, TeamRef } from '@shared/types'
import { t } from '@/i18n'
import { useLeagueHistory } from '@/lib/queries'
import { TeamLogo } from './TeamLogo'
import { WithTeamColours } from './TeamColours'
import { EASE, Empty, ErrorBox, Skeleton, cx, teamPath, useTeamColour } from './ui'

/** Competition history: who won each season, the clubs with most titles, award winners. */
export function LeagueHistoryView({ league }: { league: LeagueDef }) {
  const q = useLeagueHistory(league.id)
  if (q.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[84px]" />
          ))}
        </div>
        <Skeleton className="h-[320px]" />
        <Skeleton className="h-[480px]" />
      </div>
    )
  }
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  const h = q.data
  if (!h.seasons.length) return <Empty word={t('history.emptyWord')}>{t('history.empty')}</Empty>
  return (
    <WithTeamColours ids={h.titles.slice(0, 12).map((x) => x.team.id)}>
      <Facts h={h} league={league} />
      <TitlesBoard h={h} league={league} />
      <SeasonsTable h={h} league={league} />
    </WithTeamColours>
  )
}

function Facts({ h, league }: { h: LeagueHistory; league: LeagueDef }) {
  const crowned = h.seasons.filter((s) => s.champion)
  const latest = crowned[0]
  const top = h.titles[0]
  const first = crowned.at(-1)
  const facts: { label: string; value: string; sub?: string; team?: TeamRef }[] = [
    { label: t('history.seasons'), value: String(crowned.length), sub: first && latest ? `${seasonLabel(league, first.season)} – ${seasonLabel(league, latest.season)}` : undefined },
    { label: t('history.champions'), value: String(h.titles.length), sub: t('history.differentClubs') },
    ...(top ? [{ label: t('history.mostTitles'), value: String(top.count), sub: top.team.name, team: top.team }] : []),
    ...(latest?.champion ? [{ label: t('history.reigning'), value: latest.champion.shortName || latest.champion.name, sub: seasonLabel(league, latest.season), team: latest.champion }] : [])
  ]
  return (
    <div className="mb-6 grid grid-cols-4 gap-3">
      {facts.map((f, i) => (
        <motion.div
          key={f.label}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: i * 0.05, ease: EASE }}
          className="hud hud-sm flex items-center gap-3 px-4 py-3"
        >
          {f.team && <TeamLogo team={f.team} size={36} />}
          <div className="min-w-0">
            <div className="label text-[9.5px]">{f.label}</div>
            <div className="t-mono mt-1.5 truncate text-[22px] leading-none text-fg tabular">{f.value}</div>
            {f.sub && <div className="t-mono mt-1 truncate text-[11px] text-fg-3">{f.sub}</div>}
          </div>
        </motion.div>
      ))}
    </div>
  )
}

function TitleRow({ row, rank, max, league }: { row: LeagueHistory['titles'][number]; rank: number; max: number; league: LeagueDef }) {
  const colour = useTeamColour(row.team.id, league.accent)
  return (
    <li className="grid grid-cols-[28px_minmax(180px,260px)_1fr_44px] items-center gap-3 border-t border-line px-4 py-2 first:border-t-0">
      <span className="t-mono text-[11px] text-fg-3">{String(rank).padStart(2, '0')}</span>
      <Link to={teamPath(row.team)} className="flex min-w-0 items-center gap-2.5 hover:underline">
        <TeamLogo team={row.team} size={24} />
        <span className="t-cond truncate text-[14.5px] text-fg">{row.team.name}</span>
      </Link>
      <div className="min-w-0">
        <div className="relative h-[6px] bg-panel-2">
          <motion.div
            className="absolute inset-y-0 left-0"
            style={{ background: colour }}
            initial={{ width: 0 }}
            animate={{ width: `${(row.count / max) * 100}%` }}
            transition={{ duration: 0.6, delay: rank * 0.03, ease: EASE }}
          />
        </div>
        <p className="t-mono mt-1 truncate text-[10px] text-fg-3" title={row.years.map((y) => seasonLabel(league, y)).join(', ')}>
          {row.years.map((y) => seasonLabel(league, y)).join(' · ')}
        </p>
      </div>
      <span className="t-display text-right text-[22px] leading-none text-fg tabular">{row.count}</span>
    </li>
  )
}

function TitlesBoard({ h, league }: { h: LeagueHistory; league: LeagueDef }) {
  const rows = h.titles.slice(0, 12)
  const max = rows[0]?.count ?? 1
  return (
    <section className="mb-8" aria-label={t('history.mostTitlesBoard')}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="t-cond text-[18px] uppercase text-fg">{t('history.mostTitlesBoard')}</h3>
        <span className="label text-[9.5px]">{t('history.titlesOf', { what: h.championLabel })}</span>
      </div>
      <ol className="hud hud-sm">
        {rows.map((r, i) => (
          <TitleRow key={r.team.id + r.team.name} row={r} rank={i + 1} max={max} league={league} />
        ))}
      </ol>
    </section>
  )
}

function TeamChip({ team, season, dim }: { team: TeamRef; season: number; dim?: boolean }) {
  return (
    <Link to={teamPath(team, season)} className="flex min-w-0 items-center gap-2 hover:underline">
      <TeamLogo team={team} size={20} />
      <span className={cx('t-cond truncate text-[14px]', dim ? 'text-fg-2' : 'text-fg')}>{team.name}</span>
    </Link>
  )
}

function AwardCell({ award }: { award?: HistoryAward }) {
  if (!award) return <span className="text-fg-3">—</span>
  return (
    <div className="flex flex-col gap-0.5">
      {award.winners.map((w) => (
        <span key={w.name} className="flex min-w-0 items-center gap-1.5">
          {w.team?.id && <TeamLogo team={w.team} size={14} />}
          <span className="truncate text-[12.5px] text-fg-2">{w.name}</span>
        </span>
      ))}
    </div>
  )
}

function SeasonsTable({ h, league }: { h: LeagueHistory; league: LeagueDef }) {
  const hasFinal = h.seasons.some((s) => s.runnerUp)
  return (
    <section aria-label={t('history.bySeason')}>
      <h3 className="t-cond mb-2 text-[18px] uppercase text-fg">{t('history.bySeason')}</h3>
      <table className="hud hud-sm w-full table-fixed text-left" aria-label={t('history.bySeason')}>
        <thead>
          <tr className="label text-[9.5px]">
            <th className="w-[92px] px-4 py-2.5 font-normal">{t('team.season')}</th>
            <th className="py-2.5 font-normal">{t('history.champion', { what: h.championLabel })}</th>
            {hasFinal && <th className="py-2.5 font-normal">{t('history.final')}</th>}
            {h.columns.map((c) => (
              <th key={c} className="py-2.5 pr-3 font-normal">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {h.seasons.map((s, i) => {
            const decade = i > 0 && Math.floor(s.season / 10) !== Math.floor(h.seasons[i - 1]!.season / 10)
            return (
              <tr key={s.season} className={cx('border-t align-top hover:bg-panel-2', decade ? 'border-line-strong' : 'border-line')}>
                <td className="px-4 py-2">
                  <Link to={`/league/${league.id}?tab=playoffs&season=${s.season}`} className="t-mono text-[12.5px] text-fg hover:text-acc">
                    {seasonLabel(league, s.season)}
                  </Link>
                </td>
                <td className="py-2 pr-3">{s.champion ? <TeamChip team={s.champion} season={s.season} /> : <span className="text-fg-3">—</span>}</td>
                {hasFinal && (
                  <td className="py-2 pr-3">
                    {s.runnerUp ? (
                      <span className="flex min-w-0 items-center gap-2">
                        {s.result && <span className="t-mono shrink-0 text-[12px] text-acc">{s.result}</span>}
                        <span className="label shrink-0 text-[9px]">{t('history.vs')}</span>
                        <TeamChip team={s.runnerUp} season={s.season} dim />
                      </span>
                    ) : (
                      <span className="text-fg-3">—</span>
                    )}
                  </td>
                )}
                {h.columns.map((c) => (
                  <td key={c} className="py-2 pr-3">
                    <AwardCell award={s.awards.find((a) => a.label === c)} />
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
