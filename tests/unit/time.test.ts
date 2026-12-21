import { describe, expect, it } from 'vitest'
import {
  addDays,
  dateKeyInTz,
  diffDays,
  formatDateLabel,
  formatTime,
  formatVenueTime,
  isValidDateKey,
  lisbonDayOffset,
  todayGameDate
} from '@shared/time'

describe('time helpers (Europe/Lisbon)', () => {
  it('formats English date labels', () => {
    expect(formatDateLabel('2026-12-10')).toBe('Thu, Dec 10')
    expect(formatDateLabel('2027-03-24')).toBe('Wed, Mar 24')
  })

  it('uses Lisbon time, including summer time', () => {
    expect(formatTime('2026-12-10T23:00:00Z')).toBe('23:00') // WET = UTC
    expect(formatTime('2026-07-10T23:05:00Z')).toBe('00:05') // WEST = UTC+1
    expect(dateKeyInTz('2026-07-10T23:05:00Z')).toBe('2026-07-11')
  })

  it('shows the venue time for the tooltip', () => {
    expect(formatVenueTime('2026-12-10T23:00:00Z', 'America/Caracas')).toMatch(/^19:00/)
  })

  it('keeps last night as "today" until the rollover hour', () => {
    expect(todayGameDate(new Date('2026-12-11T02:30:00Z'), 6)).toBe('2026-12-10')
    expect(todayGameDate(new Date('2026-12-11T06:00:00Z'), 6)).toBe('2026-12-11')
    expect(todayGameDate(new Date('2026-12-11T02:30:00Z'), 0)).toBe('2026-12-11')
  })

  it('marks games that start after midnight in Lisbon', () => {
    expect(lisbonDayOffset('2026-12-11T02:30:00Z', '2026-12-10')).toBe(1)
    expect(lisbonDayOffset('2026-12-10T23:00:00Z', '2026-12-10')).toBe(0)
  })

  it('does calendar arithmetic and validation', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(diffDays('2026-12-10', '2030-03-05')).toBe(1181)
    expect(isValidDateKey('2026-02-30')).toBe(false)
    expect(isValidDateKey('2026-12-10')).toBe(true)
    expect(isValidDateKey('12/10/2026')).toBe(false)
  })
})
