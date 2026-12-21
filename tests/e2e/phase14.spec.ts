import { expect, test, type Page } from '@playwright/test'
import { SITE, launchApp, shot } from './helpers'

/**
 * Nothing on the page sticks out past the right edge of the screen, unless it sits inside its own
 * horizontal scroller (wide tables, the bracket) or is decoration (glows that take no clicks,
 * clipped by the page).
 */
async function fitsTheScreen(page: Page): Promise<void> {
  const out = await page.evaluate(() => {
    const W = document.documentElement.clientWidth
    const bad: string[] = []
    for (const el of document.querySelectorAll('main *')) {
      const r = el.getBoundingClientRect()
      if (!r.width || r.right <= W + 1 || String(el.className).includes('pointer-events-none')) continue
      let p = el.parentElement
      let clipped = false
      while (p && p.tagName !== 'MAIN') {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX) && p.getBoundingClientRect().right <= W + 1) {
          clipped = true
          break
        }
        p = p.parentElement
      }
      if (!clipped) bad.push(`${el.tagName}.${String(el.className).slice(0, 60)}`)
    }
    return bad.slice(0, 5)
  })
  expect(out).toEqual([])
}

test('phone: menu drawer, home, league, game, team and player pages fit a 375 px screen', async () => {
  test.setTimeout(180_000)
  const { app, page } = await launchApp({ phone: true })
  try {
    const main = page.locator('main')
    await expect(main.getByText('Around the leagues')).toBeVisible({ timeout: 30_000 })
    // The sidebar is a drawer behind the menu button.
    const drawer = page.getByRole('complementary', { name: 'Leagues' })
    await expect(drawer).toBeHidden()
    await fitsTheScreen(page)
    await shot(page, 'phone-home')

    await page.getByRole('button', { name: 'Leagues menu' }).tap()
    await expect(drawer).toBeVisible()
    await shot(page, 'phone-menu')
    await drawer.getByRole('link', { name: /LIDOM/ }).tap()
    await expect(drawer).toBeHidden()
    await expect(main.getByRole('heading', { name: 'LIDOM' })).toBeVisible()
    await expect(main.getByRole('tab', { name: 'Standings' })).toBeVisible()
    await fitsTheScreen(page)
    await shot(page, 'phone-league')

    await main.getByRole('tab', { name: 'Standings' }).tap()
    await expect(main.locator('table').first()).toBeVisible({ timeout: 30_000 })
    await fitsTheScreen(page)
    await shot(page, 'phone-standings')

    // A finished MLB game, a team and a player.
    await page.goto(`${SITE}#/league/mlb?tab=playoffs&season=2025`)
    await expect(main.getByText(/2025 MLB champions/i)).toBeVisible({ timeout: 30_000 })
    await fitsTheScreen(page)
    await page.goto(`${SITE}#/team/mlb/ms-119?season=2025`)
    await expect(main.getByRole('heading', { name: /DODGERS/ })).toBeVisible({ timeout: 30_000 })
    await fitsTheScreen(page)
    await shot(page, 'phone-team')
    await main.locator('a[href*="#/game/"]').first().tap()
    await expect(main.getByText(/Final/i).first()).toBeVisible({ timeout: 30_000 })
    await fitsTheScreen(page)
    await shot(page, 'phone-game')
    await page.goto(`${SITE}#/player/ms-660271`)
    await expect(main.getByRole('heading', { name: /Ohtani/i })).toBeVisible({ timeout: 30_000 })
    await fitsTheScreen(page)
    await shot(page, 'phone-player')

    // Search from the top bar.
    await page.getByRole('button', { name: 'Search (Ctrl K)' }).tap()
    await page.keyboard.type('licey')
    await expect(page.getByRole('dialog').getByText(/Licey/).first()).toBeVisible({ timeout: 30_000 })
  } finally {
    await app.close()
  }
})
