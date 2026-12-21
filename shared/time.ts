/**
 * Time helpers. The app always shows times in Europe/Lisbon, 24-hour clock,
 * with English date labels ("Thu, Dec 10").
 */

export const APP_TZ = 'Europe/Lisbon'

const partsCache = new Map<string, Intl.DateTimeFormat>()

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsCache.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
    partsCache.set(timeZone, f)
  }
  return f
}

function toDate(instant: Date | string | number): Date {
  return instant instanceof Date ? instant : new Date(instant)
}

export interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

export function zonedParts(instant: Date | string | number, timeZone = APP_TZ): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(toDate(instant))
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0)
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') }
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** Calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function dateKeyInTz(instant: Date | string | number, timeZone = APP_TZ): string {
  const p = zonedParts(instant, timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** Pure calendar arithmetic on a YYYY-MM-DD key. */
export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number]
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** Whole days from `fromKey` to `toKey` (both YYYY-MM-DD). */
export function diffDays(fromKey: string, toKey: string): number {
  const toUtc = (k: string): number => {
    const [y, m, d] = k.split('-').map(Number) as [number, number, number]
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((toUtc(toKey) - toUtc(fromKey)) / 86_400_000)
}

/**
 * The game date "Today" should show. Before `rolloverHour` (Lisbon) it is still the
 * previous day, so late-night games in the Americas stay on the evening they belong to.
 */
export function todayGameDate(now: Date = new Date(), rolloverHour = 6): string {
  const p = zonedParts(now, APP_TZ)
  const key = `${p.year}-${pad(p.month)}-${pad(p.day)}`
  return p.hour < rolloverHour ? addDays(key, -1) : key
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number) as [number, number, number]
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

const labelFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric'
})
const longFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric'
})
const monthDayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })

function keyToUtcNoon(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d, 12))
}

/** "Thu, Dec 10" */
export function formatDateLabel(dateKey: string): string {
  return labelFmt.format(keyToUtcNoon(dateKey))
}

/** "Thursday, December 10, 2026" */
export function formatLongDate(dateKey: string): string {
  return longFmt.format(keyToUtcNoon(dateKey))
}

/** "Dec 10" */
export function formatMonthDay(dateKey: string): string {
  return monthDayFmt.format(keyToUtcNoon(dateKey))
}

/** "23:05" in Lisbon (or another zone). */
export function formatTime(instant: Date | string | number, timeZone = APP_TZ): string {
  const p = zonedParts(instant, timeZone)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

/** "19:05 AST" in the venue's zone, for the local-time tooltip. */
export function formatVenueTime(instant: Date | string | number, timeZone: string): string {
  const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
    .formatToParts(toDate(instant))
    .find((p) => p.type === 'timeZoneName')?.value
  return `${formatTime(instant, timeZone)}${zone ? ` ${zone}` : ''}`
}

/**
 * Days between the game's official date and the Lisbon calendar date of its start.
 * 1 means the first pitch is already "tomorrow" in Lisbon (shown as "+1").
 */
export function lisbonDayOffset(startTime: string, officialDate: string): number {
  return diffDays(officialDate, dateKeyInTz(startTime, APP_TZ))
}
