import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Puerto Rico’s winter league, named since 2012 after the island’s greatest player.',
  facts: [
    { label: 'Country', value: 'Puerto Rico' },
    { label: 'Founded', value: '1938' },
    { label: 'Named after', value: 'Roberto Clemente (since 2012)' },
    { label: 'Season', value: 'November to January' },
    { label: 'Next stop', value: 'The champion plays the Caribbean Series' }
  ],
  history: [
    'Professional winter baseball in Puerto Rico began in 1938. In its early decades the league was a meeting point for the best players of the Negro Leagues and the Caribbean: Josh Gibson and Satchel Paige both played on the island.',
    'The most famous team in its history is the Santurce Cangrejeros of 1954–55, with Willie Mays and a young Roberto Clemente in the same outfield. They went on to win the Caribbean Series.',
    'After financial trouble cost it a season in 2007–08, the league came back and in 2012 took the name of Roberto Clemente, who died in 1972 flying aid to earthquake victims in Nicaragua.'
  ],
  format: ['A short regular season runs from November to late December among a handful of clubs.', 'The best clubs advance to semifinals around the new year.'],
  postseason: ['Semifinals and the final are played as series in January.', 'The champion represents Puerto Rico at the Caribbean Series.'],
  rules: [
    { title: 'Imported players', text: 'Clubs add a limited number of foreign players, many lent by MLB organisations, to their Puerto Rican rosters.' },
    { title: 'The 21', text: 'Clemente wore 21. In Puerto Rico the number is treated with special respect.' }
  ],
  venues: [
    { name: 'Estadio Hiram Bithorn', city: 'San Juan', opened: 1962, note: 'Named after the first Puerto Rican in the majors; it hosted Expos games in 2003–04 and World Baseball Classic pools.' },
    { name: 'Estadio Roberto Clemente Walker', city: 'Carolina', home: 'Gigantes de Carolina', note: 'In Clemente’s home town.' },
    { name: 'Estadio Yldefonso Solá Morales', city: 'Caguas', home: 'Criollos de Caguas' },
    { name: 'Estadio Isidoro García', city: 'Mayagüez', home: 'Indios de Mayagüez' },
    { name: 'Estadio Francisco Montaner', city: 'Ponce', home: 'Leones de Ponce' }
  ],
  legendsTitle: 'Puerto Rican greats',
  legends: [
    { name: 'Roberto Clemente', note: '3,000 hits, 12 Gold Gloves and the 1971 World Series MVP.' },
    { name: 'Orlando Cepeda', note: '“The Baby Bull”, Hall of Fame first baseman.' },
    { name: 'Roberto Alomar', note: 'Hall of Fame second baseman with 10 Gold Gloves.' },
    { name: 'Iván Rodríguez', note: '“Pudge”, 13 Gold Gloves behind the plate.' },
    { name: 'Edgar Martínez', note: 'The model designated hitter; the award for the best DH bears his name.' },
    { name: 'Yadier Molina', note: 'Catcher of two World Series champions in St. Louis.' }
  ],
  links: []
}

export default about
