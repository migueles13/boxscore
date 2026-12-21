/**
 * Records MLB Stats API responses into tests/fixtures/mlb.
 *
 *   node scripts/record-fixtures.ts          re-record the fixed fixture set
 *   node scripts/record-fixtures.ts live     snapshot every winter/MLB game that is live right now
 *                                            (linescore + live feed), for live-state tests
 *   node scripts/record-fixtures.ts sources  history/playoff/highlight fixtures, plus the WBSC
 *                                            (Czech Extraliga) and German DBL fixtures
 *   node scripts/record-fixtures.ts history  competition history: postseasons of many seasons, award
 *                                            recipients, division winners (MLB, LIDOM)
 *   node scripts/record-fixtures.ts news     every news feed (tests/fixtures/news)
 *   node scripts/record-fixtures.ts npb      NPB pages from npb.jp (calendar, box scores,
 *                                            standings, the Japanese schedule and score page)
 *
 * Uses the same identifiable User-Agent as the app and waits between requests.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'https://statsapi.mlb.com/api'
const UA = 'Diamond/0.1 (personal desktop baseball app)'
const OUT = join(import.meta.dirname, '../tests/fixtures/mlb')
const HYDRATE = 'linescore,team,probablePitcher,decisions,venue(timezone)'

mkdirSync(OUT, { recursive: true })

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function get(path: string): Promise<unknown> {
  const res = await fetch(`${BASE}/${path}`, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`)
  await sleep(250)
  return res.json()
}

async function save(name: string, path: string): Promise<unknown> {
  const body = await get(path)
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(body, null, 1))
  console.log(`saved ${name}`)
  return body
}

async function recordFixed(): Promise<void> {
  await save('league-sport17', 'v1/league?sportId=17')
  await save('league-mlb', 'v1/league?leagueIds=103,104')
  await save('schedule-sport17-2026-12-09', `v1/schedule?sportId=17&date=2026-12-09&hydrate=${HYDRATE}`)
  await save('schedule-sport17-2026-12-10', `v1/schedule?sportId=17&date=2026-12-10&hydrate=${HYDRATE}`)
  await save('schedule-sport1-2026-09-20', `v1/schedule?sportId=1&date=2026-09-20&hydrate=${HYDRATE}`)
  await save('schedule-ws-2026', `v1/schedule?sportId=1&gameType=W&season=2026&hydrate=${HYDRATE}`)
  for (const id of [131, 135, 133, 132, 595]) {
    await save(`standings-${id}-2026`, `v1/standings?leagueId=${id}&season=2026&standingsTypes=regularSeason&hydrate=team,division`)
  }
  await save('standings-mlb-2026', 'v1/standings?leagueId=103,104&season=2026&standingsTypes=regularSeason&hydrate=team,division')
  await save('teams-sport1-2026', 'v1/teams?sportId=1&season=2026')
  await save('teams-sport17-2026', 'v1/teams?sportId=17&season=2026')
  await save('linescore-851496-final', 'v1/game/851496/linescore')
  await save('boxscore-851496-final', 'v1/game/851496/boxscore')
  await save('feed-851496-final', 'v1.1/game/851496/feed/live')
}

interface ScheduleLite {
  dates: { games: { gamePk: number; status: { abstractGameState: string; codedGameState: string } }[] }[]
}

async function recordLive(): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  let found = 0
  for (const sportId of [1, 17]) {
    const s = (await get(`v1/schedule?sportId=${sportId}&hydrate=linescore`)) as ScheduleLite
    for (const g of s.dates.flatMap((d) => d.games)) {
      // 'Live' also covers warm-up (coded state P): only games actually in progress.
      if (g.status.abstractGameState !== 'Live' || g.status.codedGameState === 'P') continue
      found++
      await save(`live-linescore-${g.gamePk}-${stamp}`, `v1/game/${g.gamePk}/linescore`)
      await save(`live-feed-${g.gamePk}-${stamp}`, `v1.1/game/${g.gamePk}/feed/live`)
    }
  }
  console.log(found ? `${found} live game(s) recorded` : 'no live games right now')
}

const mode = process.argv[2]
// ---------------------------------------------------------------- other sources

function saveJson(dir: string, name: string, body: unknown): void {
  mkdirSync(join(OUT, '..', dir), { recursive: true })
  writeFileSync(join(OUT, '..', dir, `${name}.json`), JSON.stringify(body, null, 1))
  console.log(`saved ${dir}/${name}`)
}

/** Same trimming idea as the app's WBSC client: the raw page is ~1 MB. */
function trimWbscGame(g: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(g)) {
    if (/^(umpire|scorer|tc)\d|_name$|^documents$/.test(k) || v === null) continue
    if (k === 'home_team' || k === 'away_team') {
      const t = v as Record<string, unknown> & { groups?: Record<string, unknown>[] }
      out[k] = {
        teamid: t.teamid,
        teamcode: t.teamcode,
        teamlabel: t.teamlabel,
        groups: (t.groups ?? []).map((x) => ({ id: x.id, name: x.name, wbsc_tournament_round_id: x.wbsc_tournament_round_id }))
      }
      continue
    }
    if (typeof v !== 'object') out[k] = v
  }
  return out
}

async function wbscPage(url: string): Promise<{ props: Record<string, unknown> }> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  const html = await res.text()
  const m = /data-page="([^"]*)"/.exec(html)
  if (!m) throw new Error(`no data-page at ${url}`)
  await sleep(500)
  return JSON.parse(m[1]!.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
}

async function recordSources(): Promise<void> {
  await save('postseason-2026', 'v1/schedule?sportId=1&season=2026&gameType=F,D,L,W,C,P&hydrate=team,linescore')
  await save('postseason-lidom-2025', 'v1/schedule?sportId=17&leagueId=131&season=2025&gameType=F,D,L,W,C,P&hydrate=team,linescore')
  // World Baseball Classic: pools only exist in each game's description; 2006 had a second round of pools.
  await save('postseason-wbc-2026', 'v1/schedule?sportId=51&leagueId=160&season=2026&gameType=F,D,L,W,C,P&hydrate=team,linescore')
  await save('postseason-wbc-2006', 'v1/schedule?sportId=51&leagueId=160&season=2006&gameType=F,D,L,W,C,P&hydrate=team,linescore')
  await save('standings-aaa-2026', 'v1/standings?leagueId=117,112&season=2026&standingsTypes=regularSeason&hydrate=team,division')
  // Team page (Athletics 2026) and its season-by-season history.
  await save('team-133-2026', 'v1/teams/133?season=2026&hydrate=venue,division,league')
  await save('team-history-133', 'v1/teams/history?teamIds=133')
  await save('roster-133-2026', 'v1/teams/133/roster?season=2026&rosterType=fullSeason&hydrate=person')
  await save('team-yby-133-pitching', 'v1/teams/133/stats?stats=yearByYear&group=pitching&sportId=1')
  await save('team-yby-133-hitting', 'v1/teams/133/stats?stats=yearByYear&group=hitting&sportId=1')
  await save('team-schedule-133-2026', 'v1/schedule?teamId=133&sportId=1&season=2026&gameType=R,F,D,L,W,C,P&hydrate=team,decisions')
  await save('calendar-lidom-2026', 'v1/schedule?sportId=17&leagueId=131&season=2026&fields=dates,date,games,gameType')
  await save('standings-spring-2026', 'v1/standings?leagueId=114,115&season=2026&standingsTypes=springTraining&hydrate=team,division')
  const ws = (await get('v1/schedule?sportId=1&season=2026&gameType=W')) as { dates: { games: { gamePk: number }[] }[] }
  await save('content-ws-game1', `v1/game/${ws.dates[0]!.games[0]!.gamePk}/content`)

  // Czech Extraliga 2026 (WBSC platform): a few regular games and the whole play-off.
  const page = await wbscPage('https://stats.baseball.cz/cs/events/extraliga-2026/schedule-and-results')
  const games = (page.props.games as Record<string, unknown>[]).map(trimWbscGame)
  const groupName = (g: Record<string, unknown>) =>
    ((g.home_team as { groups?: { id: number; name: string }[] })?.groups ?? []).find((x) => x.id === g.wbsc_tournament_group_id)?.name ?? ''
  const playoff = games.filter((g) => /playoff/i.test(groupName(g)))
  const regular = games.filter((g) => !/playoff/i.test(groupName(g))).slice(0, 12)
  saveJson('wbsc', 'cze-2026-schedule', { tournament: page.props.tournament, games: [...regular, ...playoff] })
  const box = await wbscPage('https://stats.baseball.cz/cs/events/extraliga-2026/schedule-and-results/box-score/207078')
  const o = (box.props.viewData as { original: Record<string, unknown> }).original
  saveJson('wbsc', 'cze-box-207078', { gameData: trimWbscGame(o.gameData as Record<string, unknown>), boxScore: o.boxScore, gamePlays: o.gamePlays })

  // German DBL 2026: play-off matches and the South table.
  const bsm = async (path: string) => {
    const res = await fetch(`https://bsm.baseball-softball.de/${path}`, { headers: { 'User-Agent': UA } })
    await sleep(500)
    return res.json()
  }
  const strip = (m: Record<string, unknown>) => {
    const { umpire_assignments: _u, scorer_assignments: _s, umpire_selection: _us, scorer_selection: _ss, ...rest } = m
    return rest
  }
  const po = (await bsm('matches.json?compact=true&filters%5Bleagues%5D%5B%5D=6129&filters%5Bgamedays%5D%5B%5D=any')) as Record<string, unknown>[]
  saveJson('bsm', 'dbl-2026-playoffs', po.map(strip))
  saveJson('bsm', 'dbl-2026-table-south', await bsm('leagues/6128/table.json?compact=true'))
}

/** npb.jp pages, one per second (the site has no robots.txt; keep it gentle anyway). */
async function recordNpb(): Promise<void> {
  const dir = join(import.meta.dirname, '../tests/fixtures/npb')
  mkdirSync(dir, { recursive: true })
  const pages: [string, string][] = [
    ['cal-2026-04', 'bis/eng/2026/calendar/index_04.html'],
    ['cal-2026-07', 'bis/eng/2026/calendar/index_07.html'],
    ['cal-2026-09', 'bis/eng/2026/calendar/index_09.html'],
    ['cal-2026-10', 'bis/eng/2026/calendar/index_10.html'],
    ['cal-2010-06', 'bis/eng/2010/calendar/index_06.html'],
    ['cal-farm-2026-06', 'bis/eng/2026/calendar/index_farm_06.html'],
    ['cal-farm-2026-10', 'bis/eng/2026/calendar/index_farm_10.html'],
    ['box-s2026091501976', 'bis/eng/2026/games/s2026091501976.html'],
    ['box-s2026090201768', 'bis/eng/2026/games/s2026090201768.html'],
    ['box-s2026102702008', 'bis/eng/2026/games/s2026102702008.html'],
    ['box-fs2026100301987', 'bis/eng/2026/games/fs2026100301987.html'],
    ['std-2026-c', 'bis/eng/2026/stats/std_c.html'],
    ['std-2026-p', 'bis/eng/2026/stats/std_p.html'],
    ['std-2026-2e', 'bis/eng/2026/stats/std_2e.html'],
    ['std-2026-2w', 'bis/eng/2026/stats/std_2w.html'],
    ['std-2010-c', 'bis/eng/2010/stats/std_c.html'],
    ['jp-sched-2026-09', 'games/2026/schedule_09_detail.html'],
    ['jp-score-2026-0915-s-c-24', 'scores/2026/0915/s-c-24/'],
    ['std-2026-2c', 'bis/eng/2026/stats/std_2c.html'],
    ['roster-g', 'bis/eng/teams/rst_g.html'],
    ...['g', 't', 'db', 'c', 's', 'd', 'h', 'f', 'b', 'e', 'l', 'm'].map((c): [string, string] => [`team-${c}`, `bis/eng/teams/index_${c}.html`])
  ]
  for (const [name, path] of pages) {
    const res = await fetch(`https://npb.jp/${path}`, { headers: { 'User-Agent': UA } })
    console.log(res.status, path)
    if (res.ok) writeFileSync(join(dir, `${name}.html`), await res.text())
    await sleep(1000)
  }
}

/** Every news feed of electron/news/feeds.ts, as served now (tests/unit/news.test.ts). */
async function recordNews(): Promise<void> {
  const { FEEDS } = await import('../core/news/feeds.ts')
  const dir = join(import.meta.dirname, '../tests/fixtures/news')
  mkdirSync(dir, { recursive: true })
  // `news id1,id2` records only those feeds.
  const only = process.argv[3]?.split(',')
  for (const f of FEEDS.filter((x) => !only || only.includes(x.id))) {
    const res = await fetch(f.url, { headers: { 'User-Agent': UA } })
    console.log(res.status, f.id)
    if (res.ok) writeFileSync(join(dir, `${f.id}.xml`), await res.text())
    await sleep(500)
  }
}

/** Competition history fixtures, named the way tests/unit/history.test.ts looks them up. */
async function recordHistory(): Promise<void> {
  const FIELDS =
    'dates,games,gamePk,gameType,season,officialDate,gameDate,status,abstractGameState,codedGameState,detailedState,statusCode,teams,away,home,team,id,name,teamName,shortName,abbreviation,locationName,clubName,franchiseName,league,score,isWinner,seriesDescription,seriesGameNumber,gamesInSeries,description,ifNecessary,ifNecessaryDescription'
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => b - i)
  const chunks = (list: number[]) => Array.from({ length: Math.ceil(list.length / 40) }, (_, i) => list.slice(i * 40, i * 40 + 40))
  const mlbSeasons = range(1901, 2026).filter((y) => y !== 1904 && y !== 1994)
  for (const [sport, league, types, seasons] of [
    [1, '103,104', 'W', range(1901, 2026)],
    [17, '131', 'F,D,L,W,C,P', range(2006, 2026).filter((y) => y !== 2007)]
  ] as const) {
    for (const c of chunks([...seasons])) {
      const q = new URLSearchParams({ sportId: String(sport), leagueId: league, season: c.join(','), gameType: types, hydrate: 'team(league)', fields: FIELDS })
      saveJson('mlb', `history-${sport}-${league.replace(',', '_')}-${c[0]}`, await get(`v1/schedule?${q}`))
    }
  }
  void mlbSeasons
  for (const id of ['WSMVP', 'ALMVP', 'NLMVP', 'DWLMVP', 'DWLFMVP']) {
    saveJson('mlb', `award-${id}`, await get(`v1/awards/${id}/recipients?fields=awards,season,team,id,player,nameFirstLast`))
  }
  for (const y of [2006, 2012, 2013, 2018, 2020]) {
    saveJson('mlb', `divchamp-${y}`, await get(`v1/standings?leagueId=103,104&season=${y}&fields=records,division,id,teamRecords,team,id,divisionChamp`))
  }
}

/** Diamond Reference (phase 7): player pages, league stat tables, npb.jp and WBSC stats. */
async function recordPlayers(): Promise<void> {
  await save('person-691182', 'v1/people/691182?hydrate=currentTeam,awards,draft')
  await save('person-660271', 'v1/people/660271?hydrate=currentTeam,awards,draft')
  for (const [id, group] of [
    [691182, 'hitting'],
    [660271, 'hitting'],
    [660271, 'pitching']
  ] as const)
    await save(`yby-${id}-${group}`, `v1/people/${id}/stats?stats=yearByYear&group=${group}&leagueListId=mlb_milb_win&hydrate=team`)
  await save('gamelog-691182-2026-win', 'v1/people/691182/stats?stats=gameLog&group=hitting&season=2026&sportId=17')
  for (const group of ['hitting', 'pitching'])
    for (const pool of ['All', 'Qualified'])
      await save(`stats-lidom-2026-${group}-${pool.toLowerCase()}`, `v1/stats?stats=season&group=${group}&season=2026&sportId=17&leagueId=131&playerPool=${pool}&limit=3000&gameType=R`)
  await save('stats-wbc-2026-hitting-F', 'v1/stats?stats=season&group=hitting&season=2026&sportId=51&leagueId=160&playerPool=All&limit=3000&gameType=F')
  await save('stats-wbc-2026-hitting-D', 'v1/stats?stats=season&group=hitting&season=2026&sportId=51&leagueId=160&playerPool=All&limit=3000&gameType=D')
  await save('teams-minors-2026-aaa', 'v1/teams?sportId=11&season=2026')
  await save('standings-pcl-2026', 'v1/standings?leagueId=112&season=2026&standingsTypes=regularSeason&hydrate=team,division')

  // Photos: Wikidata (MLBAM id -> ESPN id, Commons file) and the Commons file's licence.
  const photoDir = join(import.meta.dirname, '../tests/fixtures/photos')
  mkdirSync(photoDir, { recursive: true })
  for (const id of ['660271', '691182']) {
    const q = `SELECT ?espn ?img WHERE { ?p wdt:P3541 "${id}" . OPTIONAL { ?p wdt:P3571 ?espn } OPTIONAL { ?p wdt:P18 ?img } } LIMIT 5`
    const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } })
    writeFileSync(join(photoDir, `wikidata-${id}.json`), JSON.stringify(await res.json(), null, 1))
    await sleep(1000)
  }
  const file = 'File:Shohei Ohtani on April 23, 2024 (2) 53677091634.jpg'
  const res = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=480&titles=${encodeURIComponent(file)}`, { headers: { 'User-Agent': UA } })
  writeFileSync(join(photoDir, 'commons-ohtani.json'), JSON.stringify(await res.json(), null, 1))
  await save('search-soto', 'v1/people/search?names=soto&sportIds=1,11,12,13,14,16,17&limit=25')

  const npbDir = join(import.meta.dirname, '../tests/fixtures/npb')
  for (const [name, path] of [
    ['stats-2026-index', 'bis/eng/2026/stats/'],
    ['stats-2026-idb1-g', 'bis/eng/2026/stats/idb1_g.html'],
    ['stats-2026-idp1-g', 'bis/eng/2026/stats/idp1_g.html'],
    ['stats-2014-idp1-db', 'bis/eng/2014/stats/idp1_db.html'],
    ['stats-2014-idb1-db', 'bis/eng/2014/stats/idb1_db.html']
  ]) {
    const res = await fetch(`https://npb.jp/${path}`, { headers: { 'User-Agent': UA } })
    console.log(res.status, path)
    if (res.ok) writeFileSync(join(npbDir, `${name}.html`), await res.text())
    await sleep(1000)
  }

  for (const section of ['batting', 'pitching']) {
    const url = `https://stats.baseball.cz/api/v1/stats/events/extraliga-2026/index?section=players&stats-section=${section}`
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
    console.log(res.status, url)
    const body = (await res.json()) as { data: Record<string, unknown>[] }
    saveJson('wbsc', `cze-2026-stats-${section}`, { data: body.data.map(({ link: _l, ...r }) => r) })
    await sleep(1000)
  }
}

/** Diamond Reference part 2 (phase 8): Chadwick register sample, xrefIds, league averages, club records, npb.jp player pages. */
async function recordReference(): Promise<void> {
  const keep = new Set(['01305137', '31935117', '51155155', '61965110'])
  const dir = join(import.meta.dirname, '../tests/fixtures/register')
  mkdirSync(dir, { recursive: true })
  let head = ''
  const rows: string[] = []
  let others = 0
  for (const c of '0123456789abcdef') {
    const res = await fetch(`https://raw.githubusercontent.com/chadwickbureau/register/master/data/people-${c}.csv`, { headers: { 'User-Agent': UA } })
    console.log(res.status, c)
    const lines = (await res.text()).split(/\r?\n/)
    head = lines[0]!
    const npbCol = head.split(',').indexOf('key_npb')
    for (const l of lines.slice(1)) {
      const npb = l.split(',')[npbCol]
      if (npb && keep.has(npb)) rows.push(l)
      else if (others < 4 && l.includes('Ruth') && !npb) (rows.push(l), others++)
    }
    await sleep(1000)
  }
  writeFileSync(join(dir, 'people-sample.csv'), [head, ...rows].join('\n') + '\n')

  await save('person-660271-xref', 'v1/people/660271?hydrate=currentTeam,awards,draft,xrefId')
  for (const y of [2024, 1932])
    for (const g of ['hitting', 'pitching']) await save(`teamstats-${g}-${y}`, `v1/teams/stats?stats=season&group=${g}&season=${y}&sportIds=1&hydrate=team(league)`)
  await save('stats-mlb-1932-pitching-all', 'v1/stats?stats=season&group=pitching&season=1932&sportId=1&playerPool=All&limit=3000&gameType=R')
  for (const [g, cats] of [
    ['hitting', 'homeRuns,hits,runsBattedIn,battingAverage,stolenBases'],
    ['pitching', 'wins,strikeouts,earnedRunAverage,saves']
  ])
    for (const st of ['career', 'statsSingleSeason'])
      await save(`leaders-133-${g}-${st}`, `v1/stats/leaders?leaderCategories=${cats}&statGroup=${g}&statType=${st}&teamId=133&sportId=1&limit=5`)
  // League records (MLB: the whole sport; LIDOM: sport 17 narrowed to league 131) and a Hall of Famer.
  await save('leaders-league-1-hitting-career', 'v1/stats/leaders?leaderCategories=homeRuns,hits,runsBattedIn,battingAverage,stolenBases&statGroup=hitting&statType=career&sportId=1&limit=5')
  await save('leaders-league-131-pitching-statsSingleSeason', 'v1/stats/leaders?leaderCategories=wins,strikeouts,earnedRunAverage,saves&statGroup=pitching&statType=statsSingleSeason&sportId=17&leagueId=131&limit=5')
  await save('person-121578-ruth', 'v1/people/121578?hydrate=currentTeam,awards,draft,xrefId')

  const npbDir = join(import.meta.dirname, '../tests/fixtures/npb')
  for (const [name, path] of [
    ['player-en-51155155', 'bis/eng/players/51155155.html'],
    ['player-en-01705130', 'bis/eng/players/01705130.html'],
    ['player-ja-01305137', 'bis/players/01305137.html'],
    ['player-ja-31935117', 'bis/players/31935117.html']
  ]) {
    const res = await fetch(`https://npb.jp/${path}`, { headers: { 'User-Agent': UA } })
    console.log(res.status, path)
    if (res.ok) writeFileSync(join(npbDir, `${name}.html`), await res.text())
    await sleep(1000)
  }
}

/** Season awards: MLB Stats (curated list, catalogue, a winter award filed under the wrong winter) and npb.jp. */
async function recordAwards(): Promise<void> {
  const fields = 'awards,season,date,team,id,name,teamName,abbreviation,player,nameFirstLast,primaryPosition'
  for (const id of ['ALMVP', 'NLMVP', 'ALGG', 'ALAS', 'VWLPOY', 'CSAS'])
    await save(`award-${id}-2025`, `v1/awards/${id}/recipients?season=2025&hydrate=team&fields=${fields}`)
  await save('award-catalogue', 'v1/awards?fields=awards,id,name,sport,league,id')
  const npbDir = join(import.meta.dirname, '../tests/fixtures/npb')
  for (const [name, path] of [
    ['award-2025-cl', 'award/2025/cl.html'],
    ['award-2025-glove', 'award/2025/glove.html'],
    ['award-2025-shosawa', 'award/2025/shosawa.html'],
    ['award-2008-pl', 'award/2008/pl.html']
  ]) {
    const res = await fetch(`https://npb.jp/${path}`, { headers: { 'User-Agent': UA } })
    console.log(res.status, path)
    if (res.ok) writeFileSync(join(npbDir, `${name}.html`), await res.text())
    await sleep(1000)
  }
}

/** KBO (eng.koreabaseball.com; the Korean site's robots.txt shuts out every crawler): month schedules (ASP.NET postbacks), day scoreboards, standings, team stats. */
async function recordKbo(): Promise<void> {
  const dir = join(import.meta.dirname, '../tests/fixtures/kbo')
  mkdirSync(dir, { recursive: true })
  const base = 'https://eng.koreabaseball.com'
  const P = 'ctl00$ctl00$ctl00$ctl00$cphContainer$cphContainer$cphContent$cphContent$'
  const hidden = (html: string) => {
    const out: Record<string, string> = {}
    for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
      const n = /name="([^"]*)"/.exec(m[0])?.[1]
      if (n) out[n] = (/value="([^"]*)"/.exec(m[0])?.[1] ?? '').replace(/&amp;/g, '&')
    }
    return out
  }
  const save = (name: string, html: string) => {
    writeFileSync(join(dir, `${name}.html`), html)
    console.log(`saved kbo/${name}`)
  }
  const get = async (path: string) => {
    const res = await fetch(base + path, { headers: { 'User-Agent': UA } })
    await sleep(600)
    return { html: await res.text(), cookie: (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ') }
  }
  const post = async (path: string, html: string, cookie: string, extra: Record<string, string>) => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ ...hidden(html), ...extra })
    })
    await sleep(600)
    return res.text()
  }
  // Month schedules: walk back from this month with the "previous" button.
  let { html, cookie } = await get('/Schedule/DailySchedule.aspx')
  const wanted: Record<string, string> = { '2026.11': 'schedule-2026-11', '2026.10': 'schedule-2026-10', '2026.06': 'schedule-2026-06', '2026.03': 'schedule-2026-03' }
  for (let i = 0; i < 10; i++) {
    html = await post('/Schedule/DailySchedule.aspx', html, cookie, { [`${P}btnBefore.x`]: '5', [`${P}btnBefore.y`]: '5' })
    const month = /lblGameMonth">([^<]*)/.exec(html)?.[1] ?? ''
    if (wanted[month]) save(wanted[month]!, html)
  }
  for (const d of ['2026-06-10', '2026-11-07']) save(`scoreboard-${d}`, (await get(`/Schedule/Scoreboard.aspx?searchDate=${d}`)).html)
  for (const y of [2026, 2015]) save(`standings-${y}`, (await get(`/Standings/TeamStandings.aspx?searchDate=${y}-12-14`)).html)
  for (const page of ['BattingByTeams', 'BattingByTeams02', 'PitchingByTeams', 'PitchingByTeams02']) {
    const first = await get(`/stats/${page}.aspx?codeTeam=HT`)
    save(`${page}-HT`, first.html)
    if (page === 'BattingByTeams') save(`${page}-HT-p2`, await post(`/stats/${page}.aspx?codeTeam=HT`, first.html, first.cookie, { [`${P}PAGE_NO`]: '2', [`${P}hdTeamCD`]: 'HT' }))
  }
}

await (mode === 'kbo'
  ? recordKbo()
  : mode === 'awards'
  ? recordAwards()
  : mode === 'reference'
  ? recordReference()
  : mode === 'live'
  ? recordLive()
  : mode === 'sources'
    ? recordSources()
    : mode === 'npb'
      ? recordNpb()
      : mode === 'history'
        ? recordHistory()
        : mode === 'news'
          ? recordNews()
          : mode === 'players'
            ? recordPlayers()
            : recordFixed())
