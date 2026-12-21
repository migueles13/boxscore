/**
 * Client for the WBSC federation stats platform. Pages are Inertia.js apps: asking
 * with `X-Inertia: true` and the current asset version returns the page props as
 * JSON; without a known version (or after a deploy) the HTML page is read once and
 * its `data-page` attribute gives both the props and the version. robots.txt of the
 * hosts in use allows everything; requests are cached hard (see TTL).
 */
import { fetchText, HttpError } from '../../lib/http'
import type { TtlCache } from '../../lib/cache'
import { createLogger } from '../../lib/log'
import type { RawWbscBoxPage, RawWbscGame, RawWbscPlay, RawWbscSchedulePage, RawWbscStats, WbscBoxData } from './raw'

const log = createLogger('wbsc')

const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN

export const WBSC_TTL = {
  scheduleActive: 60 * SEC,
  scheduleCurrent: 10 * MIN,
  schedulePast: 7 * 24 * HOUR,
  editions: 24 * HOUR,
  boxLive: 15 * SEC,
  boxFinal: 7 * 24 * HOUR,
  stats: 6 * HOUR
} as const

export type TextFetcher = (
  url: string,
  headers: Record<string, string>
) => Promise<{ status: number; headers: Headers; text: string }>

const defaultFetcher: TextFetcher = (url, headers) =>
  fetchText(url, { headers, accept: headers['X-Inertia'] ? 'application/json' : 'text/html' })

export function decodeDataPage(html: string): { version?: string; props?: unknown } | null {
  const m = /data-page="([^"]*)"/.exec(html)
  if (!m) return null
  const json = m[1]!
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
  return JSON.parse(json) as { version?: string; props?: unknown }
}

/** Event keys linked from a page (the "editions" page lists every edition of a league). */
export function parseEventKeys(html: string): string[] {
  return [...new Set([...html.matchAll(/\/events\/([a-z0-9-]+)/g)].map((m) => m[1]!))].filter((k) => k !== 'photos')
}

/** Pitch-by-pitch rows ("Called Strike 1.", "Ball 2.", "Foul."): left out of the play list. */
const PITCH_ONLY = /^(called strike|swinging strike|strike|ball|foul|foul tip|foul bunt|pitchout|intentional ball|pick-?off attempt)\b[^.]*\.?$/i

const isFinalText = (t: string | null | undefined): boolean => /^F/i.test(t ?? '')

/** Keep only what Diamond reads: the full schedule page is ~1 MB. */
export function trimGame(g: RawWbscGame): RawWbscGame {
  const keep: RawWbscGame = { id: g.id }
  for (const [k, v] of Object.entries(g)) {
    if (k === 'home_team' || k === 'away_team') continue
    if (/^(umpire|scorer|tc)\d|_name$|^documents$/.test(k)) continue
    if (v === null || typeof v === 'object') continue
    ;(keep as unknown as Record<string, unknown>)[k] = v
  }
  for (const side of ['home_team', 'away_team'] as const) {
    const t = g[side]
    if (t) {
      keep[side] = {
        teamid: t.teamid,
        teamcode: t.teamcode,
        teamlabel: t.teamlabel,
        groups: (t.groups ?? []).map((x) => ({ id: x.id, name: x.name, wbsc_tournament_round_id: x.wbsc_tournament_round_id }))
      }
    }
  }
  return keep
}

export class WbscClient {
  private readonly versions = new Map<string, string>()

  constructor(
    private readonly cache: TtlCache,
    private readonly fetcher: TextFetcher = defaultFetcher
  ) {}

  /** Props of an Inertia page. */
  async page<T>(host: string, path: string): Promise<T> {
    const url = `${host}${path}`
    const version = this.versions.get(host)
    if (version) {
      const res = await this.fetcher(url, {
        'X-Inertia': 'true',
        'X-Inertia-Version': version,
        'X-Requested-With': 'XMLHttpRequest'
      })
      if (res.status === 200 && (res.headers.get('content-type') ?? '').includes('json')) {
        return (JSON.parse(res.text) as { props: T }).props
      }
      if (res.status !== 409 && res.status !== 200) throw new HttpError(`HTTP ${res.status} for ${url}`, url, res.status)
      log.info(`asset version changed on ${host}`)
      this.versions.delete(host)
    }
    const res = await this.fetcher(url, {})
    if (res.status !== 200) throw new HttpError(`HTTP ${res.status} for ${url}`, url, res.status)
    const page = decodeDataPage(res.text)
    if (!page?.props) throw new HttpError(`No page data at ${url}`, url, res.status)
    if (page.version) this.versions.set(host, page.version)
    return page.props as T
  }

  /** Event keys of every edition linked from a league's "editions" page. */
  editions(host: string, locale: string, seedEvent: string): Promise<string[]> {
    const url = `${host}/${locale}/events/${seedEvent}/editions`
    return this.cache.get(
      url,
      WBSC_TTL.editions,
      async () => {
        const res = await this.fetcher(url, {})
        if (res.status !== 200) throw new HttpError(`HTTP ${res.status} for ${url}`, url, res.status)
        return parseEventKeys(res.text)
      },
      { persist: true }
    )
  }

  /** Every game of one event (= one league season), trimmed. */
  schedule(host: string, locale: string, eventKey: string, current: boolean, today: string): Promise<RawWbscSchedulePage> {
    const path = `/${locale}/events/${eventKey}/schedule-and-results`
    return this.cache.get<RawWbscSchedulePage>(
      `${host}${path}`,
      (v) => {
        if (!current) return WBSC_TTL.schedulePast
        const active = (v.games ?? []).some(
          (g) => g.start_date === today || (g.start ?? '').startsWith(today) || g.gamestatus === 1
        )
        return active ? WBSC_TTL.scheduleActive : WBSC_TTL.scheduleCurrent
      },
      async () => {
        const props = await this.page<RawWbscSchedulePage>(host, path)
        return {
          games: (props.games ?? []).map(trimGame),
          ...(props.tournament ? { tournament: props.tournament } : {})
        }
      },
      { persist: true }
    )
  }

  /** Season stats of every player of an event (the platform's own JSON API, open in robots.txt). */
  stats(host: string, eventKey: string, section: 'batting' | 'pitching', current: boolean): Promise<RawWbscStats> {
    const url = `${host}/api/v1/stats/events/${eventKey}/index?section=players&stats-section=${section}`
    return this.cache.get<RawWbscStats>(
      url,
      current ? WBSC_TTL.stats : WBSC_TTL.schedulePast,
      async () => {
        const res = await this.fetcher(url, { Accept: 'application/json' })
        if (res.status !== 200) throw new HttpError(`HTTP ${res.status} for ${url}`, url, res.status)
        const body = JSON.parse(res.text) as RawWbscStats
        return { data: (body.data ?? []).map(({ link: _link, ...rest }) => rest) }
      },
      { persist: true }
    )
  }

  /** Box score, lineups and play-by-play of one game, trimmed. */
  box(host: string, locale: string, eventKey: string, gameId: number): Promise<WbscBoxData> {
    const path = `/${locale}/events/${eventKey}/schedule-and-results/box-score/${gameId}`
    return this.cache.get<WbscBoxData>(
      `${host}${path}`,
      (v) => (isFinalText(v.game.gamestatustext) ? WBSC_TTL.boxFinal : WBSC_TTL.boxLive),
      async () => {
        const props = await this.page<RawWbscBoxPage>(host, path)
        const o = props.viewData?.original
        if (!o?.gameData) throw new HttpError(`No box score for game ${gameId}`, `${host}${path}`, 404)
        const plays: RawWbscPlay[] = []
        const innings = Object.keys(o.gamePlays?.all ?? {})
          .map(Number)
          .sort((a, b) => a - b)
        for (const n of innings) {
          const inning = o.gamePlays!.all![String(n)]!
          for (const half of ['top', 'bot', 'bottom'] as const) {
            for (const p of inning[half] ?? []) {
              if (!p.narrative || p.narrative === 'Play Ball' || PITCH_ONLY.test(p.narrative.trim())) continue
              plays.push({
                id: p.id,
                // The source's own "home" flag is not reliable: the half comes from the key.
                home: half === 'top' ? 0 : 1,
                inning: p.inning ?? n,
                balls: p.balls,
                strikes: p.strikes,
                outs: p.outs,
                batterid: p.batterid,
                pitcherid: p.pitcherid,
                narrative: p.narrative,
                runs: p.runs,
                rbi: p.rbi,
                out: p.out,
                h: p.h,
                double: p.double,
                triple: p.triple,
                homerun: p.homerun,
                strikeout: p.strikeout,
                bb: p.bb,
                hbp: p.hbp,
                sac: p.sac,
                roe: p.roe,
                sb: p.sb,
                cs: p.cs,
                pa: p.pa
              })
            }
          }
        }
        // boxScore also carries "totals" and "pitchers": keep the per-team lineups only.
        const box = Object.fromEntries(Object.entries(o.boxScore ?? {}).filter(([k]) => /^\d+$/.test(k)))
        return { game: trimGame(o.gameData), box, plays }
      },
      { persist: true }
    )
  }
}
