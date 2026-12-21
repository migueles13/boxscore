import { describe, expect, it } from 'vitest'
import { LEAGUES, groupOf } from '@shared/leagues'
import { ABOUT_LEAGUES, loadAbout } from '../../src/content/about'

// Every league on the site except the Minors (KBO and Taiwan are "Soon") has an About page, and it is complete.
const shown = LEAGUES.filter((l) => l.available && groupOf(l) !== 'minors')

describe('About the league', () => {
  it('every league on the site has a page, and only those', () => {
    expect([...ABOUT_LEAGUES].sort()).toEqual(shown.map((l) => l.id).sort())
  })

  for (const league of shown) {
    it(`${league.id}: complete, in English, links over https`, async () => {
      const a = await loadAbout(league.id)
      expect(a).not.toBeNull()
      expect(a!.tagline.length).toBeGreaterThan(20)
      expect(a!.facts.length).toBeGreaterThanOrEqual(3)
      for (const part of [a!.history, a!.format, a!.postseason]) expect(part.length).toBeGreaterThan(0)
      expect(a!.rules.length).toBeGreaterThan(0)
      for (const l of a!.links) expect(l.url).toMatch(/^https:\/\//)
      const text = JSON.stringify(a)
      // No Portuguese slipped in (common words that are not Spanish or English).
      expect(text).not.toMatch(/\b(não|também|época|equipas|jogadores|liga portuguesa)\b/i)
      // No duplicate names in lists.
      expect(new Set(a!.legends.map((x) => x.name)).size).toBe(a!.legends.length)
      expect(new Set(a!.venues.map((x) => x.name)).size).toBe(a!.venues.length)
    })
  }
})
