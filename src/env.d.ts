/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Cloudflare Worker that reads the sources without CORS (`https://….workers.dev/`). */
  readonly VITE_PROXY_URL?: string
}

declare const __APP_VERSION__: string
