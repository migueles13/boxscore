import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const root = import.meta.dirname
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string }

function commit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim()
  } catch {
    return ''
  }
}

/**
 * Production-only Content Security Policy (in dev the React refresh preamble is an inline
 * script). The page talks to the sources that allow browsers and to the Worker.
 */
function cspPlugin(proxy: string): Plugin {
  const proxyOrigin = proxy ? new URL(proxy).origin : ''
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https://*.mlb.com https://*.mlbstatic.com",
    `connect-src 'self' https://statsapi.mlb.com https://www.mlbstatic.com https://img.mlbstatic.com https://a.espncdn.com https://query.wikidata.org https://www.wikidata.org https://commons.wikimedia.org https://upload.wikimedia.org https://raw.githubusercontent.com https://p.npb.jp ${proxyOrigin}`.trim(),
    "object-src 'none'",
    "base-uri 'none'"
  ].join('; ')
  return {
    name: 'boxscore-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    }
  }
}

/**
 * When and from which commit the site was built, as a <meta> in index.html. Inside the JS it
 * changed the file names on every scheduled build (news, every 30 min): visitors downloaded the
 * same code again and tabs left open asked for files that no longer existed.
 */
function buildInfoPlugin(): Plugin {
  return {
    name: 'boxscore-build-info',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'boxscore-build', content: new Date().toISOString(), 'data-commit': commit() }, injectTo: 'head' }]
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, 'VITE_')
  return {
    root: resolve(root, 'src'),
    // GitHub Pages serves the site under /<repository>/; relative paths work anywhere.
    base: './',
    publicDir: resolve(root, 'public'),
    envDir: root,
    resolve: {
      alias: {
        '@shared': resolve(root, 'shared'),
        '@core': resolve(root, 'core'),
        '@': resolve(root, 'src')
      }
    },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version)
    },
    plugins: [react(), tailwindcss(), buildInfoPlugin(), cspPlugin(env.VITE_PROXY_URL ?? '')],
    build: {
      outDir: resolve(root, 'dist'),
      emptyOutDir: true,
      rolldownOptions: {
        output: {
          // Libraries in their own files: they rarely change, so the browser keeps them
          // across deploys and only the site's own code is downloaded again.
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/, priority: 3 },
              { name: 'query', test: /node_modules[\\/]@tanstack[\\/]/, priority: 1 }
            ]
          }
        }
      }
    },
    server: { port: 5173, strictPort: true },
    preview: { port: 4173, strictPort: true }
  }
})
