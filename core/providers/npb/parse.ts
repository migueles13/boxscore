/**
 * Parsers for npb.jp pages (pure, tested against recorded pages in tests/fixtures/npb).
 * English pages (`/bis/eng/`): month calendars, box scores. Japanese pages: the month
 * schedule (start times) and the score page (live line score), read only for numbers
 * and team codes, never for text shown in the app.
 */

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
}

/** Visible text of an HTML fragment. */
export function textOf(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------------------------------------------------------------- calendar

export interface NpbCalendarEntry {
  /** YYYY-MM-DD (Japan). */
  date: string
  homeCode: string
  awayCode: string
  homeScore: number | null
  awayScore: number | null
  /** "*" on both sides: called off. */
  calledOff: boolean
  /** Box score page name, e.g. `s2026091501976` (farm: `fs...`). */
  page: string | null
  /** Stage label above the game ("CS First Stage", "Nippon Series", "All-Star Game"...). */
  stage: string | null
}

const GAME_RE =
  /<div>\s*(?:<a href="[^"]*\/games\/(f?s\d+)\.html">)?\s*([A-Za-z]+)\s+(\d+|\*)?\s*-\s*(\d+|\*)?\s+([A-Za-z]+)\s*(?:<\/a>)?\s*<\/div>/g

/** Games of a month calendar page (home team first, as on the site). */
export function parseCalendar(html: string): NpbCalendarEntry[] {
  const out: NpbCalendarEntry[] = []
  for (const cell of html.matchAll(/<td class="stschedule"[^>]*>([\s\S]*?)<\/td>/g)) {
    const body = cell[1]!
    const day = /f?gm(\d{4})(\d{2})(\d{2})\.html/.exec(body)
    if (!day) continue
    const date = `${day[1]}-${day[2]}-${day[3]}`
    for (const group of body.split(/<div class="stvsteam">/).slice(1)) {
      const label = /<div class="tescheaten">([\s\S]*?)<\/div>/.exec(group)
      const stage = label ? textOf(label[1]!) || null : null
      for (const m of group.matchAll(GAME_RE)) {
        const [, page, home, hs, as, away] = m
        const num = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : null)
        out.push({
          date,
          homeCode: home!,
          awayCode: away!,
          homeScore: num(hs),
          awayScore: num(as),
          calledOff: hs === '*' || as === '*',
          page: page ?? null,
          stage
        })
      }
    }
  }
  return out
}

/** Month numbers a calendar page links to (plus its own), e.g. [4, 5, ..., 10]. */
export function calendarMonths(html: string, farm: boolean, own: number): number[] {
  const re = farm ? /href="index_farm_(\d{2})\.html"/g : /href="index_(\d{2})\.html"/g
  const months = new Set<number>([own])
  for (const m of html.matchAll(re)) months.add(Number(m[1]))
  return [...months].sort((a, b) => a - b)
}

// ---------------------------------------------------------------- box score

export interface NpbBoxBatter {
  name: string
  position: string
  starter: boolean
  ab: number
  h: number
  rbi: number
  bb: number
  hbp: number
  so: number
}

export interface NpbBoxPitcher {
  name: string
  /** "(W)", "(L)", "(S)", "(H)" mark after the name. */
  mark: string | null
  ip: string
  bf: number
  h: number
  bb: number
  hbp: number
  so: number
  er: number
}

export interface NpbBox {
  awayName: string
  homeName: string
  awayScore: number | null
  homeScore: number | null
  venue: string | null
  /** "18:00" (Japan time). */
  startTime: string | null
  durationMinutes: number | null
  attendance: number | null
  /** "Game 24 ( Yakult: 14 - 10 )" */
  note: string | null
  innings: { away: (number | null)[]; home: (number | null)[] }
  totals: { away: [number, number, number]; home: [number, number, number] } | null
  /** WP / LP / S lines: "Suzuki ( 2 - 2 )". */
  decisions: { label: string; value: string }[]
  /** Home runs: "[C] S.Nakamura ( 1, 2nd inn. off Yoshimura, 1 on )". */
  homeRuns: string[]
  batters: { away: NpbBoxBatter[]; home: NpbBoxBatter[] }
  pitchers: { away: NpbBoxPitcher[]; home: NpbBoxPitcher[] }
}

const int = (s: string | undefined): number => {
  const n = Number((s ?? '').replace(/[^\d-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

const cellsOf = (row: string): string[] => [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => textOf(c[1]!))

/** "5" + "2/3" -> "5.2" (baseball notation). */
function inningsPitched(whole: string, fraction: string): string {
  const outs = /^([12])\/3$/.exec(fraction.trim())
  const w = whole.trim() || '0'
  return outs ? `${w}.${outs[1]}` : `${w}.0`
}

function section(html: string, id: string): string {
  const start = html.indexOf(`id="${id}"`)
  if (start < 0) return ''
  const next = html.indexOf('<div id="gmdiv', start + id.length + 4)
  return html.slice(start, next < 0 ? undefined : next)
}

export function parseBox(html: string): NpbBox {
  const names = [...html.matchAll(/class="contentshdname">([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1]!))
  const runs = [...html.matchAll(/class="gmboxrun">([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1]!))
  const num = (s: string | undefined) => (s && /^\d+$/.test(s) ? Number(s) : null)

  const info = section(html, 'gmdivinfo')
  const infoCells = [...info.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1]!))
  const timing = infoCells[1] ?? ''
  const dur = /T\s*-\s*(\d+):(\d{2})/.exec(timing)
  const start = /\(\s*(\d{1,2}:\d{2})\s*-/.exec(timing)
  const att = /Att\.\s*-\s*([\d,]+)/.exec(timing)
  const noteMatch = /class="gmdivnumber">([\s\S]*?)<\/div>/.exec(info)

  // Line score: inning cells, then "-", R, H, E.
  const result = section(html, 'gmdivresult')
  const lineRows = [...result.matchAll(/<tr>\s*<td class="gmscoreteam">[\s\S]*?<\/tr>/g)].map((m) =>
    [...m[0].matchAll(/<td[^>]*class="gmscore"[^>]*>([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1]!))
  )
  const lineOf = (cells: string[] | undefined) => {
    if (!cells || cells.length < 4) return { innings: [] as (number | null)[], rhe: null }
    const innings = cells.slice(0, -4).map((v) => (/^\d+$/.test(v) ? Number(v) : null))
    const [r, h, e] = cells.slice(-3).map((v) => int(v))
    return { innings, rhe: [r!, h!, e!] as [number, number, number] }
  }
  const awayLine = lineOf(lineRows[0])
  const homeLine = lineOf(lineRows[1])

  const pit = section(html, 'gmdivpit')
  const decisions = [...pit.matchAll(/class="gmresunm"[^>]*>([\s\S]*?)<\/td>\s*<td class="gmresults">([\s\S]*?)<\/td>/g)]
    .map((m) => ({ label: textOf(m[1]!).replace(/\s*:$/, ''), value: textOf(m[2]!) }))
    .filter((d) => d.label && d.value)
  const hr = section(html, 'gmdivhr')
  const homeRuns = [...hr.matchAll(/class="gmresults">([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1]!)).filter(Boolean)

  // Batting and pitching tables: blocks of "gmstats" rows, each opened by a header row.
  const table = section(html, 'gmdivtbl')
  const blocks: string[][] = []
  for (const row of table.matchAll(/<tr class="gmstats">([\s\S]*?)<\/tr>/g)) {
    if (/<th/.test(row[1]!)) blocks.push([])
    else blocks.at(-1)?.push(row[1]!)
  }
  const batters = (rows: string[] = []): NpbBoxBatter[] =>
    rows.map((r) => {
      const c = cellsOf(r)
      const [name, ...pos] = (c[0] ?? '').split(',')
      return {
        name: name!.trim(),
        position: pos.join(',').trim(),
        starter: /class="gmbatter"/.test(r),
        ab: int(c[1]),
        h: int(c[2]),
        rbi: int(c[3]),
        bb: int(c[4]),
        hbp: int(c[5]),
        so: int(c[6])
      }
    })
  const pitchers = (rows: string[] = []): NpbBoxPitcher[] =>
    rows.map((r) => {
      const c = cellsOf(r)
      const mark = /\(([WLSH])\)/.exec(c[0] ?? '')
      return {
        name: (c[0] ?? '').replace(/,?\s*\([WLSH]\)\s*$/, '').trim(),
        mark: mark ? mark[1]! : null,
        ip: inningsPitched(c[1] ?? '0', c[2] ?? ''),
        bf: int(c[3]),
        h: int(c[4]),
        bb: int(c[5]),
        hbp: int(c[6]),
        so: int(c[7]),
        er: int(c[8])
      }
    })

  return {
    awayName: names[0] ?? '',
    homeName: names[1] ?? '',
    awayScore: num(runs[0]),
    homeScore: num(runs[1]),
    venue: infoCells[0] || null,
    startTime: start ? start[1]!.padStart(5, '0') : null,
    durationMinutes: dur ? Number(dur[1]) * 60 + Number(dur[2]) : null,
    attendance: att ? Number(att[1]!.replace(/,/g, '')) : null,
    note: noteMatch ? textOf(noteMatch[1]!) || null : null,
    innings: { away: awayLine.innings, home: homeLine.innings },
    totals: awayLine.rhe && homeLine.rhe ? { away: awayLine.rhe, home: homeLine.rhe } : null,
    decisions,
    homeRuns,
    batters: { away: batters(blocks[0]), home: batters(blocks[1]) },
    pitchers: { away: pitchers(blocks[2]), home: pitchers(blocks[3]) }
  }
}

// ---------------------------------------------------------------- Japanese pages

export interface NpbJpGame {
  date: string
  homeCode: string
  awayCode: string
  /** Score page path, e.g. `/scores/2026/0915/s-c-24/`. */
  path: string
  /** "18:00" (Japan time) */
  time: string | null
  homeScore: number | null
  awayScore: number | null
}

/** The Japanese month schedule: start times and score page links. */
export function parseJpSchedule(html: string): NpbJpGame[] {
  const out: NpbJpGame[] = []
  const re = /<a href="(\/scores\/(\d{4})\/(\d{2})(\d{2})\/([a-z]+)-([a-z]+)-\d+\/)">([\s\S]*?)<\/a>/g
  for (const m of html.matchAll(re)) {
    const [, path, y, mo, d, home, away, inner] = m
    const after = html.slice(m.index! + m[0].length, m.index! + m[0].length + 900)
    const time = /<div class="time">\s*(\d{1,2}:\d{2})\s*<\/div>/.exec(after)
    const score = (cls: string) => {
      const s = new RegExp(`<div class="${cls}">\\s*(\\d+)\\s*</div>`).exec(inner!)
      return s ? Number(s[1]) : null
    }
    out.push({
      date: `${y}-${mo}-${d}`,
      homeCode: home!,
      awayCode: away!,
      path: path!,
      time: time ? time[1]!.padStart(5, '0') : null,
      homeScore: score('score1'),
      awayScore: score('score2')
    })
  }
  return out
}

export type NpbJpState = 'pregame' | 'live' | 'final' | 'calledOff' | 'unknown'

export interface NpbJpLive {
  state: NpbJpState
  inning: { number: number; half: 'top' | 'bottom' } | null
  innings: { away: (number | null)[]; home: (number | null)[] }
  totals: { away: [number, number, number]; home: [number, number, number] } | null
}

/** The Japanese score page: game state (from the 【...】 status) and line score. */
export function parseJpScore(html: string): NpbJpLive {
  const info = /<p class="game_info">([\s\S]*?)<\/p>/.exec(html)
  const status = info ? (/【([^】]+)】/.exec(info[1]!)?.[1] ?? '') : ''
  const state: NpbJpState = /試合終了|試合成立/.test(status)
    ? 'final'
    : /中止|ノーゲーム/.test(status)
      ? 'calledOff'
      : /試合前|開始前|見どころ/.test(status)
        ? 'pregame'
        : /回|試合中|中断/.test(status)
          ? 'live'
          : 'unknown'
  const row = (cls: string) => {
    const m = new RegExp(`<tr class="${cls}">([\\s\\S]*?)</tr>`).exec(html)
    if (!m) return { innings: [] as (number | null)[], rhe: null as [number, number, number] | null }
    const cells = [...m[1]!.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map((c) => ({ total: /total-/.test(c[1]!), v: textOf(c[2]!) }))
    const innings = cells.filter((c) => !c.total).map((c) => (/^\d+$/.test(c.v) ? Number(c.v) : null))
    const totals = cells.filter((c) => c.total).map((c) => int(c.v))
    return { innings, rhe: totals.length >= 3 ? ([totals[0]!, totals[1]!, totals[2]!] as [number, number, number]) : null }
  }
  const away = row('top')
  const home = row('bottom')
  const inningMatch = /(\d+)回(表|裏)/.exec(status)
  let inning: NpbJpLive['inning'] = inningMatch ? { number: Number(inningMatch[1]), half: inningMatch[2] === '表' ? 'top' : 'bottom' } : null
  if (!inning && state === 'live') {
    const lastAway = away.innings.findLastIndex((v) => v !== null)
    const lastHome = home.innings.findLastIndex((v) => v !== null)
    if (lastAway >= 0) inning = lastHome >= lastAway ? { number: lastHome + 1, half: 'bottom' } : { number: lastAway + 1, half: 'top' }
  }
  return {
    state,
    inning,
    innings: { away: away.innings, home: home.innings },
    totals: away.rhe && home.rhe ? { away: away.rhe, home: home.rhe } : null
  }
}

// ---------------------------------------------------------------- team pages

export interface NpbTeamInfo {
  /** Names by era, oldest first: "Tokyo Kyojin (1936-1946)". */
  names: { name: string; from: number; to: number | null }[]
  titles: { label: string; count: number; years: string }[]
  stadium: string | null
}

/** The English team page: names by era, championships and home stadium. */
export function parseTeamInfo(html: string): NpbTeamInfo {
  const historyAt = html.indexOf('Team History')
  const stadiumAt = html.indexOf('Stadium Information')
  const history = historyAt >= 0 ? html.slice(historyAt, stadiumAt > historyAt ? stadiumAt : undefined) : ''
  const namesLine = /<div class="teinfdtl">([\s\S]*?)<\/div>/.exec(history)
  const names = namesLine
    ? [...textOf(namesLine[1]!).matchAll(/([^()]+?)\s*\((\d{4})\s*-\s*(\d{4})?\s*\)/g)].map((m) => ({
        name: m[1]!.replace(/^\s*-\s*/, '').trim(),
        from: Number(m[2]),
        to: m[3] ? Number(m[3]) : null
      }))
    : []
  const titles = [...history.matchAll(/<tr valign="top">([\s\S]*?)<\/tr>/g)]
    .map((row) => {
      const label = /class="teinfttl"[^>]*>([\s\S]*?)<\/td>/.exec(row[1]!)
      const count = /class="teinfnum"[^>]*>\s*\((\d+)\)/.exec(row[1]!)
      const cells = [...row[1]!.matchAll(/class="teinfdtl"[^>]*>([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1]!))
      if (!label || !count) return null
      return {
        label: textOf(label[1]!).replace(/["*:]/g, '').replace(/\s+/g, ' ').trim(),
        count: Number(count[1]),
        years: (cells.at(-1) ?? '').replace(/\s*,\s*/g, ', ').trim()
      }
    })
    .filter((x): x is NpbTeamInfo['titles'][number] => x !== null)
  const stadium = stadiumAt >= 0 ? /<div class="teinfdtl">([\s\S]*?)<\/div>/.exec(html.slice(stadiumAt)) : null
  return { names, titles, stadium: stadium ? textOf(stadium[1]!) || null : null }
}

export interface NpbRosterEntry {
  group: 'pitchers' | 'catchers' | 'infielders' | 'outfielders'
  number: string
  /** "Akahoshi, Yuji" */
  name: string
  playerPage: string | null
  born: string
  throws: string
  bats: string
  note: string | null
}

/** The English roster page (current season only on the site). */
export function parseRoster(html: string): NpbRosterEntry[] {
  const out: NpbRosterEntry[] = []
  let group: NpbRosterEntry['group'] | null = null
  for (const row of html.matchAll(/<tr class="(rosterMainHead|rosterPlayer)">([\s\S]*?)<\/tr>/g)) {
    if (row[1] === 'rosterMainHead') {
      const name = textOf(/<a name="[^"]*">([\s\S]*?)<\/a>/.exec(row[2]!)?.[1] ?? '').toLowerCase()
      group = (['pitchers', 'catchers', 'infielders', 'outfielders'] as const).find((g) => g === name) ?? null
      continue
    }
    if (!group) continue
    const c = cellsOf(row[2]!)
    const page = /href="\/bis\/eng\/players\/(\d+)\.html"/.exec(row[2]!)
    out.push({
      group,
      number: c[0] ?? '',
      name: c[1] ?? '',
      playerPage: page ? page[1]! : null,
      born: c[2] ?? '',
      throws: c[5] ?? '',
      bats: c[6] ?? '',
      note: c[7] || null
    })
  }
  return out
}

/**
 * W-L-T of each team on a standings page. The layout changed over the years, so this
 * reads the page as a stream of cells: a cell that `teamOf` recognises is followed by
 * G, W, L, T.
 */
export function parseStandingsRecords(
  html: string,
  teamOf: (name: string) => string | null
): { key: string; games: number; wins: number; losses: number; ties: number }[] {
  const cells = [...html.matchAll(/<td[^>]*>([\s\S]*?)(?=<\/td>|<td|<table)/g)].map((m) => textOf(m[1]!))
  const out: { key: string; games: number; wins: number; losses: number; ties: number }[] = []
  const seen = new Set<string>()
  for (let i = 0; i < cells.length; i++) {
    const key = teamOf(cells[i]!)
    if (!key || seen.has(key)) continue
    const nums = cells.slice(i + 1, i + 5)
    if (nums.length < 4 || !nums.every((n) => /^\d+$/.test(n))) continue
    seen.add(key)
    const [games, wins, losses, ties] = nums.map(Number) as [number, number, number, number]
    out.push({ key, games, wins, losses, ties })
  }
  return out
}

// ---------------------------------------------------------------- individual stats

/** Team codes of the season's batting / pitching pages (`idb1_{code}.html`, `idp1_{code}.html`). */
export function parseStatsIndex(html: string): { batting: string[]; pitching: string[] } {
  const codes = (kind: 'b' | 'p') => [...new Set([...html.matchAll(new RegExp(`id${kind}1_([a-z]{1,2})\\.html`, 'gi'))].map((m) => m[1]!.toLowerCase()))]
  return { batting: codes('b'), pitching: codes('p') }
}

export interface NpbStatLine {
  name: string
  /** Left-handed (batters: bats left or both; pitchers: throws left), marked "*" or "+" on the page. */
  hand?: 'L' | 'S'
  /** Column label (G, PA, IP...) -> cell text. */
  cells: Record<string, string>
}

/**
 * One team's batting (idb1) or pitching (idp1) page. Two layouts: since ~2019 a plain
 * table (hand marker inside the name cell, IP as "53" + ".1" spans); before, a leading
 * marker column and the IP fraction in a column of its own.
 */
export function parseNpbPlayerStats(html: string): NpbStatLine[] {
  const isHead = (r: string) => /<th/i.test(r) && /(Player|Pitcher)\s*(<\/span>)?\s*<\/th>/.test(r)
  const body = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((m) => m[1]!).find((t) => isHead(t))
  if (!body) return []
  const headRow = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]!).find(isHead)
  if (!headRow) return []
  const heads = [...headRow.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => textOf(m[1]!))
  const nameAt = heads.findIndex((h) => h === 'Player' || h === 'Pitcher')
  const out: NpbStatLine[] = []
  for (const m of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = m[1]!
    if (/<th/i.test(row)) continue
    const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => x[1]!)
    if (tds.length < heads.length - 1 || tds.length < 5) continue
    let marker = ''
    let raw = textOf(tds[nameAt] ?? '')
    // Old layout: the marker sits in the column before the name.
    if (nameAt > 0) marker = textOf(tds[nameAt - 1] ?? '')
    const lead = /^([*+])\s*/.exec(raw)
    if (lead) {
      marker = lead[1]!
      raw = raw.slice(lead[0].length)
    }
    if (!raw) continue
    const cells: Record<string, string> = {}
    for (let i = nameAt + 1; i < heads.length; i++) {
      const label = heads[i]!
      const text = textOf(tds[i] ?? '').replace(/\s+/g, '')
      if (!label) {
        // The IP fraction column of the old layout (".1", ".2" or empty).
        if (heads[i - 1] === 'IP' && /^\.\d$/.test(text)) cells.IP = `${cells.IP ?? '0'}${text}`
        continue
      }
      cells[label] = text
    }
    out.push({ name: raw, ...(marker === '*' ? { hand: 'L' as const } : marker === '+' ? { hand: 'S' as const } : {}), cells })
  }
  return out
}

// ---------------------------------------------------------------- player pages

/** One season row of a player page: year, club as printed, column label -> cell. */
export interface NpbCareerRow {
  year: number
  /** Club as the page prints it: "Yomiuri" (English page) or "北海道日本ハム" (Japanese page). */
  club: string
  cells: Record<string, string>
}

export interface NpbPlayerPage {
  lang: 'en' | 'ja'
  /** English pages: "Akahoshi, Yuji" and the current club ("Yomiuri Giants"). Japanese pages: none (shown only with a romanised name from the register). */
  name?: string
  club?: string
  position?: string
  /** R / L / S */
  bats?: string
  throws?: string
  heightCm?: number
  weightKg?: number
  /** YYYY-MM-DD */
  born?: string
  pitching: NpbCareerRow[]
  batting: NpbCareerRow[]
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const pad2 = (n: number): string => String(n).padStart(2, '0')

/** Japanese column labels -> the English page's. */
const JA_LABELS: Record<string, string> = {
  登板: 'G',
  試合: 'G',
  勝利: 'W',
  敗北: 'L',
  セーブ: 'SV',
  H: 'HLD',
  HP: 'HP',
  完投: 'CG',
  完封勝: 'SHO',
  勝率: 'PCT',
  打者: 'BF',
  投球回: 'IP',
  安打: 'H',
  本塁打: 'HR',
  四球: 'BB',
  死球: 'HB',
  三振: 'SO',
  暴投: 'WP',
  ボーク: 'BK',
  失点: 'R',
  自責点: 'ER',
  防御率: 'ERA',
  打席: 'PA',
  打数: 'AB',
  得点: 'R',
  二塁打: '2B',
  三塁打: '3B',
  塁打: 'TB',
  打点: 'RBI',
  盗塁: 'SB',
  盗塁刺: 'CS',
  犠打: 'SH',
  犠飛: 'SF',
  併殺打: 'GDP',
  打率: 'AVG',
  長打率: 'SLG',
  出塁率: 'OBP'
}

/** Folds the nested innings tables into one cell: `<table class="table_inning">…<th>61</th><td>.2</td>…</table>` -> "61.2". */
function flattenInnings(html: string): string {
  return html.replace(/<table class="table_inning">[\s\S]*?<th>\s*(\d*)\s*<\/th>\s*<td>\s*(\.\d)?\s*<\/td>[\s\S]*?<\/table>/g, (_, w: string, f: string | undefined) => `${w || '0'}${f ?? ''}`)
}

/** The rows of `<table id="tablefix_p|b">` (the page's innings already flattened). */
function careerTable(html: string, id: string, ja: boolean): NpbCareerRow[] {
  const start = html.indexOf(`id="${id}"`)
  if (start < 0) return []
  const end = html.indexOf('</table>', start)
  const table = html.slice(start, end < 0 ? undefined : end)
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(table)?.[1] ?? ''
  const labels = cellsOf(head).map((l) => (ja ? (JA_LABELS[l] ?? l) : l))
  const out: NpbCareerRow[] = []
  // Season rows: `<tr class="registerStats">` on most pages, a bare `<tr>` on some; the totals row has no year.
  const body = /<tbody>([\s\S]*)/.exec(table)?.[1] ?? ''
  for (const tr of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const c = cellsOf(tr[1]!)
    const year = Number(c[0])
    if (!Number.isInteger(year) || year < 1936) continue
    const cells: Record<string, string> = {}
    labels.forEach((l, i) => {
      if (i > 1 && c[i] !== undefined) cells[l] = c[i]!
    })
    out.push({ year, club: c[1] ?? '', cells })
  }
  return out
}

const handOf = (s: string): string | undefined => {
  const t = s.trim().toLowerCase()
  return t.startsWith('right') || t === '右' ? 'R' : t.startsWith('left') || t === '左' ? 'L' : t.startsWith('switch') || t === '両' ? 'S' : undefined
}

/** A player's page on npb.jp: English (`/bis/eng/players/{id}.html`, active players) or Japanese (`/bis/players/{id}.html`, everyone). */
export function parseNpbPlayerPage(html: string): NpbPlayerPage | null {
  if (!/id="tablefix_[pb]"/.test(html)) return null
  const ja = !/id="pc_bio"[\s\S]{0,400}?<th>Position<\/th>/.test(html) && /年度/.test(html)
  const flat = flattenInnings(html)
  const page: NpbPlayerPage = { lang: ja ? 'ja' : 'en', pitching: careerTable(flat, 'tablefix_p', ja), batting: careerTable(flat, 'tablefix_b', ja) }
  const bio = new Map<string, string>()
  const bioHtml = /id="pc_bio"[\s\S]*?<\/table>/.exec(html)?.[0] ?? ''
  for (const tr of bioHtml.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const c = cellsOf(tr[1]!)
    if (c.length >= 2) bio.set(c[0]!, c[1]!)
  }
  if (!ja) {
    const title = textOf(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? '')
    const m = /^(.+?)[（(]([^）)]+)[）)]/.exec(title)
    if (m) {
      page.name = m[1]!.replace(/\s*,\s*/, ', ').trim()
      page.club = m[2]!.trim()
    }
    page.position = bio.get('Position')
    const [bats, throws] = (bio.get('Bats / Throws') ?? '').split('/')
    if (bats) page.bats = handOf(bats)
    if (throws) page.throws = handOf(throws)
    const hw = /(\d+)\s*cm\s*\/\s*(\d+)\s*kg/.exec(bio.get('Height / Weight') ?? '')
    if (hw) [page.heightCm, page.weightKg] = [Number(hw[1]), Number(hw[2])]
    const born = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(bio.get('Born') ?? '')
    const mi = born ? MONTHS.indexOf(born[1]!.toLowerCase()) : -1
    if (born && mi >= 0) page.born = `${born[3]}-${pad2(mi + 1)}-${pad2(Number(born[2]))}`
  } else {
    // Japanese pages: numbers only. 投打 "右投左打" = throws right, bats left.
    const hand = /^(右|左|両)投(右|左|両)打$/.exec(bio.get('投打') ?? '')
    if (hand) [page.throws, page.bats] = [handOf(hand[1]!), handOf(hand[2]!)]
    const hw = /(\d+)cm／(\d+)kg/.exec(bio.get('身長／体重') ?? '')
    if (hw) [page.heightCm, page.weightKg] = [Number(hw[1]), Number(hw[2])]
    const born = /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(bio.get('生年月日') ?? '')
    if (born) page.born = `${born[1]}-${pad2(Number(born[2]))}-${pad2(Number(born[3]))}`
  }
  return page
}
