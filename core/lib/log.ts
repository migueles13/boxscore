type Level = 'debug' | 'info' | 'warn' | 'error'

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
const minLevel: Level = env?.BOXSCORE_LOG === 'debug' ? 'debug' : 'info'

function write(level: Level, scope: string, args: unknown[]): void {
  if (order[level] < order[minLevel]) return
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${scope}:`
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
  fn(line, ...args)
}

export function createLogger(scope: string) {
  return {
    debug: (...args: unknown[]) => write('debug', scope, args),
    info: (...args: unknown[]) => write('info', scope, args),
    warn: (...args: unknown[]) => write('warn', scope, args),
    error: (...args: unknown[]) => write('error', scope, args)
  }
}
