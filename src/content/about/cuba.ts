import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Cuba’s national championship: one club for each province and a baseball culture older than most leagues.',
  facts: [
    { label: 'Country', value: 'Cuba' },
    { label: 'First season', value: '1961–62' },
    { label: 'Clubs', value: 'One per province, plus Isla de la Juventud' },
    { label: 'Season', value: 'Usually autumn to spring' },
    { label: 'Biggest rivalry', value: 'Industriales vs Santiago de Cuba' }
  ],
  history: [
    'Baseball has been played in Cuba since the 1860s, and the professional Cuban League ran from 1878 until 1961. After the revolution professional sport was abolished and the Serie Nacional took its place, first played in 1962.',
    'The national series supplied the teams that dominated international amateur baseball for decades, with Olympic gold in 1992, 1996 and 2004.',
    'Many players have since left the island to play in the major leagues. Others now play abroad with permission, and the league’s format and calendar change often.'
  ],
  format: [
    'All the provincial clubs play a first stage together. The best of them go on to a second stage or straight to the playoffs, depending on the season’s format.'
  ],
  postseason: ['Quarterfinals, semifinals and a final, played as series.', 'The champion has represented Cuba at the Caribbean Series in recent years.'],
  rules: [
    { title: 'A provincial league', text: 'Players usually play for the club of their home province, so clubs are built from local talent rather than trades or signings.' },
    { title: 'Reinforcements', text: 'In the later stages clubs can add players from the eliminated teams.' }
  ],
  venues: [
    { name: 'Estadio Latinoamericano', city: 'Havana', home: 'Industriales', opened: 1946, note: 'The country’s biggest ballpark, known as “the Colossus of El Cerro”.' },
    { name: 'Estadio Guillermón Moncada', city: 'Santiago de Cuba', home: 'Santiago de Cuba' },
    { name: 'Estadio Victoria de Girón', city: 'Matanzas', home: 'Matanzas' },
    { name: 'Estadio Capitán San Luis', city: 'Pinar del Río', home: 'Pinar del Río' }
  ],
  legends: [
    { name: 'Martín Dihigo', note: 'Star of the prewar era at every position, in Cuba, Mexico and the Negro Leagues.' },
    { name: 'Omar Linares', note: 'Third baseman considered the best Cuban player of the national series era.' },
    { name: 'Orestes Kindelán', note: 'The national series’ career home run leader.' },
    { name: 'Antonio Muñoz', note: 'Left-handed slugger of the 1970s and 1980s.' },
    { name: 'Víctor Mesa', note: '“The Explosive One”, outfielder and later national team manager.' },
    { name: 'Pedro Luis Lazo', note: 'Ace of Pinar del Río and of the national team.' }
  ],
  links: [{ label: 'Béisbol en Cuba', url: 'https://www.beisbolencuba.com' }]
}

export default about
