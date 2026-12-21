import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Venezuela’s winter league, where Caracas against Magallanes still stops the country.',
  facts: [
    { label: 'Country', value: 'Venezuela' },
    { label: 'Founded', value: '1945' },
    { label: 'Clubs', value: '8' },
    { label: 'Season', value: 'October to January' },
    { label: 'Next stop', value: 'The champion plays the Caribbean Series' }
  ],
  history: [
    'The Liga Venezolana de Béisbol Profesional was founded in 1945 with four clubs, two of which, Leones del Caracas and Navegantes del Magallanes, are still at the heart of the league. Their rivalry is the biggest in Venezuelan sport.',
    'The league grew with the country’s talent. Venezuela has become one of the leading sources of players for the major leagues, and the winter season is where fans see them at home, together with prospects sent by MLB organisations.',
    'Today eight clubs play, from Caracas and La Guaira to Maracaibo, Barquisimeto, Valencia, Maracay, Puerto La Cruz and Margarita Island.'
  ],
  format: ['The eight clubs play a regular season from October to late December.', 'The best clubs move on to the postseason around the new year.'],
  postseason: [
    'The postseason ends with a best-of-seven final in late January.',
    'The champion represents Venezuela at the Caribbean Series.'
  ],
  rules: [
    { title: 'Imported players', text: 'Each club can use a limited number of foreign players alongside its Venezuelan roster.' },
    { title: 'Big leaguers by agreement', text: 'MLB organisations decide how much their players can play in the winter, so rosters change as the season goes on.' }
  ],
  venues: [
    { name: 'Estadio Monumental Simón Bolívar', city: 'La Guaira', home: 'Leones del Caracas and Tiburones de La Guaira', opened: 2023, note: 'The largest ballpark in Venezuela.' },
    { name: 'Estadio Universitario', city: 'Caracas', note: 'For decades the home of the capital clubs and of Caracas–Magallanes.' },
    { name: 'Estadio José Bernardo Pérez', city: 'Valencia', home: 'Navegantes del Magallanes' },
    { name: 'Estadio Luis Aparicio', city: 'Maracaibo', home: 'Águilas del Zulia' },
    { name: 'Estadio Antonio Herrera Gutiérrez', city: 'Barquisimeto', home: 'Cardenales de Lara' }
  ],
  legendsTitle: 'Venezuelan greats',
  legends: [
    { name: 'Luis Aparicio', note: 'Hall of Fame shortstop, the first Venezuelan elected, in 1984.' },
    { name: 'Chico Carrasquel', note: 'The first Venezuelan All-Star in the majors, in 1951.' },
    { name: 'Dave Concepción', note: 'Shortstop of Cincinnati’s Big Red Machine.' },
    { name: 'Andrés Galarraga', note: '“The Big Cat”, a National League batting champion.' },
    { name: 'Omar Vizquel', note: '11 Gold Gloves at shortstop.' },
    { name: 'Johan Santana', note: 'Two Cy Young Awards with Minnesota.' },
    { name: 'Miguel Cabrera', note: 'Triple Crown in 2012, more than 500 home runs and 3,000 hits.' }
  ],
  links: [{ label: 'LVBP', url: 'https://www.lvbp.com' }]
}

export default about
