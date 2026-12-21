import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'Japan’s professional league: two leagues of six clubs, ties allowed, and the loudest cheering sections in baseball.',
  facts: [
    { label: 'Founded', value: '1936 · two leagues since 1950' },
    { label: 'Clubs', value: '12: Central League and Pacific League' },
    { label: 'Season', value: 'Late March to early October' },
    { label: 'Games', value: '143 per club' },
    { label: 'Final', value: 'Japan Series, late October' }
  ],
  history: [
    'An American all-star tour of 1934, with Babe Ruth on the roster, led to the founding of the club that became the Yomiuri Giants. Japan’s first professional league began in 1936.',
    'In 1950 the league split into the Central League and the Pacific League, whose champions meet in the Japan Series. The Giants won it nine years in a row from 1965 to 1973, the era of Sadaharu Oh and Shigeo Nagashima.',
    'In 2004 the merger of the Kintetsu Buffaloes into Orix led to the first players’ strike in Japanese baseball. The league stayed at 12 clubs when the Tohoku Rakuten Golden Eagles joined in 2005. Interleague games began the same year.'
  ],
  format: [
    'Each club plays 143 games: mostly against the five rivals of its own league, plus a block of interleague games in late spring.',
    'Ties count apart. The standings rank clubs by winning percentage of wins over wins plus losses, so a tie is neither.'
  ],
  postseason: [
    'The top three of each league play the Climax Series. In the First Stage the second and third place clubs play a best of three at the second-placed club’s park.',
    'In the Final Stage the league champion hosts the winner in a best of six and starts with a one-win advantage. The two league winners then meet in the Japan Series, best of seven.'
  ],
  rules: [
    { title: 'Ties after 12 innings', text: 'A regular-season game that is still level after 12 innings ends as a tie. There is no runner on second.' },
    { title: 'Foreign players', text: 'A club can carry at most four foreign players on its top-team roster, and they cannot all be pitchers or all position players.' },
    { title: 'Designated hitter', text: 'The Pacific League has used the DH since 1975. The Central League, where pitchers still bat, adopts it from 2027.' },
    { title: 'Cheering sections', text: 'Each club’s ōendan leads songs for every batter, with trumpets and drums, in the outfield seats. The visitors’ section is as loud as the home one.' }
  ],
  venues: [
    { name: 'Hanshin Koshien Stadium', city: 'Nishinomiya', home: 'Hanshin Tigers', opened: 1924, note: 'Also the stage of the national high school tournaments every spring and summer.' },
    { name: 'Meiji Jingu Stadium', city: 'Tokyo', home: 'Yakult Swallows', opened: 1926, note: 'Built for university baseball; Ruth played here in 1934.' },
    { name: 'Tokyo Dome', city: 'Tokyo', home: 'Yomiuri Giants', opened: 1988, note: 'Japan’s first domed stadium and a regular World Baseball Classic venue.' },
    { name: 'Mazda Stadium', city: 'Hiroshima', home: 'Hiroshima Carp', opened: 2009, note: 'Open-air park with seats right along the base lines.' },
    { name: 'ES CON Field Hokkaido', city: 'Kitahiroshima', home: 'Nippon-Ham Fighters', opened: 2023, note: 'Retractable roof and a natural-grass field.' }
  ],
  legends: [
    { name: 'Sadaharu Oh', note: '868 home runs for the Giants, the professional record anywhere.' },
    { name: 'Shigeo Nagashima', note: '“Mr. Giants”, Oh’s partner through the nine straight titles.' },
    { name: 'Eiji Sawamura', note: 'The prewar ace; Japan’s award for the best starting pitcher carries his name.' },
    { name: 'Masaichi Kaneda', note: '400 wins, a mark nobody has come close to.' },
    { name: 'Katsuya Nomura', note: 'Catcher, home run champion and later a title-winning manager.' },
    { name: 'Ichiro Suzuki', note: '210 hits for Orix in 1994, before 19 seasons in the majors.' },
    { name: 'Hideki Matsui', note: '“Godzilla”, home run champion with the Giants and World Series MVP with the Yankees.' },
    { name: 'Shohei Ohtani', note: 'Pitched and hit for the Fighters, champions of Japan in 2016.' }
  ],
  links: [{ label: 'NPB (English)', url: 'https://npb.jp/eng/' }]
}

export default about
