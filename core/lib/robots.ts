/**
 * Minimal robots.txt support for the scrapers: the rules of the `*` group (and of a
 * group naming Diamond), Allow/Disallow by longest matching prefix, `*` and `$`
 * wildcards. A robots.txt that cannot be read allows everything (the usual reading).
 */

export interface RobotsRules {
  allow: string[]
  disallow: string[]
}

export function parseRobots(text: string, agent = 'diamond'): RobotsRules {
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = []
  let current: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim()
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line)
    if (!m) continue
    const key = m[1]!.toLowerCase()
    const value = m[2]!.trim()
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], allow: [], disallow: [] }))
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current) continue
    if (key === 'allow' && value) current.allow.push(value)
    if (key === 'disallow' && value) current.disallow.push(value)
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a)))
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'))
  return { allow: chosen.flatMap((g) => g.allow), disallow: chosen.flatMap((g) => g.disallow) }
}

function matchLength(pattern: string, path: string): number {
  const anchored = pattern.endsWith('$')
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path) ? pattern.length : -1
}

export function isAllowed(rules: RobotsRules, pathAndQuery: string): boolean {
  const allow = Math.max(-1, ...rules.allow.map((p) => matchLength(p, pathAndQuery)))
  const disallow = Math.max(-1, ...rules.disallow.map((p) => matchLength(p, pathAndQuery)))
  return disallow < 0 || allow >= disallow
}

/** Reads and remembers each host's robots.txt for a day. */
export class RobotsCache {
  private readonly hosts = new Map<string, { rules: RobotsRules; at: number }>()

  constructor(
    private readonly fetchText: (url: string) => Promise<{ status: number; text: string }>,
    private readonly now: () => number = Date.now
  ) {}

  async allowed(url: string): Promise<boolean> {
    const u = new URL(url)
    const cached = this.hosts.get(u.host)
    let rules = cached && this.now() - cached.at < 24 * 3600_000 ? cached.rules : null
    if (!rules) {
      rules = await this.fetchText(`${u.protocol}//${u.host}/robots.txt`)
        .then((r) => (r.status === 200 ? parseRobots(r.text) : { allow: [], disallow: [] }))
        .catch(() => ({ allow: [], disallow: [] }))
      this.hosts.set(u.host, { rules, at: this.now() })
    }
    return isAllowed(rules, u.pathname + u.search)
  }
}
