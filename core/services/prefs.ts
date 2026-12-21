import { LEAGUES, type LeagueId } from '@shared/leagues'
import type { ThemeMode, UserPrefs } from '@shared/types'

/** Every league with a source, in the owner's order (the "Soon" ones stay out). */
export const SITE_LEAGUES: LeagueId[] = LEAGUES.filter((l) => l.available).map((l) => l.id)

export const DEFAULT_PREFS: UserPrefs = {
  theme: 'dark',
  leagues: SITE_LEAGUES,
  dayRolloverHour: 6
}

export interface ThemeStorage {
  load(): ThemeMode | null
  save(theme: ThemeMode): void
}

/** The site's settings: fixed, except the theme, which each visitor keeps in their browser. */
export class SitePrefs {
  private theme: ThemeMode

  constructor(private readonly storage?: ThemeStorage) {
    this.theme = storage?.load() ?? DEFAULT_PREFS.theme
  }

  get(): UserPrefs {
    return { ...DEFAULT_PREFS, theme: this.theme }
  }

  /** Only the theme can change; anything else in the patch is ignored. */
  set(patch: Partial<UserPrefs>): UserPrefs {
    if (patch.theme === 'dark' || patch.theme === 'light') {
      this.theme = patch.theme
      this.storage?.save(this.theme)
    }
    return this.get()
  }
}
