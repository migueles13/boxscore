/**
 * The Chadwick Bureau Register (github.com/chadwickbureau/register, ODC-By): ids of the
 * same person across sources. Diamond keeps only the people with an NPB id (~8,400):
 * their npb.jp id, MLBAM id, Baseball-Reference ids and romanised name. It links an
 * NPB career to an MLB one and names the retired NPB players (npb.jp has English pages
 * for active players only). Re-read every 30 days; the 16 files (~67 MB) are streamed
 * and dropped, never stored.
 */
import type { SearchPlayer } from '@shared/types'
import { getUserAgent } from '../lib/http'
import { createLogger } from '../lib/log'

const log = createLogger('register')
const DAY = 24 * 60 * 60 * 1000
const BASE = 'https://raw.githubusercontent.com/chadwickbureau/register/master/data'
const FILES = '0123456789abcdef'.split('').map((c) => `people-${c}.csv`)

export interface RegisterEntry {
  npb: string
  mlbam?: number
  bbref?: string
  bbrefMinors?: string
  wikidata?: string
  first: string
  last: string
  /** YYYY-MM-DD, or YYYY when the day is unknown. */
  birth?: string
  playedFirst?: number
  playedLast?: number
  /** First MLB season: only then is the MLB page the player's page (an MLBAM id alone can be a WBC or minor league one). */
  mlbFirst?: number
}

export interface RegisterStore {
  replace(entries: RegisterEntry[]): void
  byNpb(id: string): RegisterEntry | null
  byMlbam(id: number): RegisterEntry | null
  count(): number
  getMeta(key: string): string | null
  setMeta(key: string, value: string): void
}

/** One CSV line -> cells (quotes and doubled quotes; the register has no line breaks inside cells). */
export function csvCells(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

const pad2 = (s: string): string => s.padStart(2, '0')

/** The people of one register file who have an NPB id and a romanised name. */
export function parseRegister(csv: string): RegisterEntry[] {
  const lines = csv.split(/\r?\n/)
  const head = csvCells(lines[0] ?? '')
  const col = (name: string) => head.indexOf(name)
  const c = {
    npb: col('key_npb'),
    mlbam: col('key_mlbam'),
    bbref: col('key_bbref'),
    bbrefMinors: col('key_bbref_minors'),
    wikidata: col('key_wikidata'),
    first: col('name_first'),
    last: col('name_last'),
    by: col('birth_year'),
    bm: col('birth_month'),
    bd: col('birth_day'),
    pf: col('pro_played_first'),
    pl: col('pro_played_last'),
    mf: col('mlb_played_first')
  }
  if (c.npb < 0 || c.first < 0) return []
  const out: RegisterEntry[] = []
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!
    // Cheap skip: most people have no NPB id.
    if (!line) continue
    const cells = csvCells(line)
    const npb = cells[c.npb]?.trim()
    const first = cells[c.first]?.trim()
    const last = cells[c.last]?.trim()
    if (!npb || !/^\d{6,10}$/.test(npb) || !last) continue
    const y = cells[c.by]
    const m = cells[c.bm]
    const d = cells[c.bd]
    const e: RegisterEntry = { npb, first: first ?? '', last }
    const mlbam = Number(cells[c.mlbam])
    if (cells[c.mlbam] && Number.isInteger(mlbam)) e.mlbam = mlbam
    if (cells[c.bbref]) e.bbref = cells[c.bbref]
    if (cells[c.bbrefMinors]) e.bbrefMinors = cells[c.bbrefMinors]
    if (cells[c.wikidata]) e.wikidata = cells[c.wikidata]
    if (y) e.birth = m && d ? `${y}-${pad2(m)}-${pad2(d)}` : y
    if (cells[c.pf]) e.playedFirst = Number(cells[c.pf])
    if (cells[c.pl]) e.playedLast = Number(cells[c.pl])
    if (c.mf >= 0 && cells[c.mf] && e.mlbam) e.mlbFirst = Number(cells[c.mf])
    out.push(e)
  }
  return out
}

export const registerName = (e: RegisterEntry): string => [e.first, e.last].filter(Boolean).join(' ')

/** A search entry: MLB players under their MLB id (one page for the whole career). */
export function registerSearchEntry(e: RegisterEntry, thisYear: number): SearchPlayer {
  const years = e.playedFirst ? (e.playedLast && e.playedLast !== e.playedFirst ? `${e.playedFirst}–${e.playedLast}` : String(e.playedFirst)) : undefined
  return {
    id: e.mlbFirst ? `ms-${e.mlbam}` : `npb-p${e.npb}`,
    name: registerName(e),
    league: e.mlbFirst ? 'mlb' : 'npb',
    active: (e.playedLast ?? 0) >= thisYear - 1,
    ...(years ? { years } : {})
  }
}

export class PlayerRegister {
  private running: Promise<void> | null = null

  constructor(
    private readonly store: RegisterStore,
    private readonly index: { upsert(players: SearchPlayer[]): void } | null,
    private readonly fetcher: (url: string) => Promise<Response> = (url) => fetch(url, { headers: { 'User-Agent': getUserAgent() }, signal: AbortSignal.timeout(120_000) }),
    private readonly now: () => Date = () => new Date(),
    private readonly pause: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
  ) {}

  byNpb(id: string): RegisterEntry | null {
    return this.store.byNpb(id)
  }

  byMlbam(id: number): RegisterEntry | null {
    return this.store.byMlbam(id)
  }

  /** Reads the register again when it is older than 30 days (or never read). */
  refreshIfStale(): Promise<void> {
    const at = Number(this.store.getMeta('register.updatedAt') ?? 0)
    if (this.store.count() > 0 && this.now().getTime() - at < 30 * DAY) return Promise.resolve()
    return this.refresh()
  }

  refresh(): Promise<void> {
    if (!this.running) this.running = this.load().finally(() => (this.running = null))
    return this.running
  }

  private async load(): Promise<void> {
    const all: RegisterEntry[] = []
    for (const file of FILES) {
      const res = await this.fetcher(`${BASE}/${file}`)
      if (!res.ok) {
        log.warn(`register ${file}: HTTP ${res.status}; keeping the previous copy`)
        return
      }
      all.push(...parseRegister(await res.text()))
      await this.pause(1000)
    }
    if (all.length < 1000) {
      log.warn(`register: only ${all.length} NPB people; keeping the previous copy`)
      return
    }
    this.store.replace(all)
    this.store.setMeta('register.updatedAt', String(this.now().getTime()))
    const year = this.now().getUTCFullYear()
    // Players with an MLB id are found by the MLB search (with team and position): only the others go in.
    this.index?.upsert(all.filter((e) => !e.mlbFirst).map((e) => registerSearchEntry(e, year)))
    log.info(`register: ${all.length} NPB people`)
  }
}
