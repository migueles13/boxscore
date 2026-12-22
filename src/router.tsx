import { createHashRouter } from 'react-router'
import { AppShell } from './components/layout/AppShell'
import { HomeRoute } from './routes/Home'
import { RouteError } from './routes/RouteError'

/**
 * Hash routing: GitHub Pages serves static files only (no server to answer deep links).
 * Home comes with the first download; the other pages load when first opened.
 */
export const router = createHashRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      {
        // A page that fails keeps the top bar and the sidebar around it.
        errorElement: <RouteError />,
        children: [
      { index: true, element: <HomeRoute /> },
      { path: 'league/:leagueId', lazy: async () => ({ Component: (await import('./routes/League')).LeagueRoute }) },
      { path: 'team/:leagueId/:teamId', lazy: async () => ({ Component: (await import('./routes/Team')).TeamRoute }) },
      { path: 'game/:gameId', lazy: async () => ({ Component: (await import('./routes/Game')).GameRoute }) },
      { path: 'player/:playerId', lazy: async () => ({ Component: (await import('./routes/Player')).PlayerRoute }) },
      { path: 'settings', lazy: async () => ({ Component: (await import('./routes/Settings')).SettingsRoute }) },
      { path: '*', lazy: async () => ({ Component: (await import('./routes/NotFound')).NotFoundRoute }) }
        ]
      }
    ]
  }
])
