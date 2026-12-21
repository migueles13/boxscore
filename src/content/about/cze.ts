import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'The Czech Extraliga: amateur players, a growing game and the team that charmed the 2023 World Baseball Classic.',
  facts: [
    { label: 'Country', value: 'Czech Republic' },
    { label: 'Season', value: 'April to September' },
    { label: 'Most successful club', value: 'Draci Brno' },
    { label: 'Governing body', value: 'Czech Baseball Association' }
  ],
  history: [
    'Baseball in what was Czechoslovakia grew from small groups of enthusiasts in the second half of the 20th century, and the Czech league as it is today took shape after the country became independent in 1993.',
    'Brno is the centre of the Czech game: Draci Brno have won more titles than any other club, and the city has hosted European competitions.',
    'The national team reached the World Baseball Classic for the first time in 2023. Its players, almost all with day jobs and led by manager Pavel Chadim, a neurologist, beat China and won fans around the world; they qualified again for 2026.'
  ],
  format: ['The Extraliga clubs play a regular season of weekend games through the spring and summer.'],
  postseason: ['The best clubs meet in playoff series that end in the final for the Czech title.'],
  rules: [{ title: 'Amateurs at the top', text: 'Most Extraliga players combine baseball with work or studies; training and games fit around that.' }],
  venues: [],
  legends: [],
  links: [{ label: 'Czech Baseball Association', url: 'https://www.baseball.cz' }]
}

export default about
