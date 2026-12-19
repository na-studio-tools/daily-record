import { describe, it, expect } from 'vitest'
import { afterMidnightNote, checkInDate, dayHeading } from './day.ts'

// new Date(year, monthIndex, day, hour, minute) uses the computer's own time
// zone, just as the phone will. monthIndex 11 = December.
describe('checkInDate: the 03:00 cut-off (D28)', () => {
  it('02:59 counts as the previous day', () => {
    expect(checkInDate(new Date(2026, 11, 19, 2, 59))).toBe('2026-12-18')
  })

  it('03:00 counts as the same day', () => {
    expect(checkInDate(new Date(2026, 11, 19, 3, 0))).toBe('2026-12-19')
  })

  it('just after midnight counts as the previous day', () => {
    expect(checkInDate(new Date(2026, 11, 19, 0, 0))).toBe('2026-12-18')
  })

  it('late evening is the same day', () => {
    expect(checkInDate(new Date(2026, 11, 18, 23, 59))).toBe('2026-12-18')
  })

  it('works across a month and a year boundary', () => {
    expect(checkInDate(new Date(2027, 0, 1, 1, 30))).toBe('2026-12-31')
    expect(checkInDate(new Date(2026, 2, 1, 2, 0))).toBe('2026-02-28')
  })
})

describe('afterMidnightNote: the line under the first bleeding question', () => {
  it('at 02:59 says which day the check-in is for', () => {
    expect(afterMidnightNote(new Date(2026, 11, 19, 2, 59))).toBe('(This check-in is for Friday 18 December.)')
  })

  it('at 03:00 there is no line', () => {
    expect(afterMidnightNote(new Date(2026, 11, 19, 3, 0))).toBeNull()
  })

  it('in the evening there is no line', () => {
    expect(afterMidnightNote(new Date(2026, 11, 18, 21, 0))).toBeNull()
  })
})

describe('dayHeading', () => {
  it('writes the day as "Friday 18 December"', () => {
    expect(dayHeading('2026-12-18')).toBe('Friday 18 December')
    expect(dayHeading('2027-01-01')).toBe('Friday 1 January')
  })
})
