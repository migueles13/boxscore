/**
 * beisbolencuba.com parsers (Cuban Serie Nacional): pure functions over the HTML
 * pages, tested with recorded fixtures. The site is in Spanish; only numbers, codes and
 * proper names are read from it (stage names and labels are mapped to English here).
 */

export const CUBA_BASE = 'https://www.beisbolencuba.com'

const MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  nbsp: ' ',
  quot: '"',
  lt: '<',
  gt: '>',
  '#39': "'",
  apos: "'"
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&([aeiouAEIOU])(acute|grave|uml|circ);/g, (_, v: string, k: string) => v.normalize('NFD') + ({ acute: '́', grave: '̀', uml: '̈', circ: '̂' } as Record<string, string>)[k]!)
    .replace(/&(n|N)tilde;/g, (_, n: string) => (n === 'n' ? 'ñ' : 'Ñ'))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&(\w+|#39);/g, (m, k: string) => ENTITIES[k] ?? m)
    .normalize('NFC')
}

export const stripTags = (s: string): string =>
  decodeEntities(s.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

/** "4 de octubre de 2026" -> 2026-10-04 */
export function spanishDate(text: string): string | null {
  const m = /(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/i.exec(decodeEntities(text))
  const month = m ? MONTHS[m[2]!.toLowerCase()] : undefined
  if (!m || !month) return null
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
}

// ---------------------------------------------------------------- seasons and stages

export interface CubaSeasonRef {
  /** First calendar year of the season (2026-2027 -> 2026). */
  season: number
  slug: string
  /** The season spans two years ("2026-2027"); the 2022-2024 editions were played within one. */
  span: boolean
}

/** Serie Nacional editions on the /series page, newest first. */
export function parseSeasonList(html: string): CubaSeasonRef[] {
  const out = new Map<number, CubaSeasonRef>()
  for (const m of html.matchAll(/href="\/series\/(serie-nacional-beisbol-(\d{4})(?:-(\d{4}))?)"/g)) {
    const season = Number(m[2])
    out.set(season, { season, slug: m[1]!, span: !!m[3] })
  }
  return [...out.values()].sort((a, b) => b.season - a.season)
}

export type StageKind = 'regular' | 'group' | 'knockout'

export interface CubaStage {
  slug: string
  name: string
  kind: StageKind
  order: number
}

/** Stage slugs used by the site since 2009-10, in the order they are played. */
const STAGES: Record<string, Omit<CubaStage, 'slug'>> = {
  clasificatoria: { name: 'Regular season', kind: 'regular', order: 0 },
  'todos-contra': { name: 'Regular season', kind: 'regular', order: 0 },
  'primera-fase': { name: 'Regular season', kind: 'regular', order: 0 },
  'segunda-fase': { name: 'Second stage', kind: 'group', order: 1 },
  repechajes: { name: 'Repechage', kind: 'knockout', order: 2 },
  'serie-de-comodines': {
    name: 'Wild Card Series',
    kind: 'knockout',
    order: 2
  },
  'cuartos-de-final': { name: 'Quarterfinals', kind: 'knockout', order: 3 },
  'play-off-cuartos-de-final': {
    name: 'Quarterfinals',
    kind: 'knockout',
    order: 3
  },
  semifinales: { name: 'Semifinals', kind: 'knockout', order: 4 },
  'play-off-semifinal': { name: 'Semifinals', kind: 'knockout', order: 4 },
  finales: { name: 'Finals', kind: 'knockout', order: 5 },
  final: { name: 'Final', kind: 'knockout', order: 6 },
  'play-off-final': { name: 'Final', kind: 'knockout', order: 6 },
  'gran-final': { name: 'Grand Final', kind: 'knockout', order: 6 }
}

/** The stages listed on a season page, in playing order. Unknown slugs are knockout rounds before the final. */
export function parseStages(html: string, seasonSlug: string): CubaStage[] {
  const seen = new Set<string>()
  const out: CubaStage[] = []
  const re = new RegExp(`href="/series/${seasonSlug}/([a-z0-9-]+)"`, 'g')
  for (const m of html.matchAll(re)) {
    const slug = m[1]!
    if (seen.has(slug)) continue
    seen.add(slug)
    const known = STAGES[slug]
    const name = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    out.push({
      slug,
      ...(known ?? { name, kind: 'knockout' as const, order: 5.5 })
    })
  }
  return out.sort((a, b) => a.order - b.order)
}

// ---------------------------------------------------------------- calendar

export interface CubaRawSide {
  slug: string
  abbreviation: string
  runs: number | null
}

export interface CubaRawGame {
  /** The site's game number (`g16649`). */
  gid: number
  date: string
  /** Game page path, e.g. `/series/…/clasificatoria/artemisa-contra-isla-de-la-juventud-1.html`. */
  path: string
  /** "Final", "Esperando" (not played yet)… */
  state: string
  /** Game number between these two teams in the stage. */
  number: number
  away: CubaRawSide
  home: CubaRawSide
}

/** Every game on a stage page (the calendar), away team first as the site prints it. */
export function parseStageGames(html: string): CubaRawGame[] {
  const out: CubaRawGame[] = []
  let date: string | null = null
  const re = /title="Resultados del d(?:&iacute;|í)a ([^"]+)"|<table id="g(\d+)" class="fpgt[^"]*">([\s\S]*?)<\/table>/g
  for (const m of html.matchAll(re)) {
    if (m[1]) {
      date = spanishDate(m[1])
      continue
    }
    if (!date) continue
    const body = m[3]!
    const head = /<a href="([^"]+-(\d+)\.html)"[^>]*>([^<]*)<\/a>/.exec(body)
    const rows = [...body.matchAll(/baseballteams\/([a-z0-9-]+?)(?:_s)?\.(?:jpg|png|gif)"[\s\S]*?<span>([\s\S]*?)<\/span><\/td><td>([\s\S]*?)<\/td>/g)]
    if (!head || rows.length < 2) continue
    const side = (r: RegExpMatchArray): CubaRawSide => {
      const runs = stripTags(r[3]!)
      return {
        slug: r[1]!,
        abbreviation: stripTags(r[2]!),
        runs: /^\d+$/.test(runs) ? Number(runs) : null
      }
    }
    out.push({
      gid: Number(m[2]),
      date,
      path: head[1]!,
      state: stripTags(head[3]!),
      number: Number(head[2]),
      away: side(rows[0]!),
      home: side(rows[1]!)
    })
  }
  return out
}

// ---------------------------------------------------------------- game page

export interface CubaBatter {
  slug?: string
  name: string
  shortName: string
  position: string
  substitute: boolean
  ab: number
  r: number
  h: number
  doubles: number
  triples: number
  hr: number
  rbi: number
  e: number
}

export interface CubaPitcher {
  slug?: string
  name: string
  shortName: string
  ip: string
  bf: number
  h: number
  r: number
  er: number
  so: number
  bb: number
  hbp: number
}

export interface CubaGamePage {
  /** "1:30 PM", Cuban local time. */
  time?: string
  innings: { away: (number | null)[]; home: (number | null)[] }
  totals: {
    away: { r: number; h: number; e: number }
    home: { r: number; h: number; e: number }
  } | null
  batters: { away: CubaBatter[]; home: CubaBatter[] }
  pitchers: { away: CubaPitcher[]; home: CubaPitcher[] }
  decisions: { winner?: string; loser?: string; save?: string }
}

const cells = (row: string): string[] => [...row.matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/g)].filter((c) => !/bgsep/.test(c[1]!)).map((c) => c[2]!)
const num = (s: string | undefined): number => {
  const n = Number(stripTags(s ?? ''))
  return Number.isFinite(n) ? n : 0
}

/** Spanish position codes -> English ("D" is the designated hitter). */
const POSITIONS: Record<string, string> = {
  D: 'DH',
  BD: 'DH',
  BE: 'PH',
  CE: 'PR',
  P: 'P',
  C: 'C',
  SS: 'SS',
  LF: 'LF',
  CF: 'CF',
  RF: 'RF',
  '1B': '1B',
  '2B': '2B',
  '3B': '3B'
}

/** The site sometimes types a name in lower case ("ángel Alfredo"). */
const capital = (s: string): string => s.charAt(0).toLocaleUpperCase('es') + s.slice(1)

function player(cell: string): {
  slug?: string
  name: string
  shortName: string
  rest: string
} {
  const a = /<a href="\/series\/[^/]+\/([a-z0-9-]+)\.html" title="([^"]*)">([\s\S]*?)<\/a>([\s\S]*)/.exec(cell)
  if (!a) return { name: stripTags(cell), shortName: stripTags(cell), rest: '' }
  return {
    slug: a[1]!,
    name: capital(decodeEntities(a[2]!).trim()),
    shortName: capital(stripTags(a[3]!)),
    rest: stripTags(a[4]!)
  }
}

export function parseGamePage(html: string): CubaGamePage {
  const time = /<\/time><\/a>\s*\((\d{1,2}:\d{2}\s*[AP]M)\)/i.exec(html)?.[1]
  const page: CubaGamePage = {
    ...(time ? { time } : {}),
    innings: { away: [], home: [] },
    totals: null,
    batters: { away: [], home: [] },
    pitchers: { away: [], home: [] },
    decisions: {}
  }
  // Linescore: the first "stats" table; away row first.
  const line = /<table class="stats">([\s\S]*?)<\/table>/.exec(html)?.[1] ?? ''
  const teamRows = [...line.matchAll(/<tr><td class="bgteam">([\s\S]*?)<\/tr>/g)].map((r) => cells(`<td class="bgteam">${r[1]}`))
  if (teamRows.length === 2) {
    const [a, h] = teamRows as [string[], string[]]
    const inningsOf = (r: string[]) =>
      r.slice(1, -3).map((c) => {
        const v = stripTags(c)
        return /^\d+$/.test(v) ? Number(v) : null
      })
    page.innings = { away: inningsOf(a), home: inningsOf(h) }
    const tot = (r: string[]) => ({
      r: num(r.at(-3)),
      h: num(r.at(-2)),
      e: num(r.at(-1))
    })
    page.totals = { away: tot(a), home: tot(h) }
  }
  // Box tables, in order: away batting, home batting, away pitching, home pitching.
  const tables = [...html.matchAll(/<table class="stats batters">([\s\S]*?)<\/table>/g)].map((m) => m[1]!)
  const batting = tables.filter((t) => / al bate/i.test(t))
  const pitching = tables.filter((t) => /Pitcheo /i.test(t))
  const rowsOf = (t: string) => [...t.matchAll(/<tr><td class="bgplayer">([\s\S]*?)<\/tr>/g)].map((r) => cells(`<td class="bgplayer">${r[1]}`))
  const batters = (t: string | undefined): CubaBatter[] =>
    t
      ? rowsOf(t).map((c) => {
          const p = player(c[0]!)
          const substitute = /^\(\d+\)/.test(p.rest)
          const pos =
            p.rest
              .replace(/^\(\d+\),?/, '')
              .split(',')
              .map((x) => POSITIONS[x.trim()] ?? x.trim())
              .filter(Boolean)
              .join('-') || (substitute ? 'PH' : '')
          return {
            ...(p.slug ? { slug: p.slug } : {}),
            name: p.name,
            shortName: p.shortName,
            position: pos,
            substitute,
            ab: num(c[1]),
            r: num(c[2]),
            h: num(c[3]),
            doubles: num(c[4]),
            triples: num(c[5]),
            hr: num(c[6]),
            rbi: num(c[7]),
            e: num(c[8])
          }
        })
      : []
  const pitchers = (t: string | undefined): CubaPitcher[] =>
    t
      ? rowsOf(t).map((c) => {
          const p = player(c[0]!)
          return {
            ...(p.slug ? { slug: p.slug } : {}),
            name: p.name,
            shortName: p.shortName,
            ip: stripTags(c[1] ?? '0.0'),
            bf: num(c[2]),
            h: num(c[3]),
            r: num(c[4]),
            er: num(c[5]),
            so: num(c[6]),
            bb: num(c[7]),
            hbp: num(c[8])
          }
        })
      : []
  page.batters = { away: batters(batting[0]), home: batters(batting[1]) }
  page.pitchers = { away: pitchers(pitching[0]), home: pitchers(pitching[1]) }
  const decision = (label: string) => {
    const m = new RegExp(`<h3>${label}:\\s*([^<]+)</h3>`).exec(html)
    return m ? decodeEntities(m[1]!).trim() : undefined
  }
  const winner = decision('Gan(?:&oacute;|ó)')
  const loser = decision('Perdi(?:&oacute;|ó)')
  const save = decision('Salv(?:&oacute;|ó)')
  page.decisions = {
    ...(winner ? { winner } : {}),
    ...(loser ? { loser } : {}),
    ...(save ? { save } : {})
  }
  return page
}

// ---------------------------------------------------------------- standings

export interface CubaStandingRow {
  slug: string
  name: string
  wins: number
  losses: number
  streak?: string
  home?: string
  away?: string
  runsScored: number
  runsAllowed: number
}

export interface CubaStandingGroup {
  /** The site's group name ("Grupo Occidental"), or null for a single table. */
  name: string | null
  rows: CubaStandingRow[]
}

/** A stage's `posiciones` page: one table per group. */
export function parseStandings(html: string): CubaStandingGroup[] {
  const out: CubaStandingGroup[] = []
  for (const t of html.matchAll(/<table class="stats">([\s\S]*?)<\/table>/g)) {
    if (!/title="Juegos ganados"/.test(t[1]!)) continue
    // Several groups can share one table: each starts with a header row naming it.
    for (const part of t[1]!.split(/(?=<tr><th colspan="2">)/)) {
      const body = part
      if (!/<th colspan="2">/.test(body)) continue
      const name = /<th colspan="2"><strong>([^<]*)<\/strong><\/th>/.exec(body)?.[1]
      const rows: CubaStandingRow[] = []
      for (const r of body.matchAll(/<tr><td>[\s\S]*?<\/tr>/g)) {
        const c = cells(r[0])
        const team = /baseballteams\/([a-z0-9-]+?)(?:_s)?\.(?:jpg|png|gif)"[\s\S]*?title="([^"]*)"/.exec(c[1] ?? '')
        if (!team) continue
        const streak = stripTags(c[7] ?? '')
        const m = /^([+-])(\d+)$/.exec(streak)
        rows.push({
          slug: team[1]!,
          name: decodeEntities(team[2]!),
          wins: num(c[3]),
          losses: num(c[4]),
          ...(m ? { streak: `${m[1] === '+' ? 'W' : 'L'}${m[2]}` } : {}),
          home: stripTags(c[8] ?? '').replace(/\s/g, ''),
          away: stripTags(c[9] ?? '').replace(/\s/g, ''),
          runsScored: num(c[10]),
          runsAllowed: num(c[11])
        })
      }
      if (rows.length) out.push({ name: name ? decodeEntities(name).trim() : null, rows })
    }
  }
  return out
}

// ---------------------------------------------------------------- player stats

export interface CubaStatLine {
  slug?: string
  name: string
  /** Header label -> cell text (VB, C, H, INN, PCL…). */
  cells: Record<string, string>
}

/** A stats list (a team's full list, or the league's top 40). */
export function parseStatList(html: string): CubaStatLine[] {
  const table = /<table class="stats"[^>]*>([\s\S]*?)<\/table>/.exec(html)?.[1]
  if (!table) return []
  const head = /<tr>([\s\S]*?)<\/tr>/.exec(table)?.[1] ?? ''
  const labels = [...head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((h) => stripTags(h[1]!))
  const out: CubaStatLine[] = []
  for (const r of table.matchAll(/<tr(?:\s+class="[^"]*")?\s*>([\s\S]*?)<\/tr>/g)) {
    if (/<th/.test(r[1]!)) continue
    const c = cells(r[0])
    const p = player(c[1] ?? '')
    if (!p.name) continue
    const map: Record<string, string> = {}
    labels.forEach((l, i) => {
      if (i >= 2) map[l] = stripTags(c[i] ?? '')
    })
    out.push({
      ...(p.slug ? { slug: p.slug } : {}),
      name: p.shortName || p.name,
      cells: map
    })
  }
  return out
}
