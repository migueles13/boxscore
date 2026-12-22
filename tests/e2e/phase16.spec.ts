import { expect, test } from '@playwright/test'
import { launchApp, shot } from './helpers'

/** Phase 16: a tab left open across a new version, page titles, live polling, the phone's Home. */

test('a page whose file is gone reloads by itself, once, at the same address', async () => {
  const { app, page } = await launchApp()
  try {
    const main = page.locator('main')
    await expect(main.getByText('Around the leagues')).toBeVisible({ timeout: 30_000 })
    let asked = 0
    // The old version's file answers 404 once; after the reload it is there.
    await page.route('**/assets/League-*.js', (r) => (asked++ === 0 ? r.fulfill({ status: 404, body: '' }) : r.continue()))
    await page.getByRole('complementary', { name: 'Leagues' }).getByRole('link', { name: /LIDOM/ }).click()
    await expect(main.getByRole('heading', { name: 'LIDOM' })).toBeVisible({ timeout: 30_000 })
    expect(asked).toBe(2)
    await expect(page).toHaveTitle('LIDOM · Boxscore')

    // Still missing right after a reload: no loop, an error page with the site around it.
    let teamAsked = 0
    await page.route('**/assets/Settings-*.js', (r) => {
      teamAsked++
      return r.fulfill({ status: 404, body: '' })
    })
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByRole('alert')).toContainText('This page could not be opened', { timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'Leagues' })).toBeVisible()
    expect(teamAsked).toBe(1)
    await shot(page, 'route-error')
    await page.getByRole('alert').getByRole('link', { name: /Back to Home/ }).click()
    await expect(main.getByText('Around the leagues')).toBeVisible()
    await expect(page).toHaveTitle('Boxscore')
  } finally {
    await app.close()
  }
})

test('live games are asked at most once per refresh, whatever shows them', async () => {
  const { app, page } = await launchApp()
  try {
    // Every game of the day is made live, so the test does not depend on the hour it runs.
    await page.route('**/api/v1/schedule?*', async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      for (const d of body.dates ?? []) for (const g of d.games ?? []) g.status = { ...g.status, abstractGameState: 'Live', codedGameState: 'I', statusCode: 'I', detailedState: 'In Progress' }
      await route.fulfill({ response: res, json: body })
    })
    const asks = new Map<string, number>()
    page.on('request', (r) => {
      const pk = /game\/(\d+)\/linescore/.exec(r.url())?.[1]
      if (pk) asks.set(pk, (asks.get(pk) ?? 0) + 1)
    })
    await page.reload()
    await expect.poll(() => asks.size, { timeout: 30_000 }).toBeGreaterThan(0)
    asks.clear()
    await page.waitForTimeout(32_000)
    // 32 s hold two refreshes of 15 s (three with the edges).
    expect(asks.size).toBeGreaterThan(0)
    expect(Math.max(...asks.values())).toBeLessThanOrEqual(3)
  } finally {
    await app.close()
  }
})

test('phone: the featured game comes first and the games before the clock', async () => {
  const { app, page } = await launchApp({ phone: true })
  try {
    const main = page.locator('main')
    await expect(main.getByText('Around the leagues')).toBeVisible({ timeout: 30_000 })
    const games = main.getByRole('heading', { name: "Today's games" })
    await expect(games).toBeVisible()
    const clock = main.getByRole('heading', { name: 'Tonight on the clock' })
    if (await clock.isVisible()) {
      const [g, c, stats, featured] = await Promise.all([games, clock, main.getByText('Games today'), main.getByText('Featured game')].map(async (l) => (await l.boundingBox())!.y))
      expect(g).toBeLessThan(c!)
      expect(featured).toBeLessThan(stats!)
    }
    await shot(page, 'phone16-home')
  } finally {
    await app.close()
  }
})

test('one slow source does not hold the Home', async () => {
  const { app, page } = await launchApp()
  try {
    // Cuba's site takes 20 s to answer.
    await page.route(/beisbolencuba/, async (r) => {
      await new Promise((ok) => setTimeout(ok, 20_000))
      await r.continue().catch(() => undefined)
    })
    await page.reload()
    const main = page.locator('main')
    // Winter leagues have games on most days; without any, the slow league is still named.
    await expect(main.getByRole('status').or(main.locator('.skeleton').first()).first()).toBeVisible({ timeout: 10_000 })
    const tile = main.locator('a[href*="#/game/"]').first()
    await expect(tile).toBeVisible({ timeout: 12_000 })
    await expect(main.getByRole('status')).toContainText('Cuba')
  } finally {
    await app.close()
  }
})

test('a player page opens before npb.jp answers, then gets the NPB seasons', async () => {
  const { app, page } = await launchApp()
  try {
    await page.route(/npb\.jp.*players/, async (r) => {
      await new Promise((ok) => setTimeout(ok, 5_000))
      await r.continue().catch(() => undefined)
    })
    await page.evaluate(() => (location.hash = '#/player/ms-660271'))
    const main = page.locator('main')
    await expect(main.getByRole('heading', { name: /Ohtani/i, level: 1 })).toBeVisible({ timeout: 8_000 })
    await expect(main.getByRole('status')).toContainText('NPB seasons')
    await expect(main.getByText('Hokkaido Nippon-Ham Fighters').first()).toBeVisible({ timeout: 40_000 })
    await expect(main.getByRole('status')).toBeHidden()
  } finally {
    await app.close()
  }
})
