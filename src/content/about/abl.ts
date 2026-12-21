import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Summer baseball in Australia: the Australian Baseball League plays while the northern game sleeps.',
  facts: [
    { label: 'Country', value: 'Australia' },
    { label: 'Current league since', value: '2010–11' },
    { label: 'Season', value: 'November to January (the Australian summer)' },
    { label: 'Trophy', value: 'The Claxton Shield' }
  ],
  history: [
    'Australia’s interstate championship, the Claxton Shield, has been contested since 1934. A first national league ran from 1989 to 1999.',
    'The current Australian Baseball League began in 2010–11, backed at first by Major League Baseball, with the Claxton Shield as its trophy. MLB organisations send prospects to develop during the winter in the north.',
    'Clubs from outside Australia have joined at times, including teams from New Zealand and Korea.'
  ],
  format: ['A regular season of series, usually four games, from November to January.'],
  postseason: ['The best clubs meet in a short playoff, ending in a championship series for the Claxton Shield.'],
  rules: [{ title: 'Imports', text: 'Clubs combine Australian players with imports, many of them prospects sent by MLB and other organisations.' }],
  venues: [],
  legendsTitle: 'Australian greats',
  legends: [
    { name: 'Dave Nilsson', note: 'All-Star catcher with the Milwaukee Brewers.' },
    { name: 'Graeme Lloyd', note: 'Left-handed reliever, World Series champion with the Yankees.' },
    { name: 'Grant Balfour', note: 'All-Star closer with Oakland.' },
    { name: 'Liam Hendriks', note: 'All-Star closer and Reliever of the Year.' }
  ],
  links: [{ label: 'ABL', url: 'https://www.theabl.com.au' }]
}

export default about
