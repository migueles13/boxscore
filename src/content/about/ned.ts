import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'The Netherlands’ top league, the strongest in Europe, with a pipeline of talent from Curaçao and Aruba.',
  facts: [
    { label: 'Country', value: 'Netherlands' },
    { label: 'Top level since', value: '1922' },
    { label: 'Season', value: 'April to September' },
    { label: 'Final', value: 'The Holland Series' },
    { label: 'Governing body', value: 'KNBSB' }
  ],
  history: [
    'Honkbal, as baseball is called in Dutch, arrived in Amsterdam in the early 20th century and the first national championship was played in 1922. The Hoofdklasse is the top level of a league pyramid run by the KNBSB.',
    'The Netherlands is the strongest baseball nation in Europe, with many European Championships and the 2011 Baseball World Cup. The national team reached the semifinals of the World Baseball Classic in 2013 and 2017.',
    'Much of that strength comes from the Caribbean parts of the Kingdom. Curaçao and Aruba have produced major league stars who play for the Dutch national team.'
  ],
  format: ['The clubs play a regular season of weekend series from April to the summer.'],
  postseason: ['The best clubs go on to playoffs, and the last two meet in the Holland Series for the title.'],
  rules: [{ title: 'Weekend baseball', text: 'Most players are amateurs or semi-professionals with jobs and studies, so games are concentrated on weekends and holidays.' }],
  venues: [
    { name: 'Pim Mulier Stadion', city: 'Haarlem', note: 'Home of Haarlem Baseball Week, an international tournament held since 1961.' },
    { name: 'Neptunus Familiestadion', city: 'Rotterdam', home: 'Neptunus' }
  ],
  legendsTitle: 'Dutch Kingdom greats',
  legends: [
    { name: 'Bert Blyleven', note: 'Born in Zeist; 287 wins and the Hall of Fame in 2011.' },
    { name: 'Andruw Jones', note: 'From Curaçao; ten Gold Gloves in centre field.' },
    { name: 'Hensley Meulens', note: 'From Curaçao; hitting coach of three World Series champions in San Francisco and manager of the Dutch national team.' },
    { name: 'Kenley Jansen', note: 'From Curaçao; one of the leading closers of his generation.' },
    { name: 'Xander Bogaerts', note: 'From Aruba; two World Series titles with Boston.' }
  ],
  links: [{ label: 'KNBSB', url: 'https://www.knbsb.nl' }]
}

export default about
