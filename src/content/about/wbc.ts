import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Baseball’s World Cup: national teams with major league stars, every few years, in March.',
  facts: [
    { label: 'First edition', value: '2006' },
    { label: 'Teams', value: '20' },
    { label: 'Held in', value: 'March, before the MLB season' },
    { label: 'Organised by', value: 'MLB and the MLB Players Association, sanctioned by the WBSC' },
    { label: 'Next edition', value: '2030' }
  ],
  history: [
    'Major League Baseball and its players’ union created the World Baseball Classic in 2006 to give the sport a true world championship, with professional players free to represent their countries.',
    'Japan won the first two editions, in 2006 and 2009. The Dominican Republic went unbeaten to win in 2013, and the United States won its first title in 2017. In 2023 Japan won again, with Shohei Ohtani striking out his Angels team-mate Mike Trout for the final out.',
    'The 2026 edition was played in San Juan, Houston, Tokyo and Miami, where Venezuela won its first title.'
  ],
  format: [
    'Twenty teams play in four pools of five, each team meeting the other four once.',
    'The top two of each pool reach the quarterfinals. The bottom team of each pool has to qualify again for the next edition.'
  ],
  postseason: ['From the quarterfinals on, every round is a single game: quarterfinals, semifinals and the final.'],
  rules: [
    { title: 'Pitch limits', text: 'Pitchers have a maximum number of pitches per game, rising from the pool games to the final, and need rest days after long outings. Clubs’ pitchers are still preparing for their seasons.' },
    { title: 'Mercy rule', text: 'Pool games end early when one team leads by 15 runs after five innings or by 10 runs after seven.' },
    { title: 'Heritage rules', text: 'Players can represent a country through birth, citizenship or family heritage, so many play for a parent’s or grandparent’s country.' },
    { title: 'Runner on second', text: 'Extra innings start with a runner on second base.' }
  ],
  venues: [
    { name: 'Tokyo Dome', city: 'Tokyo', note: 'Host of an Asian pool in every edition.' },
    { name: 'loanDepot park', city: 'Miami', note: 'Host of the final rounds in 2023 and 2026.' },
    { name: 'Estadio Hiram Bithorn', city: 'San Juan', note: 'Pool host in several editions.' },
    { name: 'Dodger Stadium', city: 'Los Angeles', note: 'Host of the 2009 and 2017 finals.' }
  ],
  legends: [
    { name: 'Daisuke Matsuzaka', note: 'MVP of the 2006 and 2009 tournaments.' },
    { name: 'Robinson Canó', note: 'MVP for the unbeaten Dominican champions of 2013.' },
    { name: 'Marcus Stroman', note: 'MVP of 2017, with six hitless innings in the final.' },
    { name: 'Shohei Ohtani', note: 'MVP of 2023 as both a hitter and the pitcher who closed the final.' }
  ],
  links: [{ label: 'World Baseball Classic', url: 'https://www.mlb.com/world-baseball-classic' }]
}

export default about
