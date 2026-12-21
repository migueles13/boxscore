import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router'
import { motion } from 'framer-motion'
import { usePrefs } from '@/lib/queries'
import { setNavOpen } from '@/lib/navStore'
import { useTournamentView } from '@/lib/tournament'
import { EASE } from '../ui'
import { TitleBar } from './TitleBar'
import { Sidebar } from './Sidebar'
import { NewsStrip } from './NewsStrip'
import { SearchPalette } from './SearchPalette'

export function AppShell() {
  const { data: prefs } = usePrefs()
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (prefs) document.documentElement.dataset.theme = prefs.theme
  }, [prefs])

  // Tournament Mode paints the site's accent: the final's colours while it is exclusive, the WBC's while it is played.
  // A replayed Home (?asOf=) is painted as it was on that day.
  const replayAsOf = location.pathname === '/' ? (new URLSearchParams(location.search).get('asOf') ?? undefined) : undefined
  const tour = useTournamentView(replayAsOf)
  const wbcOn = tour.state?.events.some((e) => e.kind === 'wbc' && e.stage !== 'preview')
  const theme = tour.exclusive ? tour.state!.events[0]?.theme : wbcOn ? 'wbc' : undefined
  useEffect(() => {
    if (theme) document.documentElement.dataset.tournament = theme
    else delete document.documentElement.dataset.tournament
  }, [theme])

  // New page, back to the top.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  // Phone: the league drawer closes on every navigation.
  useEffect(() => {
    setNavOpen(false)
  }, [location.pathname, location.search])

  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="relative flex min-w-0 flex-1 flex-col">
          <main ref={mainRef} className="app-bg min-h-0 flex-1 overflow-y-auto max-md:overflow-x-hidden">
            {/* Fade in on each new page; no exit animation, so the old page never shows the new outlet. */}
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="relative z-10 mx-auto max-w-[1440px] px-10 pb-20 pt-9 max-md:px-4 max-md:pb-14 max-md:pt-5"
            >
              <Outlet />
            </motion.div>
          </main>
          <NewsStrip />
        </div>
      </div>
      <SearchPalette />
    </div>
  )
}
