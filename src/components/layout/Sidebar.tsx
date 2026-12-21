import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { motion } from 'framer-motion'
import { MAIN_LEAGUES, MINOR_LEAGUES, getLeague, type LeagueDef, type LeagueId } from '@shared/leagues'
import type { LeagueStatus } from '@shared/types'
import { t } from '@/i18n'
import { useLeagueStatuses, usePrefs, useTeams } from '@/lib/queries'
import { useNow } from '@/lib/useNow'
import { Flag } from '../Flag'
import { PhaseDot } from '../PhaseChip'
import { WbcCountdown } from '../WbcTicket'
import { TeamLogo } from '../TeamLogo'
import { cx, teamPath } from '../ui'
import { setNavOpen, useNavOpen } from '@/lib/navStore'

function NavItem({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) =>
        cx('relative flex items-center gap-3 px-4 py-2 t-cond text-[14px] transition-colors', isActive ? 'text-fg' : 'text-fg-3 hover:text-fg')
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="nav-bar" className="absolute inset-y-1 left-0 w-[2px] bg-volt" />}
          <span className="w-4 text-center">{icon}</span>
          {label}
        </>
      )}
    </NavLink>
  )
}

/** Level codes shown in place of the rank number in the Minors group. */
const LEVEL: Record<string, string> = { 'milb-aaa': 'AAA', 'milb-aa': 'AA', 'milb-higha': 'A+', 'milb-a': 'A', 'milb-rk': 'RK', 'npb-farm': 'FARM' }

function LeagueItem({ league, status, main, muted }: { league: LeagueDef; status?: LeagueStatus; main?: boolean; muted?: boolean }) {
  // Main leagues: flag and name only (the list is already in the owner's order). Minors: level code.
  const minor = !main
  const index = LEVEL[league.id] ?? ''
  if (!league.available) {
    return (
      <div className="flex items-center gap-2.5 px-4 py-[5px] text-fg-3 opacity-60" title={t('status.notConnected')}>
        {minor && <span className="t-mono w-8 text-[10px]">{index}</span>}
        {!minor && <Flag country={league.country} />}
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate t-cond text-[13.5px]">{league.shortName}</span>
          {minor && league.members && <span className="t-mono block truncate text-[9px] tracking-wider">{league.members}</span>}
        </span>
        <span className="label text-[9px]">{t('nav.comingSoon')}</span>
      </div>
    )
  }
  return (
    <NavLink
      to={`/league/${league.id}`}
      className={({ isActive }) =>
        cx(
          'group relative flex items-center gap-2.5 px-4 py-[5px] transition-colors',
          isActive ? 'bg-panel-2 text-fg' : 'text-fg-2 hover:bg-panel hover:text-fg',
          // Not followed: still one click away, quieter.
          muted && !isActive && 'opacity-50 hover:opacity-100'
        )
      }
      title={muted ? t('nav.notFollowed') : undefined}
    >
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="nav-bar" className="absolute inset-y-0 left-0 w-[2px]" style={{ background: league.accent }} />}
          {minor && (
            <span className="t-mono w-8 text-[10px]" style={{ color: isActive ? league.accent : undefined }}>
              {index}
            </span>
          )}
          {!minor && <Flag country={league.country} />}
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate t-cond text-[13.5px]">{league.shortName}</span>
            {minor && league.members && <span className="t-mono block truncate text-[9px] tracking-wider text-fg-3">{league.members}</span>}
          </span>
          <PhaseDot phase={status?.phase} />
        </>
      )}
    </NavLink>
  )
}

/** Minor-league levels grouped under the league whose system they belong to (MLB, NPB, KBO). */
function minorsByParent(): { parent: LeagueDef; levels: LeagueDef[] }[] {
  const out: { parent: LeagueDef; levels: LeagueDef[] }[] = []
  for (const l of MINOR_LEAGUES) {
    const parent = l.parent ? getLeague(l.parent) : undefined
    if (!parent) continue
    const entry = out.find((x) => x.parent.id === parent.id)
    if (entry) entry.levels.push(l)
    else out.push({ parent, levels: [l] })
  }
  return out
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <div className="label mb-1.5 flex items-center gap-2 px-4 text-[9.5px]">
      {children}
      <span className="h-px flex-1 bg-line" />
    </div>
  )
}

export function Sidebar() {
  const { data: statuses } = useLeagueStatuses()
  const now = useNow(60_000)
  const byLeague = new Map(statuses?.map((s) => [s.league, s]))
  const open = useNavOpen()

  return (
    <>
    {/* Below 1024 px (tablets, phones): the list is a drawer over the page, closed by tapping outside it. */}
    {open && <div className="fixed inset-0 z-40 bg-black/55 lg:hidden" aria-hidden onClick={() => setNavOpen(false)} />}
    <aside
      className={cx(
        'flex w-[232px] shrink-0 flex-col border-r border-line bg-bg-deep',
        'max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-[280px] max-lg:transition-transform max-lg:duration-200',
        !open && 'max-lg:-translate-x-full max-lg:invisible'
      )}
      aria-label={t('nav.leagues')}
    >
      <nav className="flex flex-col pt-3">
        <NavItem to="/" icon={<HomeIcon />} label={t('nav.home')} />
      </nav>

      <div className="flex-1 overflow-y-auto pb-4">
        {/* One list in the owner's priority order: no tier headings. */}
        <div className="mt-4">
          <GroupLabel>{t('nav.leagues')}</GroupLabel>
          {MAIN_LEAGUES.map((l) => (
            <LeagueItem key={l.id} league={l} status={byLeague.get(l.id)} main />
          ))}
        </div>

        <div className="mt-5">
          <GroupLabel>{t('nav.minors')}</GroupLabel>
          {minorsByParent().map(({ parent, levels }) => (
            <div key={parent.id} className="mb-2">
              <div className="flex items-center gap-2 px-4 pb-1 pt-1">
                <Flag country={parent.country} />
                <span className="t-cond text-[11px] tracking-wide text-fg-3">{parent.shortName}</span>
              </div>
              {levels.map((l) => (
                <LeagueItem key={l.id} league={l} status={byLeague.get(l.id)} />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-line">
        <WbcCountdown now={now} />
        <NavItem to="/settings" icon={<GearIcon />} label={t('nav.settings')} />
      </div>
    </aside>
    </>
  )
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 20 20" className="inline h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M4 3.5h12v7l-6 6-6-6z" strokeLinejoin="round" />
    </svg>
  )
}

function GearIcon() {
  return (
    <svg viewBox="0 0 20 20" className="inline h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <circle cx="10" cy="10" r="2.6" />
      <path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M4.7 15.3l1.6-1.6M13.7 6.3l1.6-1.6" strokeLinecap="square" />
    </svg>
  )
}
