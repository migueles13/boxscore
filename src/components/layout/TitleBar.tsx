import { Link } from 'react-router'
import { getLeague } from '@shared/leagues'
import { dateKeyInTz, formatDateLabel, formatTime, todayGameDate } from '@shared/time'
import type { Game } from '@shared/types'
import { t } from '@/i18n'
import { usePrefs, useScheduleDay } from '@/lib/queries'
import { useTournamentView } from '@/lib/tournament'
import { isUnderway, statusLabel } from '@/lib/gameFormat'
import { useNow } from '@/lib/useNow'
import { Mark } from '../Mark'
import { SearchButton } from './SearchPalette'
import { cx } from '../ui'

const ORDER: Record<Game['status'], number> = { live: 0, final: 1, pregame: 2, scheduled: 2, suspended: 3, postponed: 4, cancelled: 5 }

function TickerItem({ g }: { g: Game }) {
  const league = getLeague(g.league)
  const live = g.status === 'live'
  const score = isUnderway(g)
  return (
    <Link
      to={`/game/${g.id}`}
      className="no-drag flex shrink-0 items-center gap-2.5 border-r border-line px-4 text-[12px] transition-colors hover:bg-panel-2"
    >
      <span className="t-mono text-[10px] tracking-[0.1em]" style={{ color: league?.accent }}>
        {league?.shortName.toUpperCase()}
      </span>
      <span className="t-cond text-[13px] text-fg">{g.away.team.abbreviation}</span>
      {score && <span className="t-mono text-fg">{g.away.score}</span>}
      <span className="t-cond text-[13px] text-fg">{g.home.team.abbreviation}</span>
      {score && <span className="t-mono text-fg">{g.home.score}</span>}
      <span className={cx('t-mono text-[10.5px]', live ? 'text-live' : 'text-fg-3')}>
        {live && <span className="blip mr-1 inline-block h-1.5 w-1.5 bg-live align-middle" />}
        {statusLabel(g)}
      </span>
    </Link>
  )
}

/** Scrolling score ticker for today's games in the user's leagues. */
function Ticker() {
  const { data: prefs } = usePrefs()
  const now = useNow(60_000)
  const { data } = useScheduleDay(todayGameDate(now, prefs?.dayRolloverHour ?? 6))
  const tour = useTournamentView()
  // A World Series / Japan Series is on: only its games. The WBC: its games first.
  const only = tour.exclusive ? tour.state!.exclusiveLeagues : null
  const first = tour.state?.events.some((e) => e.kind === 'wbc') ? 'wbc' : null
  const games = [...(data?.games ?? [])]
    .filter((g) => !only || only.includes(g.league))
    .sort((a, b) => Number(b.league === first) - Number(a.league === first) || ORDER[a.status] - ORDER[b.status] || a.startTime.localeCompare(b.startTime))
  if (games.length === 0) {
    return <div className="label flex h-full items-center px-4">{data ? t('ticker.empty') : ''}</div>
  }
  const loop = games.length >= 4
  return (
    <div className="relative h-full overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_40px,#000_calc(100%-40px),transparent)]">
      <div
        className={cx('flex h-full w-max', loop && 'ticker-track')}
        style={{ ['--ticker-duration' as string]: `${Math.max(30, games.length * 6)}s` }}
      >
        {(loop ? [...games, ...games] : games).map((g, i) => (
          <TickerItem key={`${g.id}-${i}`} g={g} />
        ))}
      </div>
    </div>
  )
}

/** Top bar: name, live score ticker, search and the Lisbon clock. */
export function TitleBar() {
  const now = useNow(1000)
  const time = formatTime(now)
  return (
    <div className="drag relative z-20 flex h-11 shrink-0 items-stretch border-b border-line bg-bg-deep">
      <div className="flex w-[232px] shrink-0 items-center gap-2.5 border-r border-line pl-4 text-fg">
        <Mark size={18} />
        <span className="t-display text-[15px] tracking-[0.08em]">{t('app.name')}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-r border-line bg-volt px-3 text-volt-ink">
        <span className="t-mono text-[10px] font-bold tracking-[0.16em]">{t('ticker.label')}</span>
      </div>
      <div className="min-w-0 flex-1">
        <Ticker />
      </div>
      <SearchButton />
      <div className="flex shrink-0 items-center gap-3 border-l border-line px-4" aria-label={`${t('app.lisbon')} ${time}`}>
        <span className="label hidden xl:inline">{formatDateLabel(dateKeyInTz(now))}</span>
        <span className="t-mono text-[13px] font-semibold text-fg">
          {time.slice(0, 2)}
          <span className={now.getSeconds() % 2 ? 'opacity-25' : ''}>:</span>
          {time.slice(3)}
        </span>
        <span className="label text-acc">LIS</span>
      </div>
    </div>
  )
}
