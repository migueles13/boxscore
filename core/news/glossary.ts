/**
 * Baseball glossary for translation. Club names must come out as the clubs are known
 * (an offline model turns "Leones del Escogido" into "The Lioness of the Chosen"), so
 * they are swapped for placeholder tokens before translating and put back after.
 * Japanese/Korean club names are replaced by their English names (DeepL keeps them).
 */

/** Spanish-language club names that must never be translated (more come from the team lists). */
export const ES_CLUBS = [
  'Leones del Escogido', 'Tigres del Licey', 'Águilas Cibaeñas', 'Estrellas Orientales', 'Toros del Este', 'Gigantes del Cibao',
  'Leones del Caracas', 'Navegantes del Magallanes', 'Tigres de Aragua', 'Cardenales de Lara', 'Águilas del Zulia', 'Tiburones de La Guaira',
  'Caribes de Anzoátegui', 'Bravos de Margarita', 'Cangrejeros de Santurce', 'Criollos de Caguas', 'Indios de Mayagüez', 'Leones de Ponce',
  'Gigantes de Carolina', 'Atenienses de Manatí', 'Naranjeros de Hermosillo', 'Tomateros de Culiacán', 'Charros de Jalisco', 'Venados de Mazatlán',
  'Yaquis de Obregón', 'Algodoneros de Guasave', 'Cañeros de Los Mochis', 'Sultanes de Monterrey', 'Mayos de Navojoa', 'Águilas de Mexicali',
  'Águilas', 'Leones', 'Tigres', 'Toros', 'Gigantes', 'Estrellas', 'Navegantes', 'Cardenales', 'Tiburones', 'Caribes', 'Bravos', 'Cangrejeros',
  'Criollos', 'Indios', 'Naranjeros', 'Tomateros', 'Charros', 'Venados', 'Yaquis', 'Algodoneros', 'Cañeros', 'Sultanes', 'Mayos'
]

/**
 * Spanish baseball terms, turned into tokens and put back in English (writing the
 * English word into the Spanish text confuses the model: "home runs" -> "home nyp").
 */
const ES_TERMS: [RegExp, string][] = [
  [/\bparo patronal\b/gi, 'lockout'],
  [/\bjonrones\b|\bcuadrangulares\b/gi, 'home runs'],
  [/\bjonr[óo]n\b|\bcuadrangular\b|\bvuelacercas\b/gi, 'home run'],
  [/\bponches\b/gi, 'strikeouts'],
  [/\bponche\b/gi, 'strikeout'],
  [/\bcarreras impulsadas\b|\bremolcadas\b|\bimpulsadas\b/gi, 'RBIs'],
  [/\bdebut\b/gi, 'debut'],
  [/\bpuntero\b|\bpuntera\b/gi, 'leader'],
  [/\bGrandes Ligas\b/g, 'the major leagues'],
  [/\bSerie del Caribe\b/g, 'Caribbean Series'],
  [/\bCl[áa]sico Mundial\b/g, 'World Baseball Classic'],
  // Countries and leagues read better in English than kept as names.
  [/\bCorea del Sur\b/g, 'South Korea'],
  [/\bEstados Unidos\b/g, 'the United States'],
  [/\bRep[úu]blica Dominicana\b/g, 'the Dominican Republic'],
  [/\bJap[óo]n\b/g, 'Japan'],
  [/\bLiga Surcoreana de B[ée]isbol\b/g, 'Korea Baseball Organization']
]

/** Japanese/Korean: club names and terms written in English before DeepL. */
const PRE: Record<'ja' | 'ko', [RegExp, string][]> = {
  ja: [
    [/日本ハム/g, 'Nippon-Ham Fighters'], [/ソフトバンク/g, 'SoftBank Hawks'], [/オリックス/g, 'ORIX Buffaloes'], [/ヤクルト/g, 'Yakult Swallows'],
    [/DeNA/g, 'DeNA BayStars'], [/ロッテ/g, 'Lotte Marines'], [/楽天/g, 'Rakuten Eagles'], [/西武/g, 'Seibu Lions'], [/巨人/g, 'Giants'],
    [/阪神/g, 'Hanshin Tigers'], [/広島/g, 'Hiroshima Carp'], [/中日/g, 'Chunichi Dragons'], [/本塁打/g, 'home run'], [/防御率/g, 'ERA'], [/打点/g, 'RBI'],
    [/契約更改/g, 'contract renewal'], [/戦力外/g, 'released']
  ],
  ko: [
    [/기아|KIA/g, 'KIA Tigers'], [/삼성/g, 'Samsung Lions'], [/두산/g, 'Doosan Bears'], [/키움/g, 'Kiwoom Heroes'], [/한화/g, 'Hanwha Eagles'],
    [/롯데/g, 'Lotte Giants'], [/완봉/g, 'shutout'], [/홈런/g, 'home run']
  ]
}

const LETTER = "\\p{L}"
/** Two or more capitalised words in a row: a person or a place ("Moisés Ballesteros", "Puerto La Cruz"). */
const WORD = "\\p{Lu}\\p{Ll}+(?:['’-]\\p{L}+)*"
const PROPER = new RegExp(`(?<![\\p{L}\\p{N}])${WORD}(?:\\s+(?:(?:de|del|la|De|La)\\s+)?${WORD})+(?![\\p{L}\\p{N}])`, 'gu')
const ARTICLE = /^(El|La|Los|Las|Un|Una|Unos|Unas|Del|Al|En|Con|Por|Para|Tras|Ante|Sin|Desde|Según|Según)\s+/

export interface Protected {
  text: string
  restore: (translated: string) => string
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Prepares a text: glossary terms swapped, protected names turned into tokens. */
export function protect(lang: 'es' | 'ja' | 'ko', text: string, names: string[] = []): Protected {
  let s = text
  const tokens: string[] = []
  // Short capitalised nonsense words survive the model untouched ("The ZX1Q beat the ZX2Qs").
  const token = (value: string) => {
    tokens.push(value)
    return `ZX${tokens.length}Q`
  }
  if (lang !== 'es') {
    for (const [re, to] of PRE[lang]) s = s.replace(re, to)
  } else {
    for (const [re, to] of ES_TERMS) s = s.replace(re, () => token(to))
    const list = [...new Set([...names, ...ES_CLUBS])].filter((n) => n.length > 3).sort((a, b) => b.length - a.length)
    for (const name of list) {
      const re = new RegExp(`(?<![${LETTER}])${escapeRe(name)}(?![${LETTER}])`, 'gu')
      s = s.replace(re, () => token(name))
    }
    s = s.replace(PROPER, (m) => {
      const article = ARTICLE.exec(m)
      const rest = article ? m.slice(article[0].length) : m
      // One word left after the article is an ordinary capitalised word.
      if (!/\s/.test(rest)) return m
      return (article ? article[0] : '') + token(rest)
    })
  }
  return {
    text: s,
    restore: (out) => out.replace(/ZX(\d+)Q(s)?/g, (_m, n: string) => tokens[Number(n) - 1] ?? '')
  }
}
