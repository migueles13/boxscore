import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve(import.meta.dirname, '..')

/** Bundles scripts/build-data.ts for Node (the GitHub Action runs it). */
export default defineConfig({
  root,
  resolve: {
    alias: {
      '@shared': resolve(root, 'shared'),
      '@core': resolve(root, 'core')
    }
  },
  build: {
    ssr: resolve(root, 'scripts/build-data.ts'),
    outDir: resolve(root, '.data-build'),
    emptyOutDir: true,
    target: 'node22',
    rolldownOptions: { output: { entryFileNames: 'build-data.mjs', format: 'es' } }
  }
})
