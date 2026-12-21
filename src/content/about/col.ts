import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Colombia’s winter league on the Caribbean coast, where baseball is bigger than football in some cities.',
  facts: [
    { label: 'Country', value: 'Colombia' },
    { label: 'Season', value: 'November to January' },
    { label: 'Region', value: 'The Caribbean coast: Barranquilla, Cartagena, Montería, Sincelejo' },
    { label: 'Next stop', value: 'The champion plays the Caribbean Series' }
  ],
  history: [
    'Baseball reached Colombia through its Caribbean ports, and the coast has been its heartland ever since. Cartagena hosted the Amateur World Series in the 1940s.',
    'The professional league plays in the northern winter. Since 2019 its champion has taken part in the Caribbean Series, and in 2022 Caimanes de Barranquilla won it, the first Colombian club to do so.',
    'The national team reached the World Baseball Classic for the first time in 2017.'
  ],
  format: ['A short regular season among the coastal clubs runs from November to the end of December.'],
  postseason: ['The best clubs play the postseason series in January, ending in the final.'],
  rules: [{ title: 'Imported players', text: 'Clubs add foreign players, many from Venezuela, the Dominican Republic and the United States, to their Colombian rosters.' }],
  venues: [{ name: 'Estadio Édgar Rentería', city: 'Barranquilla', home: 'Caimanes de Barranquilla', opened: 2018, note: 'Built for the Central American and Caribbean Games.' }],
  legendsTitle: 'Colombian greats',
  legends: [
    { name: 'Édgar Rentería', note: 'From Barranquilla; won the 1997 World Series with a walk-off hit, and was 2010 World Series MVP.' },
    { name: 'Orlando Cabrera', note: 'Shortstop and World Series champion with Boston in 2004.' },
    { name: 'José Quintana', note: 'Starting pitcher with more than a decade in the majors.' }
  ],
  links: []
}

export default about
