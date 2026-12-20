import { describe, it, expect } from 'vitest'
import type { CycleStartRecord } from '../storage/db.ts'
import { cycleDay, daysBetween } from './cycleDay.ts'

// Made-up period starts for tests only.
function confirmed(date: string): CycleStartRecord {
  return { dataset: 'real', date, confirmedAt: '2026-12-20T12:00:00.000Z', estimated: false }
}
function estimated(date: string): CycleStartRecord {
  return { dataset: 'real', date, confirmedAt: '2026-12-20T12:00:00.000Z', estimated: true }
}

// Every date from first to last, inclusive.
function everyDate(first: string, last: string): string[] {
  const dates: string[] = []
  const day = new Date(first + 'T00:00:00Z')
  for (let text = first; text <= last; ) {
    dates.push(text)
    day.setUTCDate(day.getUTCDate() + 1)
    text = day.toISOString().slice(0, 10)
  }
  return dates
}

describe('daysBetween: whole calendar days', () => {
  it('counts forwards, backwards and the same day', () => {
    expect(daysBetween('2026-12-20', '2026-12-20')).toBe(0)
    expect(daysBetween('2026-12-20', '2026-12-21')).toBe(1)
    expect(daysBetween('2026-12-21', '2026-12-20')).toBe(-1)
  })

  it('works across a month end, a year end and leap years', () => {
    expect(daysBetween('2026-01-31', '2026-02-01')).toBe(1)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1) // not a leap year
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2) // 29 Feb 2028
  })

  it('gives whole days across the UK clock changes', () => {
    // Clocks go forward: Sun 29 Mar 2026, Sun 28 Mar 2027.
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2)
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2)
    // Clocks go back: Sun 25 Oct 2026, Sun 31 Oct 2027.
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
    expect(daysBetween('2027-10-30', '2027-11-01')).toBe(2)
    // A whole year that includes both changes.
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365)
  })

  it('refuses anything that is not a calendar date', () => {
    expect(() => daysBetween('2026-02-30', '2026-03-01')).toThrow()
    expect(() => daysBetween('2026-1-5', '2026-01-06')).toThrow()
    expect(() => daysBetween('2026-01-05', '')).toThrow()
  })
})

describe('cycleDay: no confirmed start to count from', () => {
  it('no starts at all: no count either way', () => {
    expect(cycleDay('2026-12-20', [])).toEqual({ forward: null, backward: null })
  })

  it('only estimated starts: no count either way, never a guessed one', () => {
    const starts = [estimated('2026-12-01'), estimated('2026-12-29')]
    expect(cycleDay('2026-12-20', starts)).toEqual({ forward: null, backward: null })
  })
})

describe('cycleDay: forward count (start day = day 1)', () => {
  it('the start day itself is day 1', () => {
    expect(cycleDay('2026-12-01', [confirmed('2026-12-01')])).toEqual({ forward: 1, backward: null })
  })

  it('the day after a start is day 2', () => {
    expect(cycleDay('2026-12-02', [confirmed('2026-12-01')])).toEqual({ forward: 2, backward: null })
  })

  it('missing next start (the current cycle): forward only', () => {
    expect(cycleDay('2026-12-20', [confirmed('2026-12-01')])).toEqual({ forward: 20, backward: null })
  })
})

describe('cycleDay: backward count (day before the next start = −1)', () => {
  const starts = [confirmed('2026-11-01'), confirmed('2026-11-29')]

  it('the day before the next start is −1', () => {
    expect(cycleDay('2026-11-28', starts)).toEqual({ forward: 28, backward: -1 })
  })

  it('a day in the middle has both counts', () => {
    expect(cycleDay('2026-11-22', starts)).toEqual({ forward: 22, backward: -7 })
  })

  it('a start day with a later confirmed start: forward 1 AND its backward count', () => {
    expect(cycleDay('2026-11-01', starts)).toEqual({ forward: 1, backward: -28 })
  })

  it('the next start day begins again at day 1', () => {
    expect(cycleDay('2026-11-29', starts)).toEqual({ forward: 1, backward: null })
  })

  it('days before the first confirmed start get a backward count only', () => {
    const first = [confirmed('2026-12-10')]
    expect(cycleDay('2026-12-07', first)).toEqual({ forward: null, backward: -3 })
    expect(cycleDay('2026-12-09', first)).toEqual({ forward: null, backward: -1 })
  })

  it('never gives day 0, on any day across several cycles', () => {
    const three = [confirmed('2026-10-03'), confirmed('2026-11-01'), confirmed('2026-11-29')]
    for (const date of everyDate('2026-09-20', '2026-12-31')) {
      const { forward, backward } = cycleDay(date, three)
      expect(forward).not.toBe(0)
      expect(backward).not.toBe(0)
    }
  })
})

describe('cycleDay: estimated starts count as not confirmed', () => {
  it('an estimated start between two confirmed ones does not split the cycle', () => {
    const starts = [confirmed('2026-11-01'), estimated('2026-11-15'), confirmed('2026-11-29')]
    expect(cycleDay('2026-11-10', starts)).toEqual({ forward: 10, backward: -19 }) // before it
    expect(cycleDay('2026-11-15', starts)).toEqual({ forward: 15, backward: -14 }) // on it
    expect(cycleDay('2026-11-20', starts)).toEqual({ forward: 20, backward: -9 }) // after it
  })

  it('an estimated later start gives no backward count', () => {
    const starts = [confirmed('2026-11-01'), estimated('2026-11-29')]
    expect(cycleDay('2026-11-28', starts)).toEqual({ forward: 28, backward: null })
  })

  it('an estimated earlier start gives no forward count', () => {
    const starts = [estimated('2026-11-01'), confirmed('2026-11-29')]
    expect(cycleDay('2026-11-28', starts)).toEqual({ forward: null, backward: -1 })
  })
})

describe('cycleDay: no cap, short-cycle rule or threshold', () => {
  it('starts on consecutive days are counted as given', () => {
    const starts = [confirmed('2026-12-01'), confirmed('2026-12-02')]
    expect(cycleDay('2026-12-01', starts)).toEqual({ forward: 1, backward: -1 })
    expect(cycleDay('2026-12-02', starts)).toEqual({ forward: 1, backward: null })
  })

  it('starts two days apart are counted as given', () => {
    const starts = [confirmed('2026-12-01'), confirmed('2026-12-03')]
    expect(cycleDay('2026-12-02', starts)).toEqual({ forward: 2, backward: -1 })
  })

  it('a 15-day cycle is just counted', () => {
    const starts = [confirmed('2026-12-01'), confirmed('2026-12-16')]
    expect(cycleDay('2026-12-15', starts)).toEqual({ forward: 15, backward: -1 })
  })

  it('a 120-day gap is just counted', () => {
    const starts = [confirmed('2026-01-01'), confirmed('2026-05-01')]
    expect(cycleDay('2026-04-30', starts)).toEqual({ forward: 120, backward: -1 })
  })
})

describe('cycleDay: input order and purity', () => {
  it('starts out of order or repeated give the same result', () => {
    const inOrder = [confirmed('2026-10-03'), confirmed('2026-11-01'), confirmed('2026-11-29')]
    const shuffled = [confirmed('2026-11-29'), confirmed('2026-10-03'), confirmed('2026-11-01'), confirmed('2026-11-01')]
    for (const date of everyDate('2026-09-25', '2026-12-05')) {
      expect(cycleDay(date, shuffled)).toEqual(cycleDay(date, inOrder))
    }
  })

  it('does not change the starts it is given', () => {
    const starts = Object.freeze([confirmed('2026-11-29'), confirmed('2026-11-01')].map((s) => Object.freeze(s)))
    expect(cycleDay('2026-11-10', starts)).toEqual({ forward: 10, backward: -19 })
    expect(starts.map((s) => s.date)).toEqual(['2026-11-29', '2026-11-01'])
  })
})

describe('cycleDay: calendar boundaries', () => {
  it('across a month end', () => {
    expect(cycleDay('2026-02-02', [confirmed('2026-01-30')]).forward).toBe(4)
  })

  it('across a year end, both directions', () => {
    expect(cycleDay('2027-01-02', [confirmed('2026-12-30')]).forward).toBe(4)
    expect(cycleDay('2026-12-31', [confirmed('2027-01-05')]).backward).toBe(-5)
  })

  it('across 29 Feb 2028', () => {
    expect(cycleDay('2028-03-01', [confirmed('2028-02-27')]).forward).toBe(4)
    expect(cycleDay('2028-02-28', [confirmed('2028-03-01')]).backward).toBe(-2)
  })
})

describe('cycleDay: across the UK clock changes', () => {
  it('clocks forward, Sun 29 Mar 2026', () => {
    expect(cycleDay('2026-03-30', [confirmed('2026-03-27')]).forward).toBe(4)
    expect(cycleDay('2026-03-28', [confirmed('2026-03-30')]).backward).toBe(-2)
  })

  it('clocks back, Sun 25 Oct 2026', () => {
    expect(cycleDay('2026-10-26', [confirmed('2026-10-24')]).forward).toBe(3)
    expect(cycleDay('2026-10-24', [confirmed('2026-10-26')]).backward).toBe(-2)
  })

  it('clocks forward, Sun 28 Mar 2027', () => {
    expect(cycleDay('2027-03-29', [confirmed('2027-03-26')]).forward).toBe(4)
    expect(cycleDay('2027-03-27', [confirmed('2027-03-29')]).backward).toBe(-2)
  })

  it('clocks back, Sun 31 Oct 2027', () => {
    expect(cycleDay('2027-11-01', [confirmed('2027-10-30')]).forward).toBe(3)
    expect(cycleDay('2027-10-30', [confirmed('2027-11-01')]).backward).toBe(-2)
  })

  it('a long cycle spanning a clock change still counts whole days', () => {
    const starts = [confirmed('2026-03-15'), confirmed('2026-04-12')]
    expect(cycleDay('2026-04-11', starts)).toEqual({ forward: 28, backward: -1 })
  })
})

describe('cycleDay: refuses dates that are not calendar dates', () => {
  it('a bad date to count', () => {
    expect(() => cycleDay('2026-02-30', [confirmed('2026-02-01')])).toThrow()
  })

  it('a bad start date', () => {
    expect(() => cycleDay('2026-03-01', [confirmed('2026-2-1')])).toThrow()
  })
})
