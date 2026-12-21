/**
 * "About the league" (plan 4.6): editorial pages written for Boxscore, in English.
 * One file per league in this folder, loaded only when the page is opened.
 */
export interface AboutFact {
  label: string
  value: string
}

export interface AboutRule {
  title: string
  text: string
}

export interface AboutVenue {
  name: string
  city: string
  /** Club(s) that play there. */
  home?: string
  opened?: number
  note?: string
}

export interface AboutLegend {
  name: string
  note: string
}

export interface LeagueAbout {
  /** One line under the title. */
  tagline: string
  facts: AboutFact[]
  /** Paragraphs. */
  history: string[]
  /** How the regular season works. */
  format: string[]
  /** How the champion is decided. */
  postseason: string[]
  rules: AboutRule[]
  venues: AboutVenue[]
  legends: AboutLegend[]
  /** Heading of the legends list when it is not just "Legends" (e.g. "Dominican greats"). */
  legendsTitle?: string
  links: { label: string; url: string }[]
}
