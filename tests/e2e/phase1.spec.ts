import { expect, test } from '@playwright/test'
import { launchApp, shot } from './helpers'

test('web: shell, real league status, settings and theme kept in the browser', async () => {
  const { app, page } = await launchApp()
  try {
    // Shell renders with the sidebar and the clock.
    await expect(page.getByText('Around the leagues')).toBeVisible()
    await expect(page.getByRole('link', { name: /LIDOM/ }).first()).toBeVisible()
    await expect(page.getByText('Boxscore').first()).toBeVisible()

    // Real data: season status comes from the MLB Stats API, straight from the browser.
    await expect(page.getByText(/Leagues in season/i)).toBeVisible()
    await expect(page.getByText(/Regular season ends|Playoffs|Returns in|Opening day/i).first()).toBeVisible()
    await page.waitForTimeout(800)
    await shot(page, 'web-home')

    // No accounts, no onboarding, no favourites: the same site for everyone.
    await expect(page.getByText('Your teams')).toHaveCount(0)
    expect(page.url()).not.toContain('welcome')

    // Settings: only the theme and About.
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await expect(page.getByText('What this is')).toBeVisible()
    await expect(page.getByText(/Boxscore \d+\.\d+\.\d+/)).toBeVisible()
    await shot(page, 'web-settings')

    await page.getByRole('radio', { name: 'Day game' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    // The theme stays after a reload (localStorage).
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByRole('link', { name: 'Home' }).click()
    await page.waitForTimeout(600)
    await shot(page, 'web-home-light')
  } finally {
    await app.close()
  }
})
