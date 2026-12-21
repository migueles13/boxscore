import en from './en.json'

type Dict = { [key: string]: string | Dict }

const dict: Dict = en

/**
 * Looks up a UI string by dotted key ("home.heroTitle") and fills {placeholders}.
 * English only for now; the dictionary is the single place for UI copy.
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  let node: string | Dict | undefined = dict
  for (const part of key.split('.')) {
    node = typeof node === 'object' ? node[part] : undefined
  }
  if (typeof node !== 'string') {
    if (import.meta.env.DEV) console.warn(`missing string: ${key}`)
    return key
  }
  return vars ? node.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : node
}

/** "1 game" / "3 games" */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}
