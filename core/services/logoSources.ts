/**
 * Where each team's logo comes from. MLB Stats teams follow a fixed URL pattern;
 * the other providers register a URL when they map a team. Registered URLs are
 * saved (browser storage) so a logo can be loaded on the next visit before the provider runs again.
 */

export interface LogoSourcePersistence {
  load(): Record<string, string>
  save(urls: Record<string, string>): void
}

class LogoSources {
  private readonly urls = new Map<string, string>()
  /** Brand colours for teams whose logos are bitmaps without reliable colours. */
  private readonly colours = new Map<string, string[]>()
  private persistence: LogoSourcePersistence | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  /** Loads saved URLs and saves new ones from now on. */
  persistWith(persistence: LogoSourcePersistence): void {
    this.persistence = persistence
    try {
      for (const [id, url] of Object.entries(persistence.load())) if (!this.urls.has(id)) this.urls.set(id, url)
    } catch {
      // first visit
    }
  }

  register(teamId: string, url: string | null | undefined): void {
    if (!url || !/^https:\/\//.test(url) || this.urls.get(teamId) === url) return
    this.urls.set(teamId, url)
    this.scheduleSave()
  }

  registerColours(teamId: string, colours: string[]): void {
    this.colours.set(teamId, colours)
  }

  coloursOf(teamId: string): string[] | null {
    return this.colours.get(teamId) ?? null
  }

  get(teamId: string): string | null {
    const ms = /^ms-(\d{1,7})$/.exec(teamId)
    if (ms) return `https://www.mlbstatic.com/team-logos/${ms[1]}.svg`
    return this.urls.get(teamId) ?? null
  }

  private scheduleSave(): void {
    if (!this.persistence || this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      if (!this.persistence) return
      try {
        this.persistence.save(Object.fromEntries(this.urls))
      } catch {
        // not critical: the provider registers again next time
      }
    }, 2000)
    ;(this.saveTimer as { unref?: () => void }).unref?.()
  }
}

export const logoSources = new LogoSources()
