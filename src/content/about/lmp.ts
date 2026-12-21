import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Mexico’s winter league along the Pacific coast: ten clubs, full stadiums and a long road to the title.',
  facts: [
    { label: 'Country', value: 'Mexico' },
    { label: 'Founded', value: '1945, as the Pacific Coast League' },
    { label: 'Clubs', value: '10' },
    { label: 'Season', value: 'October to January' },
    { label: 'Next stop', value: 'The champion plays the Caribbean Series' }
  ],
  history: [
    'The league began in 1945 as the Liga de la Costa del Pacífico, with clubs in Sonora and Sinaloa, and later took its current name, Liga Mexicana del Pacífico, as it grew beyond those two states.',
    'It is a different competition from the Liga Mexicana de Béisbol, which plays in the summer. In the winter the Pacific league gathers Mexican players from the majors, the minors and the summer league.',
    'Hermosillo’s Naranjeros, Culiacán’s Tomateros and Mazatlán’s Venados are its most successful clubs. Expansion has taken it beyond the coast, to Guadalajara and Monterrey.'
  ],
  format: [
    'The regular season is split into two halves. Clubs earn points according to where they finish in each half, and the points decide who reaches the playoffs.'
  ],
  postseason: [
    'Eight of the ten clubs reach the playoffs: quarterfinals, semifinals and the final, all best of seven.',
    'The champion represents Mexico at the Caribbean Series.'
  ],
  rules: [{ title: 'Points, not just wins', text: 'Finishing high in each half matters as much as the overall record: a strong second half can make up for a poor start.' }],
  venues: [
    { name: 'Estadio Fernando Valenzuela', city: 'Hermosillo', home: 'Naranjeros', opened: 2013 },
    { name: 'Estadio Tomateros', city: 'Culiacán', home: 'Tomateros' },
    { name: 'Estadio Teodoro Mariscal', city: 'Mazatlán', home: 'Venados' },
    { name: 'Estadio de Béisbol Monterrey', city: 'Monterrey', home: 'Sultanes', note: 'The biggest ballpark in Mexico.' }
  ],
  legendsTitle: 'Mexican greats',
  legends: [
    { name: 'Héctor Espino', note: 'The great slugger of Mexican baseball, a legend in Hermosillo.' },
    { name: 'Fernando Valenzuela', note: '“Fernandomania”: Rookie of the Year and Cy Young Award in 1981.' },
    { name: 'Vinny Castilla', note: 'Third baseman with more than 300 home runs in the majors.' },
    { name: 'Adrián González', note: 'Five-time All-Star first baseman.' }
  ],
  links: [{ label: 'LMP', url: 'https://www.lmp.mx' }]
}

export default about
