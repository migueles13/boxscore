# Boxscore

A personal, non-commercial site about baseball around the world: live games, scores, standings,
playoffs, stats, players and history for MLB, NPB, the Caribbean winter leagues, Cuba, Australia,
Europe and Colombia.

It is a static site on GitHub Pages. The data code runs in the visitor's browser and reads free
public sources directly; sources without CORS go through a small Cloudflare Worker (`worker/`)
that only serves this site and keeps a short cache. A GitHub Action rebuilds the site every
30 minutes with the news headlines (title, short summary and a link to the source) and the
Chadwick register of NPB players.

Data belongs to its sources (MLB Stats API, npb.jp, beisbolencuba.com, the WBSC platform,
BSM, the Chadwick Bureau register, Wikidata / Wikimedia Commons, the news feeds). Each page links
back to them.

## Development

```
npm install
npm run worker:dev   # the Worker on http://localhost:8787
npm run dev          # the site on http://localhost:5173
npm test             # unit tests (recorded fixtures, no network)
npm run test:e2e     # build + Playwright against the built site
```

`.env.development.local` holds `VITE_PROXY_URL=http://localhost:8787/`.
