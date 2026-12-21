import { expect, test } from '@playwright/test'
import { SITE, launchApp, shot } from './helpers'

// Tournament Mode, on real data replayed with ?asOf= (the 2026 World Series, Japan Series and WBC).
test('tournament mode: exclusive finals, champions, the WBC and national teams', async () => {
  test.setTimeout(150_000)
  const { app, page } = await launchApp()
  try {
    // Mid-series: World Series and Japan Series together, nothing else on the Home.
    await page.goto(`${SITE}#/?asOf=2026-10-25T23:30:00Z`)
    const main = page.locator('main')
    await expect(main.getByText(/Replay · the site as it stood on/)).toBeVisible({ timeout: 30_000 })
    await expect(main.getByRole('region', { name: 'World Series' })).toBeVisible({ timeout: 30_000 })
    await expect(main.getByRole('region', { name: 'Japan Series' })).toBeVisible()
    await expect(main.getByText('MIL lead 2–0')).toBeVisible()
    await expect(main.getByRole('timer')).toBeVisible()
    await expect(main.getByText('Around the leagues')).toHaveCount(0)
    await expect(main.getByText('Road to the World Series')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-tournament', 'ws')
    await page.waitForTimeout(1500)
    await shot(page, 'tournament-finals')

    // The day after: champions.
    await page.goto(`${SITE}#/?asOf=2026-10-29T10:00:00Z`)
    await expect(main.getByText('MIL win the World Series 4–1')).toBeVisible({ timeout: 30_000 })
    await expect(main.getByText('Milwaukee Brewers').first()).toBeVisible()
    await page.waitForTimeout(3500)
    await shot(page, 'tournament-champions')

    // World Baseball Classic quarterfinals.
    await page.goto(`${SITE}#/?asOf=2026-03-14T12:00:00Z`)
    await expect(main.getByRole('region', { name: 'World Baseball Classic' })).toBeVisible({ timeout: 30_000 })
    await expect(main.getByText('QUARTERFINALS', { exact: true })).toBeVisible()
    await page.waitForTimeout(1500)
    await shot(page, 'tournament-wbc')

    // Back to today: no event in late December, the usual Home.
    await main.getByRole('link', { name: /Back to today/ }).click()
    await expect(main.getByText('Around the leagues')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('html')).not.toHaveAttribute('data-tournament', /.+/)

    // A national team's roster shows each player's club.
    await page.goto(`${SITE}#/team/wbc/ms-944?season=2026&tab=roster`)
    await expect(main.getByRole('columnheader', { name: 'Club' }).first()).toBeVisible({ timeout: 30_000 })
    await expect(main.getByText('Ronald Acuña Jr.')).toBeVisible()
    await shot(page, 'tournament-wbc-roster')
  } finally {
    await app.close()
  }
})
