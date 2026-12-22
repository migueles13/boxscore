import { Link, useParams, useSearchParams } from 'react-router'
import { getLeague, groupOf, hasAwards, hasPlayerStats, seasonLabel, type LeagueDef } from '@shared/leagues'
import type { StandingsKind } from '@shared/types'
import { dateKeyInTz, formatLongDate, isValidDateKey, todayGameDate } from '@shared/time'
import { t } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { useCalendar, useLeagueRecords, useLeagueStatuses, usePlayoffs, usePrefs, useScheduleDay, useSeasons, useStandings, useTeams } from '@/lib/queries'
import { describeStatus, isActivePhase } from '@/lib/leagueStatus'
import { Flag } from '@/components/Flag'
import { PhaseChip } from '@/components/PhaseChip'
import { DateNav } from '@/components/DateNav'
import { ScoreTile } from '@/components/ScoreTile'
import { StandingsTable } from '@/components/StandingsTable'
import { SeasonPicker } from '@/components/SeasonPicker'
import { Bracket } from '@/components/Bracket'
import { TeamLogo } from '@/components/TeamLogo'
import { LeagueBrand } from '@/components/LeagueBrand'
import { WithTeamColours } from '@/components/TeamColours'
import { Empty, ErrorBox, HistoryBar, HistoryToggle, PageHeader, Segmented, Skeleton, Stagger, StaggerItem, Tabs, cx, teamPath, useTeamColour } from '@/components/ui'
import { RecordBoards } from '@/components/Records'
import { LeagueAwardsView } from '@/components/Awards'
import { LeagueHistoryView } from '@/components/LeagueHistory'
import { LeagueStatsView } from '@/components/LeagueStats'
import { LeagueAboutView } from '@/components/LeagueAbout'
import { hasAbout } from '@/content/about'
import { NotFoundRoute } from './NotFound'

type Tab = 'scores' | 'standings' | 'stats' | 'playoffs' | 'teams' | 'awards'
/** The season's tabs; the competition's history is a view of its own (`?view=history`). */
const TABS: Tab[] = ['scores', 'standings', 'stats', 'playoffs', 'teams', 'awards']

function TileGridSkeleton() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-[124px]" />
      ))}
    </div>
  )
}

function ScoresTab({ league, season, isCurrent, date, today, setDate }: { league: LeagueDef; season?: number; isCurrent: boolean; date?: string; today: string; setDate: (d: string) => void }) {
  const cal = useCalendar(league.id, season)
  // A past season opens on its last day of games (usually the final).
  const effective = date ?? (isCurrent ? today : (cal.data?.days.at(-1)?.date ?? undefined))
  const q = useScheduleDay(effective ?? today, [league.id])
  if (!effective) return <TileGridSkeleton />
  const games = q.data?.games ?? []
  const spring = games.some((g) => g.gameType === 'spring')
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <DateNav date={effective} today={today} days={cal.data?.days} onChange={setDate} />
        <div className="text-right">
          <div className="t-cond text-[15px] text-fg">{formatLongDate(effective)}</div>
          {spring && <div className="label mt-0.5 text-acc">{t('game.springTraining')}</div>}
        </div>
      </div>
      {q.error ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <TileGridSkeleton />
      ) : games.length === 0 ? (
        <Empty word={t('scores.noGamesWord')}>{t('scores.noGames', { league: league.shortName, date: formatLongDate(effective) })}</Empty>
      ) : (
        <Stagger key={effective} className={cx('grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3', q.isPlaceholderData && 'opacity-50')}>
          {games.map((g) => (
            <StaggerItem key={g.id}>
              <ScoreTile game={g} />
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  )
}

function StandingsTab({ league, season, kind, setKind }: { league: LeagueDef; season?: number; kind: StandingsKind; setKind: (k: StandingsKind) => void }) {
  const q = useStandings(league.id, season, kind)
  const isMlb = league.id === 'mlb'
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        {isMlb && (
          <Segmented<StandingsKind>
            id="standings-kind"
            label={t('standings.kind')}
            value={kind}
            onChange={setKind}
            options={[
              { value: 'regular', label: t('standings.regular') },
              { value: 'spring', label: t('game.springTraining') }
            ]}
          />
        )}
        {q.data && <span className="label">{t('standings.season', { season: seasonLabel(league, q.data.season) })}</span>}
        {q.data?.source === 'computed' && <span className="label text-acc">{t('standings.computed')}</span>}
      </div>
      {q.error ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-96" />
      ) : q.data.groups.length === 0 ? (
        <Empty word={t('standings.noneWord')}>{t('standings.none')}</Empty>
      ) : (
        <Stagger className={cx('grid gap-4', isMlb ? 'grid-cols-1 2xl:grid-cols-2' : 'grid-cols-1', q.isPlaceholderData && 'opacity-50')}>
          {q.data.groups.map((g) => (
            <StaggerItem key={g.id}>
              <StandingsTable group={g} compact={isMlb} />
            </StaggerItem>
          ))}
        </Stagger>
      )}
      {isMlb && kind === 'regular' && <p className="label mt-4 normal-case tracking-[0.04em]">{t('standings.clinchLegend')}</p>}
    </div>
  )
}

function PlayoffsTab({ league, season }: { league: LeagueDef; season?: number }) {
  const q = usePlayoffs(league.id, season)
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (q.isPending) return <Skeleton className="h-[420px]" />
  if (!q.data || q.data.rounds.length === 0) return <Empty word={t('playoffs.noneWord')}>{t('playoffs.none')}</Empty>
  return (
    <div className={cx(q.isPlaceholderData && 'opacity-50')}>
      <Bracket key={`${q.data.league}-${q.data.season}`} playoffs={q.data} accent={league.accent} />
    </div>
  )
}

function TeamCard({ team, season }: { team: import('@shared/types').TeamRef; season?: number }) {
  const colour = useTeamColour(team.id, getLeague(team.league)?.accent ?? '#888')
  return (
    <Link to={teamPath(team, season)} className="hud hud-sm hud-hover relative flex items-center gap-4 overflow-hidden px-5 py-4">
      <div className="pointer-events-none absolute -left-16 -top-6 h-[calc(100%+48px)] w-44 opacity-25" style={{ background: `radial-gradient(closest-side, ${colour}, transparent)` }} />
      <TeamLogo team={team} size={48} className="relative" />
      <div className="relative min-w-0">
        <div className="truncate t-cond text-[17px] text-fg">{team.name}</div>
        <div className="label mt-0.5 text-[11px]">
          {team.abbreviation}
          {team.subLeague ? ` · ${team.subLeague}` : ''}
        </div>
      </div>
      {team.parent && (
        <span className="relative ml-auto inline-flex shrink-0 items-center gap-1.5 border border-line bg-panel/60 px-1.5 py-[1px] t-mono text-[11px] text-fg-2" title={t('team.affiliateOf', { team: team.parent.name })}>
          <TeamLogo team={{ id: team.parent.id, league: 'mlb', name: team.parent.name, abbreviation: team.parent.abbreviation ?? '', logoUrl: 'source' }} size={14} />
          {team.parent.abbreviation ?? team.parent.name}
        </span>
      )}
    </Link>
  )
}

function TeamsTab({ league, season }: { league: LeagueDef; season?: number }) {
  const q = useTeams(league.id, season)
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return <Skeleton className="h-64" />
  return (
    <Stagger className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
      {q.data.map((team) => (
        <StaggerItem key={team.id}>
          <TeamCard team={team} season={season} />
        </StaggerItem>
      ))}
    </Stagger>
  )
}

/** The competition's all-time leaders, above its history (sources that have them). */
function LeagueRecordsView({ league }: { league: LeagueDef }) {
  const q = useLeagueRecords(league.id)
  if (q.isPending) return <Skeleton className="mb-8 h-[220px]" />
  if (!q.data) return null
  return (
    <div className="mb-8">
      <RecordBoards records={q.data} colour={league.accent} title={t('league.records')} note={t('league.recordsNote')} />
    </div>
  )
}

export function LeagueRoute() {
  const { leagueId = '' } = useParams()
  const league = getLeague(leagueId)
  const [params, setParams] = useSearchParams()
  const { data: prefs } = usePrefs()
  const { data: statuses } = useLeagueStatuses()
  const seasons = useSeasons((league?.id ?? 'mlb') as LeagueDef['id'])
  const seasonParam = Number(params.get('season')) || undefined
  const season = seasonParam ?? seasons.data?.current
  const teams = useTeams((league?.id ?? 'mlb') as LeagueDef['id'], seasonParam)
  usePageTitle(league?.available ? league.shortName : t('errors.notFoundTitle'))

  if (!league || !league.available) return <NotFoundRoute />

  // Minor leagues have no competition history.
  const hasHistory = groupOf(league) !== 'minors'
  // `?tab=history` is the old address of the history view.
  const historyView = hasHistory && (params.get('view') === 'history' || params.get('tab') === 'history')
  const aboutPage = hasAbout(league.id)
  const aboutView = aboutPage && !historyView && params.get('view') === 'about'
  const tabs = TABS.filter((x) => (x !== 'stats' || hasPlayerStats(league)) && (x !== 'awards' || hasAwards(league)))
  const tab = (tabs as string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'scores'
  const kind: StandingsKind = params.get('kind') === 'spring' ? 'spring' : 'regular'
  const today = todayGameDate(new Date(), prefs?.dayRolloverHour ?? 6)
  const dateParam = params.get('date')
  const isCurrent = !seasonParam || seasonParam === seasons.data?.current
  const status = statuses?.find((s) => s.league === league.id)
  // A tournament between editions opens on its last day with games, like a past season.
  const followToday = isCurrent && (groupOf(league) !== 'event' || isActivePhase(status))
  const date = isValidDateKey(dateParam) ? dateParam : followToday ? today : undefined
  // The minors name their parent league in front of the kicker (the flag already says the country).
  const index = groupOf(league) === 'minors' ? getLeague(league.parent ?? '')?.shortName : undefined

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  return (
    <WithTeamColours ids={teams.data?.map((x) => x.id) ?? []}>
      <LeagueBrand league={league}>
        <div className="relative">
          <div
            className="pointer-events-none absolute -left-48 -top-48 h-[440px] w-[760px] opacity-[0.16]"
            style={{ background: `radial-gradient(closest-side, ${league.accent}, transparent), radial-gradient(closest-side at 70% 60%, ${league.brand[0]}, transparent)` }}
          />
          <PageHeader
            stripe
            index={index}
            accent={league.accent}
            kicker={
              <span className="flex items-center gap-2.5">
                <Flag country={league.country} />
                {league.name}
              </span>
            }
            title={league.shortName}
            sub={
              !isCurrent && season ? (
                <span className="flex items-center gap-4">
                  <span className="label inline-flex items-center gap-2 text-[11px] text-fg-2">
                    <span className="h-1.5 w-1.5 bg-fg-3" />
                    {t('season.past')}
                  </span>
                  <span>{t('season.pastSub', { season: seasonLabel(league, season) })}</span>
                </span>
              ) : status ? (
                <span className="flex items-center gap-4">
                  <PhaseChip phase={status.phase} />
                  <span>{describeStatus(status, dateKeyInTz(new Date()))}</span>
                </span>
              ) : undefined
            }
            right={
              <div className="flex flex-col items-stretch gap-2">
                <SeasonPicker
                  seasons={seasons.data}
                  value={season}
                  accent={league.accent}
                  onChange={(s) => update({ season: s === seasons.data?.current ? null : String(s), date: null, view: null, ...(params.get('tab') === 'history' ? { tab: null } : {}) })}
                />
                {hasHistory && (
                  <HistoryToggle
                    label={t('league.historyButton')}
                    on={historyView}
                    onClick={() => update({ view: historyView ? null : 'history', ...(params.get('tab') === 'history' ? { tab: null } : {}) })}
                  />
                )}
                {aboutPage && <HistoryToggle label={t('about.button')} on={aboutView} onClick={() => update({ view: aboutView ? null : 'about', ...(params.get('tab') === 'history' ? { tab: null } : {}) })} />}
              </div>
            }
          />
        </div>

        {aboutView ? (
          <>
            <HistoryBar
              title={t('about.button')}
              note={t('about.note')}
              back={t('league.backToSeason', { season: season ? seasonLabel(league, season) : '' })}
              onBack={() => update({ view: null })}
            />
            <LeagueAboutView league={league} clubs={<TeamsTab league={league} />} />
          </>
        ) : historyView ? (
          <>
            <HistoryBar
              title={t('league.historyButton')}
              note={t('league.historyNote')}
              back={t('league.backToSeason', { season: season ? seasonLabel(league, season) : '' })}
              onBack={() => update({ view: null, ...(params.get('tab') === 'history' ? { tab: null } : {}) })}
            />
            <LeagueRecordsView league={league} />
            <LeagueHistoryView league={league} />
          </>
        ) : (
          <>
        <Tabs<Tab>
          id="league"
          value={tab}
          accent={league.accent}
          onChange={(id) => update({ tab: id === 'scores' ? null : id })}
          tabs={tabs.map((id) => ({ id, label: t(`league.tab.${id}`) }))}
        />

        {tab === 'scores' && (
          <ScoresTab
            league={league}
            season={season}
            isCurrent={followToday}
            date={date}
            today={today}
            setDate={(d) => update({ date: d === today && followToday ? null : d })}
          />
        )}
        {tab === 'standings' && <StandingsTab league={league} season={seasonParam} kind={kind} setKind={(k) => update({ kind: k === 'regular' ? null : k })} />}
        {tab === 'stats' && <LeagueStatsView league={league} season={seasonParam} />}
        {tab === 'playoffs' && <PlayoffsTab league={league} season={seasonParam} />}
        {tab === 'teams' && <TeamsTab league={league} season={seasonParam} />}
        {tab === 'awards' && <LeagueAwardsView league={league} season={seasonParam} />}
          </>
        )}
      </LeagueBrand>
    </WithTeamColours>
  )
}
