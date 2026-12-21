import type { LeagueId } from '@shared/leagues'
import type { LeagueAbout } from './types'

export type { LeagueAbout } from './types'

// One chunk per league, fetched when its About page is opened.
const modules = import.meta.glob<{ default: LeagueAbout }>(['./*.ts', '!./index.ts', '!./types.ts'])

/** Leagues that have an About page. */
export const ABOUT_LEAGUES: ReadonlySet<string> = new Set(Object.keys(modules).map((path) => path.slice(2, -3)))

export function hasAbout(league: LeagueId): boolean {
  return ABOUT_LEAGUES.has(league)
}

export async function loadAbout(league: LeagueId): Promise<LeagueAbout | null> {
  const load = modules[`./${league}.ts`]
  return load ? (await load()).default : null
}
