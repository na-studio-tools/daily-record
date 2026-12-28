import { afterEach, describe, it, expect, vi } from 'vitest'
import { afterMidnightNote, checkInDate, checkInDay, dayHeading, dayLabel } from './day.ts'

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

// D147. The phone's time zone is changed in the middle of each test, as after a flight.
describe('the check-in day is kept as text', () => {
  const setZone = (zone: string) => vi.stubEnv('TZ', zone)
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('flying east: the day the app is on stays put, and the day now is seen as different', () => {
    setZone('Europe/London')
    const evening = new Date('2026-12-18T20:00:00Z')
    const onScreen = checkInDay(evening)

    setZone('Asia/Tokyo')
    expect(checkInDate(evening)).toBe('2026-12-19') // why the moment itself is never kept
    expect(onScreen.date).toBe('2026-12-18')
    expect(checkInDay(new Date('2026-12-19T01:00:00Z')).date).toBe('2026-12-19') // 10:00 in Tokyo
  })

  it('flying west: the day now can be an earlier one', () => {
    setZone('Asia/Tokyo')
    const onScreen = checkInDay(new Date('2026-12-19T00:00:00Z')) // 09:00
    setZone('America/Los_Angeles')
    expect(onScreen.date).toBe('2026-12-19')
    expect(checkInDay(new Date('2026-12-19T01:00:00Z')).date).toBe('2026-12-18') // 17:00
  })

  it('22:00, then 01:00: the same day, and the before-03:00 line appears', () => {
    expect(checkInDay(new Date(2026, 11, 18, 22))).toEqual({ date: '2026-12-18', afterMidnightNote: null })
    expect(checkInDay(new Date(2026, 11, 19, 1))).toEqual({
      date: '2026-12-18', afterMidnightNote: '(This check-in is for Friday 18 December.)',
    })
  })

  it('01:00, then 04:00: a new day, and no line', () => {
    expect(checkInDay(new Date(2026, 11, 19, 4))).toEqual({ date: '2026-12-19', afterMidnightNote: null })
  })
})

describe('dayLabel: the words in front of the date in the tab (D186, D187)', () => {
  const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m)

  it('"Today" when the phone\'s calendar date is the check-in date', () => {
    expect(dayLabel('2026-12-18', at(18, 3, 0))).toBe('Today')
    expect(dayLabel('2026-12-18', at(18, 23, 59))).toBe('Today')
  })

  it('never "Today" between midnight and 03:00', () => {
    for (const [h, m] of [[0, 0], [1, 30], [2, 59]]) {
      const now = at(19, h, m)
      expect(checkInDate(now)).toBe('2026-12-18')
      expect(dayLabel(checkInDate(now), now)).toBe('Check-in for')
    }
  })

  it('a check-in begun at 23:55 and still open at 00:05, or left open overnight', () => {
    expect(dayLabel('2026-12-18', at(18, 23, 55))).toBe('Today')
    expect(dayLabel('2026-12-18', at(19, 0, 5))).toBe('Check-in for')
    expect(dayLabel('2026-12-18', at(19, 9, 0))).toBe('Check-in for')
  })
})
