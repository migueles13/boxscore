import { createHashRouter } from 'react-router'
import { AppShell } from './components/layout/AppShell'
import { HomeRoute } from './routes/Home'
import { SettingsRoute } from './routes/Settings'
import { LeagueRoute } from './routes/League'
import { TeamRoute } from './routes/Team'
import { GameRoute } from './routes/Game'
import { PlayerRoute } from './routes/Player'
import { NotFoundRoute } from './routes/NotFound'

/** Hash routing: GitHub Pages serves static files only (no server to answer deep links). */
export const router = createHashRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: 'league/:leagueId', element: <LeagueRoute /> },
      { path: 'team/:leagueId/:teamId', element: <TeamRoute /> },
      { path: 'game/:gameId', element: <GameRoute /> },
      { path: 'player/:playerId', element: <PlayerRoute /> },
      { path: 'settings', element: <SettingsRoute /> },
      { path: '*', element: <NotFoundRoute /> }
    ]
  }
])
