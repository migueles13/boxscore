import { defineConfig } from '@playwright/test'

/**
 * End-to-end tests on the built site (`vite build --mode e2e`), served by `vite preview`,
 * with the Worker running locally (`wrangler dev`) for the sources without CORS.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 25_000 },
  workers: 1,
  reporter: [['list']],
  outputDir: 'tests/e2e/.results',
  webServer: [
    { command: 'npx wrangler@4.176.0 dev --config worker/wrangler.toml --port 8787', url: 'http://localhost:8787/', reuseExistingServer: true, timeout: 120_000, ignoreHTTPSErrors: true },
    { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: true, timeout: 60_000 }
  ]
})
