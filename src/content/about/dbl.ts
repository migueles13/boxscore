import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'The German Baseball Bundesliga: two divisions, a strong academy system and a league that sends players to the majors.',
  facts: [
    { label: 'Country', value: 'Germany' },
    { label: 'Bundesliga since', value: '1984' },
    { label: 'Divisions', value: 'North and South' },
    { label: 'Season', value: 'April to September' },
    { label: 'Governing body', value: 'Deutscher Baseball und Softball Verband' }
  ],
  history: [
    'Baseball came to Germany with American soldiers after the Second World War, and the Bundesliga began in 1984.',
    'Clubs such as the Mannheim Tornados, the Regensburg Legionäre, the Heidenheim Heideköpfe, the Bonn Capitals and the Solingen Alligators have shared the titles. Regensburg is also home to a national baseball academy.',
    'Several German-developed players have reached the major leagues, the best known of them Max Kepler, from Berlin.'
  ],
  format: ['The Bundesliga is split into a North and a South division; clubs play doubleheaders against their own division.'],
  postseason: ['The best clubs of each division cross over in the playoffs, which end in a final series for the German title.'],
  rules: [{ title: 'Doubleheaders', text: 'Most rounds are two games on the same day between the same clubs.' }],
  venues: [],
  legends: [{ name: 'Max Kepler', note: 'Born in Berlin; the most successful German-developed player in the majors.' }],
  links: [{ label: 'DBV', url: 'https://www.baseball-softball.de' }]
}

export default about
