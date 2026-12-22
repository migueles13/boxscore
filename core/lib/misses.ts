/** Pictures that could not be downloaded, and when to ask for them again. */
export interface Miss {
  /** Failures in a row. */
  n: number
  /** Not asked again before this time. */
  until: number
}

const MIN = 60_000
const DAY = 24 * 60 * MIN

/** `gone`: the source says it does not exist (a day). Otherwise 2 min, 12 min, 72 min... up to a day. */
export function missed(prev: Miss | undefined, now: number, gone: boolean): Miss {
  const n = (prev?.n ?? 0) + 1
  return { n, until: now + (gone ? DAY : Math.min(DAY, 2 * MIN * 6 ** (n - 1))) }
}

export const canRetry = (miss: Miss | undefined, now: number): boolean => !miss || now >= miss.until
