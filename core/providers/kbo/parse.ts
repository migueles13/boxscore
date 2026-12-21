/**
 * eng.koreabaseball.com parsers (KBO League): pure functions over the English site's
 * ASP.NET pages, tested with recorded fixtures. The Korean site (www.koreabaseball.com)
 * shuts out every crawler in its robots.txt, so it is never read.
 */

export const KBO_BASE = 'https://eng.koreabaseball.com'

/** Prefix of the ASP.NET control names on every page. */
export const KBO_FORM = 'ctl00$ctl00$ctl00$ctl00$cphContainer$cphContainer$cphContent$cphContent$'

const text = (s: string): string =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

const num = (s: string | undefined): number | null => {
  if (s === undefined) return null
  const v = Number(s.replace(/,/g, '').replace(/%$/, ''))
  return s.trim() !== '' && s.trim() !== '-' && Number.isFinite(v) ? v : null
}

/** Hidden fields of the page's form, for the next postback. */
export function formFields(html: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = /name="([^"]*)"/.exec(m[0])?.[1]
    if (name) out[name] = (/value="([^"]*)"/.exec(m[0])?.[1] ?? '').replace(/&amp;/g, '&')
  }
  return out
}

// ---------------------------------------------------------------- month schedule

export interface KboScheduleGame {
  date: string
  /** "REGULAR", "EXHIBITION", "Wild Card", "Playoff Semi-final game1", "Korean Series game3"... */
  type: string
  /** Local (KST) start, "18:30". */
  time: string | null
  /** Team names as the site writes them ("HANWHA", "DOOSAN"): the visitors first. */
  away: string
  home: string
  awayRuns: number | null
  homeRuns: number | null
  venue: string | null
  /** "POSTPONED", "CANCELED"... ("-" when nothing). */
  note: string | null
}

/** "2026.06" -> [2026, 6]. */
export function parseScheduleMonth(html: string): [number, number] | null {
  const m = /lblGameMonth">(\d{4})\.(\d{2})</.exec(html)
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** Daily Schedule page (one month): the date and type cells span the day's rows. */
export function parseSchedule(html: string): KboScheduleGame[] {
  const ym = parseScheduleMonth(html)
  if (!ym) return []
  const body = /<table summary="schdule">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? ''
  const out: KboScheduleGame[] = []
  let date = ''
  let type = ''
  for (const row of body.split(/<\/tr>/)) {
    const d = /title="DATE"[^>]*>\s*(\d{2})\.(\d{2})/.exec(row)
    if (d) {
      // The page is one month; January dates on a December page do not occur.
      date = `${ym[0]}-${d[1]}-${d[2]}`
    }
    const t = /title="TYPE"[^>]*>([^<]*)</.exec(row)
    if (t) type = text(t[1]!)
    const teams = [...row.matchAll(/title="GAME" class="loop_[rl]">([\s\S]*?)<\/td>/g)].map((m) => text(m[1]!))
    if (teams.length !== 2 || !date) continue
    const score = /class="score_schedule">\s*(\d*)\s*:\s*(\d*)\s*</.exec(row)
    const cell = (cls: string) => {
      const m = new RegExp(`class="${cls}">([\\s\\S]*?)</td>`).exec(row)
      return m ? text(m[1]!) : null
    }
    const note = cell('ETC')
    out.push({
      date,
      type,
      time: /^\d{1,2}:\d{2}$/.test(cell('TIME') ?? '') ? cell('TIME') : null,
      away: teams[0]!,
      home: teams[1]!,
      awayRuns: score?.[1] ? Number(score[1]) : null,
      homeRuns: score?.[2] ? Number(score[2]) : null,
      venue: cell('LOCATION') || null,
      note: note && note !== '-' ? note : null
    })
  }
  return out
}

// ---------------------------------------------------------------- day scoreboard

export interface KboScoreboardGame {
  away: string
  home: string
  awayRuns: number | null
  homeRuns: number | null
  /** "FINAL", a time, "CANCELED", or the inning while it is played. */
  state: string
  venue: string | null
  time: string | null
  winner: string | null
  loser: string | null
  save: string | null
  innings: { away: (number | null)[]; home: (number | null)[] }
  totals: { away: { r: number; h: number; e: number; b: number }; home: { r: number; h: number; e: number; b: number } } | null
}

/** Scoreboard page (one day): each game is a header block, a decisions line and a line score. */
export function parseScoreboard(html: string): KboScoreboardGame[] {
  const out: KboScoreboardGame[] = []
  const blocks = html.split('<div class="scoreboard_time">').slice(1)
  for (const block of blocks) {
    const names = [...block.matchAll(/<span class="team_name">([^<]*)<\/span>/g)].map((m) => text(m[1]!))
    if (names.length < 2) continue
    const away = /lblAwayTeamScore_\d+">([^<]*)</.exec(block)?.[1] ?? ''
    const home = /lblHomeTeamScore_\d+">([^<]*)</.exec(block)?.[1] ?? ''
    const state = text(/lblGameState_\d+">([^<]*)</.exec(block)?.[1] ?? '')
    const local = text(/<span class="local_time">([^<]*)<\/span>/.exec(block)?.[1] ?? '')
    const lt = /^(.*?)\s*(\d{1,2}:\d{2})?$/.exec(local)
    const decision = (cls: string) => {
      const m = new RegExp(`class='local_${cls}'>[WLS]:\\s*([^<]*)<`).exec(block)
      return m ? text(m[1]!) : null
    }
    const rows = [...(/<tbody>([\s\S]*?)<\/tbody>/.exec(block)?.[1] ?? '').matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) =>
      [...m[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]!))
    )
    const inn = (cells: string[] | undefined) => (cells ?? []).slice(0, 15).map((c) => num(c))
    const tot = (cells: string[] | undefined) => {
      if (!cells || cells.length < 19) return null
      const [r, h, e, b] = cells.slice(15, 19).map((c) => num(c) ?? 0) as [number, number, number, number]
      return { r, h, e, b }
    }
    const ta = tot(rows[0])
    const th = tot(rows[1])
    // Innings not played are "-": trim them, keep the played ones (an unplayed bottom 9th is null).
    const played = Math.max(lastPlayed(inn(rows[0])), lastPlayed(inn(rows[1])))
    out.push({
      away: names[0]!,
      home: names[1]!,
      awayRuns: num(away),
      homeRuns: num(home),
      state,
      venue: lt?.[1] || null,
      time: lt?.[2] ?? null,
      winner: decision('w'),
      loser: decision('l'),
      save: decision('s'),
      innings: { away: inn(rows[0]).slice(0, played), home: inn(rows[1]).slice(0, played) },
      totals: ta && th ? { away: ta, home: th } : null
    })
  }
  return out
}

function lastPlayed(cells: (number | null)[]): number {
  let n = 0
  cells.forEach((c, i) => {
    if (c !== null) n = i + 1
  })
  return n
}

// ---------------------------------------------------------------- standings

export interface KboStandingRow {
  /** The site's rank: after the postseason it is the final ranking (1 = Korean Series champion). */
  rank: number
  team: string
  games: number
  wins: number
  losses: number
  ties: number
  streak: string | null
  home: string | null
  away: string | null
}

export function parseStandings(html: string): KboStandingRow[] {
  const body = /<table summary="team standings">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? ''
  const out: KboStandingRow[] = []
  for (const m of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cell = (t: string) => {
      const c = new RegExp(`title="${t}">([^<]*)<`).exec(m[1]!)
      return c ? text(c[1]!) : ''
    }
    const rank = num(cell('RK'))
    if (rank === null) continue
    // Home/away come as W-L-T: shown as W-L (ties apart, as in the table).
    const wl = (s: string) => (/^(\d+)-(\d+)(?:-\d+)?$/.exec(s) ? s.replace(/^(\d+)-(\d+)-\d+$/, '$1-$2') : null)
    out.push({
      rank,
      team: cell('TEAM'),
      games: num(cell('GAMES')) ?? 0,
      wins: num(cell('W')) ?? 0,
      losses: num(cell('L')) ?? 0,
      ties: num(cell('D')) ?? 0,
      streak: cell('STREAK') || null,
      home: wl(cell('HOME')),
      away: wl(cell('AWAY'))
    })
  }
  return out
}

// ---------------------------------------------------------------- team stats

export interface KboStatLine {
  pcode: string
  name: string
  team: string
  /** Column title -> raw value ("AVG" -> "0.327"). */
  cells: Record<string, string>
}

/** Batting/Pitching by Teams (pages 1 and 2 split the columns; each page lists 20 players). */
export function parseTeamStats(html: string): KboStatLine[] {
  const body = /<table summary="[^"]*stats">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? ''
  const out: KboStatLine[] = []
  for (const m of body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const player = /pcode=(\d+)"[^>]*>([^<]*)</.exec(m[1]!)
    if (!player) continue
    const cells: Record<string, string> = {}
    for (const c of m[1]!.matchAll(/<td[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/td>/g)) cells[c[1]!] = text(c[2]!)
    out.push({ pcode: player[1]!, name: text(player[2]!), team: cells.TEAM ?? '', cells })
  }
  return out
}

/** Players per page of the team stats lists: a full page means there may be another. */
export const KBO_STATS_PAGE_SIZE = 20
