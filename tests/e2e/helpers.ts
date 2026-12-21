import { chromium, type Browser, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const ROOT = resolve(__dirname, '../..')
export const SHOTS = join(ROOT, 'tests/e2e/screenshots')
mkdirSync(SHOTS, { recursive: true })

export const SITE = 'http://localhost:4173/'

/**
 * Opens the built site (vite preview, with the local Worker for the sources without CORS)
 * in a fresh browser profile: nothing cached, like a first visit.
 */
export async function launchApp(opts: { phone?: boolean } = {}): Promise<{ app: { close(): Promise<void> }; page: Page; browser: Browser }> {
  const browser = await chromium.launch()
  // `phone`: an iPhone-sized touch screen (phase 14).
  const context = await browser.newContext(
    opts.phone ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }
  )
  const page = await context.newPage()
  await page.goto(SITE)
  await page.waitForLoadState('domcontentloaded')
  return { app: { close: () => browser.close() }, page, browser }
}

export async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

/**
 * Waits (best effort) until every team logo on the page has loaded or fallen back to its
 * monogram. The first launch downloads logos, and some winter-league SVGs are 1–2.5 MB.
 */
export async function waitForLogos(page: Page, timeout = 15_000): Promise<void> {
  await page
    .waitForFunction(
      () => [...document.querySelectorAll<HTMLImageElement>('img.team-logo')].every((img) => img.complete),
      undefined,
      { timeout }
    )
    .catch(() => undefined)
}
