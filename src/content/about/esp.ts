import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Spain’s División de Honor: a small league with a strong Latin American flavour and a national team on the rise.',
  facts: [
    { label: 'Country', value: 'Spain' },
    { label: 'Season', value: 'Spring and summer' },
    { label: 'Governing body', value: 'Real Federación Española de Béisbol y Sófbol' }
  ],
  history: [
    'Baseball took hold in Spain in Catalonia, the Canary Islands and the Valencia region, often through returning emigrants from Cuba and Venezuela.',
    'The División de Honor is the top level of the Spanish league. Many of its players come from Venezuela, Cuba and other Latin American countries, alongside Spanish-born players.',
    'The Spanish national team has grown with that mix and has played in World Baseball Classic qualifying.'
  ],
  format: ['The clubs play a regular season of weekend series in the spring and early summer.'],
  postseason: ['The best clubs meet in the playoffs for the title of champion of Spain.'],
  rules: [{ title: 'Weekend series', text: 'Clubs play two or three games over a weekend against the same opponent.' }],
  venues: [],
  legends: [],
  links: [{ label: 'RFEBS', url: 'https://www.rfebs.es' }]
}

export default about
