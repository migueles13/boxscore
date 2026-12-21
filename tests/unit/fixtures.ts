import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const DIR = resolve(__dirname, '../fixtures')

/** Loads a recorded source response from tests/fixtures/<source>/<name>.json */
export function fixture<T = unknown>(source: string, name: string): T {
  return JSON.parse(readFileSync(join(DIR, source, `${name}.json`), 'utf8')) as T
}
