/**
 * News feeds, each one verified by a real request on 2026-12-11 with the app's
 * User-Agent. Feeds that refused it (403: FanGraphs, Baseball America, Japan Times
 * baseball, Meridiano, Líder, LMP...) or that do not exist (404) are left out: the
 * app never hides its identity to get past a block.
 */
import type { LeagueId } from '@shared/leagues'
import type { NewsLang } from '@shared/types'

export interface FeedDef {
  id: string
  name: string
  url: string
  lang: NewsLang
  /** Leagues every story of the feed is about (unless a keyword says otherwise). */
  leagues: LeagueId[]
  /** Club feeds. */
  teamIds?: string[]
  /** 0.5-1.5: how much a story from this source weighs in the ranking. */
  weight: number
  /**
   * General feeds (all sports, all news): keep a story only when its title, summary
   * or categories match one of these.
   */
  require?: RegExp
  /** Leave out stories that match (other sports, high school baseball...). */
  exclude?: RegExp
}

/** Baseball words in the feed's language, for general sports feeds. */
const ES_BASEBALL = /b[ée]isbol|pelota|jonr[óo]n|lanzador|grandes ligas|\bmlb\b|lidom|lvbp|lbprc|\blmp\b|serie del caribe|serie nacional|cl[áa]sico mundial/i
const KO_BASEBALL = /야구|KBO|홈런|투수|타자|메이저리그|MLB|WBC/
const EN_BASEBALL = /baseball|\bkbo\b|\bnpb\b|\bmlb\b|pitcher|home run|world baseball classic/i
/** The European club leagues in the app (Mister Baseball covers all of European baseball: national teams, youth, Europeans abroad). */
const EU_BASEBALL = /hoofdklasse|holland series|extraliga|baseball[- ]bundesliga|divisi[óo]n de honor|national baseball league|champions league|european champion cup/i

export const FEEDS: FeedDef[] = [
  // ---------------------------------------------------------------- MLB (EN)
  { id: 'mlbcom', name: 'MLB.com', url: 'https://www.mlb.com/feeds/news/rss.xml', lang: 'en', leagues: ['mlb'], weight: 1.3 },
  { id: 'espn', name: 'ESPN', url: 'https://www.espn.com/espn/rss/mlb/news', lang: 'en', leagues: ['mlb'], weight: 1.2 },
  { id: 'cbs', name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/mlb/', lang: 'en', leagues: ['mlb'], weight: 1.1 },
  // Mostly reposts of other outlets and club blogs: weighs less.
  { id: 'yahoo', name: 'Yahoo Sports', url: 'https://sports.yahoo.com/mlb/rss/', lang: 'en', leagues: ['mlb'], weight: 0.8 },
  { id: 'mlbtr', name: 'MLB Trade Rumors', url: 'https://www.mlbtraderumors.com/feed', lang: 'en', leagues: ['mlb'], weight: 1.1 },
  // Athletics (favourite club by default).
  { id: 'mlbcom-ath', name: 'MLB.com · Athletics', url: 'https://www.mlb.com/athletics/feeds/news/rss.xml', lang: 'en', leagues: ['mlb'], teamIds: ['ms-133'], weight: 1.2 },
  { id: 'mlbtr-ath', name: 'MLB Trade Rumors · Athletics', url: 'https://www.mlbtraderumors.com/oakland-athletics/feed', lang: 'en', leagues: ['mlb'], teamIds: ['ms-133'], weight: 1 },
  { id: 'athnation', name: 'Athletics Nation', url: 'https://www.athleticsnation.com/rss/index.xml', lang: 'en', leagues: ['mlb'], teamIds: ['ms-133'], weight: 0.9 },

  // ---------------------------------------------------------------- NPB (JA + EN)
  {
    id: 'nikkan',
    name: 'Nikkan Sports',
    url: 'https://www.nikkansports.com/baseball/professional/atom.xml',
    lang: 'ja',
    leagues: ['npb'],
    weight: 1.2
  },
  { id: 'fullcount', name: 'Full-Count', url: 'https://full-count.jp/feed/', lang: 'ja', leagues: ['npb'], weight: 1, exclude: /高校|大学野球|社会人/ },
  { id: 'bbking', name: 'Baseball King', url: 'https://baseballking.jp/feed', lang: 'ja', leagues: ['npb'], weight: 0.9, exclude: /高校|大学野球|社会人/ },
  {
    id: 'japantimes',
    name: 'The Japan Times',
    url: 'https://www.japantimes.co.jp/feed/',
    lang: 'en',
    leagues: ['npb'],
    weight: 1,
    require: /baseball|\bnpb\b|giants|tigers|swallows|baystars|carp|dragons|hawks|fighters|buffaloes|eagles|lions|marines|samurai japan/i
  },

  // ---------------------------------------------------------------- KBO (KO + EN)
  { id: 'yonhap', name: 'Yonhap', url: 'https://www.yna.co.kr/rss/sports.xml', lang: 'ko', leagues: ['kbo'], weight: 1.1, require: KO_BASEBALL },
  { id: 'yonhap-en', name: 'Yonhap (English)', url: 'https://en.yna.co.kr/RSS/sports.xml', lang: 'en', leagues: ['kbo'], weight: 1.1, require: EN_BASEBALL },
  { id: 'kherald', name: 'The Korea Herald', url: 'https://www.koreaherald.com/rss/kh_Sports', lang: 'en', leagues: ['kbo'], weight: 1, require: EN_BASEBALL },

  // ---------------------------------------------------------------- Caribbean (ES)
  { id: 'diariolibre', name: 'Diario Libre', url: 'https://www.diariolibre.com/rss/deportes.xml', lang: 'es', leagues: ['lidom'], weight: 1.1, require: ES_BASEBALL },
  { id: 'lvbp', name: 'LVBP', url: 'https://www.lvbp.com/feed/', lang: 'es', leagues: ['lvbp'], weight: 1.2 },
  { id: 'elnuevodia', name: 'El Nuevo Día', url: 'https://www.elnuevodia.com/arc/outboundfeeds/rss/?outputType=xml', lang: 'es', leagues: ['lbprc'], weight: 1, require: ES_BASEBALL },
  { id: 'primerahora', name: 'Primera Hora', url: 'https://www.primerahora.com/arc/outboundfeeds/rss/?outputType=xml', lang: 'es', leagues: ['lbprc'], weight: 0.9, require: ES_BASEBALL },
  { id: 'espndeportes', name: 'ESPN Deportes', url: 'https://espndeportes.espn.com/espn/rss/news', lang: 'es', leagues: [], weight: 1, require: ES_BASEBALL },

  // ---------------------------------------------------------------- Colombia (ES), verified 2026-12-14
  // General sports feeds: the club names decide whether a story is the Colombian league's.
  { id: 'eluniversal-co', name: 'El Universal (Cartagena)', url: 'https://www.eluniversal.com.co/arc/outboundfeeds/rss/category/deportes/?outputType=xml', lang: 'es', leagues: [], weight: 1, require: ES_BASEBALL },
  { id: 'eltiempo', name: 'El Tiempo', url: 'https://www.eltiempo.com/rss/deportes.xml', lang: 'es', leagues: [], weight: 0.9, require: ES_BASEBALL },

  // ---------------------------------------------------------------- Europe (EN), verified 2026-12-14
  { id: 'bbf', name: 'British Baseball Federation', url: 'https://www.britishbaseball.org.uk/feed', lang: 'en', leagues: ['gbr'], weight: 1, exclude: /softball/i },
  { id: 'misterbaseball', name: 'Mister Baseball', url: 'https://www.mister-baseball.com/feed/', lang: 'en', leagues: [], weight: 0.9, require: EU_BASEBALL }
]

/**
 * Keywords that add a league to a story (and, for feeds with no fixed league, decide
 * which league it is). Checked on the source-language text.
 */
export const LEAGUE_KEYWORDS: { league: LeagueId; re: RegExp }[] = [
  { league: 'wbc', re: /world baseball classic|cl[áa]sico mundial|\bWBC\b|侍ジャパン|WBC 대표팀/i },
  { league: 'col', re: /b[ée]isbol (profesional )?colombiano|liga (profesional )?de b[ée]isbol (profesional )?colombian|caimanes de barranquilla|tigres de cartagena|toros de sincelejo|vaqueros de monter[íi]a|leones de monter[íi]a/i },
  { league: 'gbr', re: /british baseball|national baseball league \(?(uk|gb)|london mets|essex arrows|herts falcons|bristol badgers|southampton mustangs/i },
  { league: 'kbo', re: /\bkbo\b|korean series|kiwoom heroes|doosan bears|lg twins|samsung lions|kia tigers|ssg landers|lotte giants|hanwha eagles|nc dinos|kt wiz/i },
  { league: 'ned', re: /hoofdklasse|holland series|neptunus|l&d amsterdam|amsterdam pirates|hcaw|quick amersfoort/i },
  { league: 'cze', re: /extraliga|czech (?:baseball|league|champion)|draci brno|eagles praha|arrows ostrava|hroši brno/i },
  { league: 'dbl', re: /baseball[- ]bundesliga|german (?:baseball|champion)|heidenheim heidek|mainz athletics|regensburg legion|bonn capitals|solingen alligators/i },
  { league: 'esp', re: /divisi[óo]n de honor|spanish baseball league|liga nacional de b[ée]isbol|tenerife marlins|sant boi|astros valencia|cbs sant boi/i },
  { league: 'lidom', re: /\blidom\b|licey|escogido|[áa]guilas cibae|estrellas orientales|toros del este|gigantes del cibao/i },
  { league: 'lvbp', re: /\blvbp\b|leones del caracas|navegantes del magallanes|tigres de aragua|cardenales de lara|[áa]guilas del zulia|tiburones de la guaira|caribes de anzo[áa]tegui|bravos de margarita/i },
  { league: 'lbprc', re: /\blbprc\b|liga de b[ée]isbol profesional roberto clemente|cangrejeros|criollos de caguas|indios de mayag|leones de ponce|gigantes de carolina|atenienses/i },
  {
    league: 'lmp',
    re: /\blmp\b|liga mexicana del pac[íi]fico|naranjeros|tomateros|charros de jalisco|venados de mazatl|yaquis de obreg|algodoneros|ca[ñn]eros de los mochis|sultanes de monterrey|mayos de navojoa|[áa]guilas de mexicali/i
  },
  {
    league: 'cuba',
    re: /serie nacional de b[ée]isbol|b[ée]isbol cubano|pelota cubana|cuban (?:national series|baseball)|leones de industriales|industriales de la habana|vegueros de pinar|avispas de santiago|le[ñn]adores de las tunas|alazanes de granma|cocodrilos de matanzas|naranjas de villa clara/i
  },
  { league: 'abl', re: /australian baseball league|\bABL\b/ },
  { league: 'mlb', re: /\bMLB\b|メジャー|大リーグ|メジャーリーグ|메이저리그|grandes ligas/ }
]
