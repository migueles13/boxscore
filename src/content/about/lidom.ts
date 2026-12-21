import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'The Dominican winter league: six clubs, old rivalries and big-league players at home for the winter.',
  facts: [
    { label: 'Country', value: 'Dominican Republic' },
    { label: 'Pro league since', value: '1951 · winter season since 1955' },
    { label: 'Clubs', value: '6' },
    { label: 'Season', value: 'October to January' },
    { label: 'Next stop', value: 'The champion plays the Caribbean Series' }
  ],
  history: [
    'Baseball arrived in the Dominican Republic from Cuba at the end of the 19th century, and the oldest clubs are older than the league: Tigres del Licey were founded in 1907. Professional baseball came back in 1951, first as a summer league; in 1955 it moved to the winter, so that players from the major leagues could take part.',
    'The league grew with the country’s place in the game. Today the Dominican Republic sends more players to the major leagues than any country outside the United States, and many of them play at home in the winter, alongside prospects sent by MLB organisations.',
    'The rivalry between Licey and Escogido, who share a stadium in Santo Domingo, is the oldest in the league. Licey and Águilas Cibaeñas, from Santiago, have won the most titles.'
  ],
  format: [
    'The six clubs play a regular season of around fifty games between October and December.',
    'The four best clubs go on to a round robin, every team against the others, around the turn of the year.'
  ],
  postseason: [
    'The two best clubs of the round robin meet in the final, best of seven in recent seasons, in late January.',
    'The champion represents the Dominican Republic at the Caribbean Series, where Dominican clubs have the most titles.'
  ],
  rules: [
    { title: 'Imported players', text: 'Rosters are mostly Dominican, with a limited number of foreign players, many of them prospects lent by MLB organisations.' },
    { title: 'Big leaguers by agreement', text: 'MLB clubs decide whether, and how much, their players can play in the winter, so rosters change over the season.' }
  ],
  venues: [
    { name: 'Estadio Quisqueya Juan Marichal', city: 'Santo Domingo', home: 'Licey and Escogido', note: 'Shared by the two capital clubs since the 1950s.' },
    { name: 'Estadio Cibao', city: 'Santiago', home: 'Águilas Cibaeñas' },
    { name: 'Estadio Tetelo Vargas', city: 'San Pedro de Macorís', home: 'Estrellas Orientales', note: 'In the town known for its shortstops.' },
    { name: 'Estadio Francisco A. Micheli', city: 'La Romana', home: 'Toros del Este' },
    { name: 'Estadio Julián Javier', city: 'San Francisco de Macorís', home: 'Gigantes del Cibao' }
  ],
  legendsTitle: 'Dominican greats',
  legends: [
    { name: 'Juan Marichal', note: 'The high-kicking Hall of Fame pitcher; the capital’s stadium carries his name.' },
    { name: 'Felipe Alou', note: 'One of three brothers in the majors, later a long-time manager.' },
    { name: 'Tetelo Vargas', note: 'Negro Leagues and Caribbean star of the 1930s and 1940s.' },
    { name: 'Pedro Martínez', note: 'Three Cy Young Awards and a Hall of Fame plaque.' },
    { name: 'Vladimir Guerrero', note: 'Hall of Famer who could hit any pitch, even off the ground.' },
    { name: 'David Ortiz', note: 'Three World Series titles with the Red Sox; Hall of Fame 2022.' },
    { name: 'Adrián Beltré', note: '3,166 hits and five Gold Gloves at third base.' }
  ],
  links: []
}

export default about
