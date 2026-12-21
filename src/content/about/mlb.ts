import type { LeagueAbout } from './types'

const about: LeagueAbout = {
  tagline: 'The oldest professional league in sports and the top level of the game: 30 clubs, 162 games, one World Series.',
  facts: [
    { label: 'Founded', value: '1876 (NL) · 1901 (AL)' },
    { label: 'Clubs', value: '30, in two leagues of three divisions' },
    { label: 'Season', value: 'Late March to September' },
    { label: 'Postseason', value: 'October, 12 teams' },
    { label: 'Trophy', value: "Commissioner's Trophy" }
  ],
  history: [
    'The National League was founded in 1876 and the American League declared itself a major league in 1901. Their champions first met in a World Series in 1903, when the Boston Americans beat Pittsburgh. Only twice has there been no World Series since: in 1904, when the New York Giants refused to play, and in 1994, when a players’ strike ended the season in August.',
    'For half a century the majors were closed to Black players, who built their own Negro Leagues. Jackie Robinson broke the colour line with the Brooklyn Dodgers in 1947. In 2020 MLB recognised seven Negro Leagues of 1920–1948 as major leagues, and their statistics joined the record books in 2024.',
    'The 16 clubs of the first half of the 20th century became 30 through expansion between 1961 and 1998, while franchises moved west and south. Divisions arrived in 1969, the wild card in 1995 and interleague play in 1997. Since the Astros moved to the American League in 2013, each league has 15 clubs.'
  ],
  format: [
    'Each club plays 162 games. Since 2023 the schedule is balanced: every team meets every other team at least once, with the most games against division rivals.',
    'The designated hitter has been universal since 2022, so pitchers no longer bat in either league.'
  ],
  postseason: [
    'Six clubs from each league qualify: the three division winners and three wild cards. The two best division winners skip the first round.',
    'The Wild Card Series is best of three, all at the higher seed’s park. Then come the Division Series (best of five), the League Championship Series (best of seven) and the World Series (best of seven).'
  ],
  rules: [
    { title: 'Pitch clock', text: 'Since 2023 pitchers have 15 seconds with the bases empty and a little longer with runners on (18 seconds since 2024). Games became about 25 minutes shorter.' },
    { title: 'Bigger bases, no shift', text: 'Bases grew from 15 to 18 inches square in 2023, and two infielders must stand on each side of second base, on the dirt, when the pitch is thrown.' },
    { title: 'Runner on second', text: 'In the regular season every extra inning starts with a runner on second base. It does not apply in the postseason.' },
    { title: 'Ball-strike challenges', text: 'From 2026 the automated ball-strike system can be used on appeal: pitchers, catchers and batters can challenge a call, and a team keeps its challenge when it wins it.' }
  ],
  venues: [
    { name: 'Fenway Park', city: 'Boston', home: 'Red Sox', opened: 1912, note: 'The oldest ballpark in the majors, with the Green Monster in left field.' },
    { name: 'Wrigley Field', city: 'Chicago', home: 'Cubs', opened: 1914, note: 'Ivy on the outfield walls and a hand-turned scoreboard.' },
    { name: 'Dodger Stadium', city: 'Los Angeles', home: 'Dodgers', opened: 1962, note: 'Third-oldest park in the majors, the biggest by capacity.' },
    { name: 'Yankee Stadium', city: 'New York', home: 'Yankees', opened: 2009, note: 'Built across the street from the 1923 original.' },
    { name: 'Oracle Park', city: 'San Francisco', home: 'Giants', opened: 2000, note: 'Home runs to right field land in McCovey Cove.' }
  ],
  legends: [
    { name: 'Babe Ruth', note: 'Turned the home run into the centre of the game; 714 of them.' },
    { name: 'Jackie Robinson', note: 'Broke the colour line in 1947; his 42 is retired across baseball.' },
    { name: 'Hank Aaron', note: '755 home runs, the record for 33 years.' },
    { name: 'Willie Mays', note: 'The complete player: 660 home runs and the most famous catch in World Series history.' },
    { name: 'Satchel Paige', note: 'Negro Leagues star who reached the majors at 42.' },
    { name: 'Roberto Clemente', note: 'Exactly 3,000 hits; the award for service to the community bears his name.' },
    { name: 'Mariano Rivera', note: 'The career saves leader and the first player elected to the Hall of Fame unanimously.' },
    { name: 'Ichiro Suzuki', note: '262 hits in 2004, still the single-season record; in 2025 the first Japanese player elected to the Hall of Fame.' }
  ],
  links: [{ label: 'MLB.com', url: 'https://www.mlb.com' }]
}

export default about
