import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Britain’s National Baseball League, top level of a sport with deeper roots in the country than most people think.',
  facts: [
    { label: 'Country', value: 'Great Britain' },
    { label: 'Season', value: 'April to September' },
    { label: 'Governing body', value: 'British Baseball Federation' }
  ],
  history: [
    'Baseball-like games were played in England long before the modern sport, and professional baseball had a brief boom in the 1930s. In 1938 England beat the United States in a five-game series, remembered as the first Baseball World Cup.',
    'Today the National Baseball League is the top level of the amateur game run by the British Baseball Federation, with clubs in and around London and across the country.',
    'Great Britain reached the World Baseball Classic for the first time in 2023, with a roster mixing British-born players and players with British heritage from abroad.'
  ],
  format: ['The NBL clubs play a regular season of weekend doubleheaders from spring to late summer.'],
  postseason: ['The best clubs meet in the playoffs, which decide the national champion.'],
  rules: [{ title: 'Doubleheaders', text: 'Clubs usually play two games on the same day, often with shorter games, to fit the season around players’ jobs and travel.' }],
  venues: [],
  legends: [],
  links: [{ label: 'British Baseball Federation', url: 'https://www.britishbaseball.org.uk' }]
}

export default about
