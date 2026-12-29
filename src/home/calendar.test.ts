// The calendar on Home (D190, D193). All data is made up.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkInDate } from '../checkin/day.ts'
import type { DayStatus, PastDay } from '../checkin/pastDays.ts'
import type { CycleStartRecord } from '../storage/db.ts'
import { calendarPage, cycleBand, goTo, type CalendarPage, type CalendarRecord, type CycleBand } from './calendar.ts'

const plus = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

// Every day from the first recorded one to today. Not given = not recorded.
function record(first: string | null, today: string, statuses: Record<string, DayStatus> = {}, band: CycleBand | null = null): CalendarRecord {
  const days: PastDay[] = []
  for (let date = first ?? '9'; date <= today; date = plus(date, 1)) days.push({ date, status: statuses[date] ?? 'Not recorded' })
  return { today, days, band }
}
const dates = (page: CalendarPage) => page.rows.map((row) => row.map((day) => (day ? Number(day.date.slice(8)) : null)))
const all = (page: CalendarPage) => page.rows.flat().filter((day) => day !== null)
const day = (page: CalendarPage, date: string) => all(page).find((d) => d.date === date)!
// The band of each row, drawn as text: "(" and ")" are rounded ends.
const bands = (page: CalendarPage) =>
  page.rows.map((row) => row.map((d) => (!d ? '.' : !d.band ? '-' : d.band.starts && d.band.ends ? 'o' : d.band.starts ? '(' : d.band.ends ? ')' : '=')).join(''))

describe('the days it shows', () => {
  it('a month: seven columns, Monday first, without other months\' days', () => {
    expect(dates(calendarPage('month', '2026-12-28', record('2026-12-01', '2026-12-28')))).toEqual([
      [null, 1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10, 11, 12, 13],
      [14, 15, 16, 17, 18, 19, 20],
      [21, 22, 23, 24, 25, 26, 27],
      [28, 29, 30, 31, null, null, null],
    ])
  })

  it('29 February: in a leap year only', () => {
    const last = (month: string) => all(calendarPage('month', `${month}-10`, record(`${month}-01`, `${month}-10`))).at(-1)!.date
    expect(last('2028-02')).toBe('2028-02-29')
    expect(last('2027-02')).toBe('2027-02-28')
    // February 2027 starts on a Monday: exactly four rows.
    expect(calendarPage('month', '2027-02-10', record(null, '2027-02-10')).rows).toHaveLength(4)
    const leap = calendarPage('week', '2028-02-29', record('2028-02-01', '2028-03-01'))
    expect(all(leap).map((d) => d.date)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05'])
  })

  it('a week across two months and two years, named after its Thursday', () => {
    const page = calendarPage('week', '2027-01-01', record('2026-12-01', '2027-01-01'))
    expect(all(page).map((d) => d.date)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(page.month).toBe('December 2026') // Thursday 31 December, and it isn't this year
    // Thursday 1 October 2026: the week starts in September.
    expect(calendarPage('week', '2026-09-29', record(null, '2026-09-29')).month).toBe('October')
  })

  it('the year is added only if it is not this year', () => {
    const r = record('2025-11-01', '2026-01-05')
    expect(calendarPage('month', '2026-01-05', r).month).toBe('January')
    expect(calendarPage('month', '2025-12-31', r).month).toBe('December 2025')
  })

  describe('a clock change', () => {
    afterEach(() => { vi.unstubAllEnvs() })
    it.each(['Europe/London', 'America/New_York', 'Pacific/Auckland'])('never repeats or skips a day (%s)', (tz) => {
      vi.stubEnv('TZ', tz)
      for (const month of ['2026-03', '2026-04', '2026-09', '2026-10', '2026-11']) {
        const shown = all(calendarPage('month', `${month}-15`, record(null, `${month}-15`))).map((d) => d.date)
        expect(shown).toEqual(Array.from({ length: shown.length }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`))
        expect(shown.length).toBe(new Date(Date.UTC(2026, Number(month.slice(5)), 0)).getUTCDate())
      }
    })
  })
})

describe('what each day is', () => {
  const r = record('2026-12-22', '2026-12-28', { '2026-12-22': 'All answered', '2026-12-24': 'Partly answered', '2026-12-28': 'Partly answered' })
  const page = calendarPage('month', '2026-12-28', r)

  it('only days from the first recorded one to yesterday can be opened, missed ones included (D96)', () => {
    expect(all(page).filter((d) => d.kind === 'past').map((d) => [d.date.slice(8), d.status])).toEqual([
      ['22', 'All answered'], ['23', 'Not recorded'], ['24', 'Partly answered'], ['25', 'Not recorded'], ['26', 'Not recorded'], ['27', 'Not recorded'],
    ])
  })

  it('today is its own kind, with its status', () => {
    expect(all(page).filter((d) => d.kind === 'today')).toEqual([{ date: '2026-12-28', kind: 'today', status: 'Partly answered', band: null }])
  })

  it('earlier days and future days are quiet, with no status', () => {
    for (const date of ['2026-12-01', '2026-12-21', '2026-12-29', '2026-12-31']) expect(day(page, date)).toMatchObject({ kind: 'quiet', status: null })
  })

  it('no records: only today', () => {
    const empty = calendarPage('month', '2026-12-28', record(null, '2026-12-28'))
    expect(all(empty).filter((d) => d.kind !== 'quiet')).toEqual([{ date: '2026-12-28', kind: 'today', status: 'Not recorded', band: null }])
    expect([empty.canGoEarlier, empty.canGoLater]).toEqual([false, false])
  })

  it('"today" is the check-in day: at 02:59 still the day before, at 03:00 the new one', () => {
    const today = (now: Date) => {
      const date = checkInDate(now)
      return all(calendarPage('month', date, record('2026-12-20', date))).find((d) => d.kind === 'today')!.date
    }
    expect(today(new Date(2026, 11, 28, 2, 59))).toBe('2026-12-27')
    expect(today(new Date(2026, 11, 28, 3, 0))).toBe('2026-12-28')
  })
})

describe('the arrows', () => {
  // Presses an arrow until it stops, and gives the names and first days on the way.
  function walk(direction: 'earlier' | 'later', tab: 'week' | 'month', from: string, r: CalendarRecord) {
    const seen: string[] = []
    let showing = from
    for (let i = 0; i < 50; i++) {
      const page = calendarPage(tab, showing, r)
      seen.push(tab === 'month' ? page.month : all(page)[0].date)
      if (!(direction === 'earlier' ? page.canGoEarlier : page.canGoLater)) return { seen, showing }
      showing = goTo(direction, tab, showing, r)
    }
    throw new Error('never stopped')
  }

  it('months: from this one back to the month of the first recorded day, and forward again', () => {
    const r = record('2026-10-31', '2027-01-30')
    const back = walk('earlier', 'month', r.today, r)
    expect(back.seen).toEqual(['January', 'December 2026', 'November 2026', 'October 2026'])
    expect(walk('later', 'month', back.showing, r)).toEqual({ seen: [...back.seen].reverse(), showing: r.today })
  })

  it('months of different lengths, 29 February included, are never skipped', () => {
    const r = record('2027-12-31', '2028-05-31')
    const names = ['May', 'April', 'March', 'February', 'January', 'December 2027']
    expect(walk('earlier', 'month', r.today, r).seen).toEqual(names)
    expect(walk('later', 'month', '2027-12-31', r).seen).toEqual([...names].reverse())
  })

  it('weeks: from this one back to the week of the first recorded day, and forward again', () => {
    for (const first of ['2026-12-14', '2026-12-17', '2026-12-20']) { // a Monday, a Thursday, a Sunday
      const r = record(first, '2027-01-01')
      const back = walk('earlier', 'week', r.today, r)
      expect(back.seen).toEqual(['2026-12-28', '2026-12-21', '2026-12-14'])
      expect(walk('later', 'week', back.showing, r).seen).toEqual(['2026-12-14', '2026-12-21', '2026-12-28'])
    }
  })

  it('changing between Week and Month after an arrow stays in the range', () => {
    const r = record('2026-11-18', '2026-12-28')
    const november = goTo('earlier', 'month', r.today, r)
    expect(all(calendarPage('week', november, r))[0].date).toBe('2026-11-30') // its latest week
    const first = goTo('earlier', 'week', '2026-11-20', r)
    expect(first).toBe('2026-11-18')
    expect(calendarPage('month', first, r).month).toBe('November')
  })
})

describe('the band behind the current cycle', () => {
  const start = (date: string, estimated = false): CycleStartRecord => ({ dataset: 'real', date, confirmedAt: 'x', estimated })

  it('runs from the last confirmed start, counted forward: the start is day 1', () => {
    expect(cycleBand('2027-01-14', [start('2026-12-06'), start('2027-01-03')], false)).toEqual({ day: 12, from: '2027-01-03' })
    expect(cycleBand('2027-01-03', [start('2027-01-03')], false)).toEqual({ day: 1, from: '2027-01-03' })
    expect(cycleBand('2028-03-01', [start('2028-02-28')], false)).toEqual({ day: 3, from: '2028-02-28' }) // 29 February
  })

  it('none without a confirmed start on or before today (D182), and none after a gap (D194)', () => {
    expect(cycleBand('2026-12-28', [], false)).toBeNull()
    expect(cycleBand('2026-12-28', [start('2026-12-20', true)], false)).toBeNull()
    expect(cycleBand('2026-12-28', [start('2026-12-30')], false)).toBeNull()
    expect(cycleBand('2026-12-28', [start('2026-12-20')], true)).toBeNull()
  })

  it('is rounded at its ends and at the ends of each row, and never goes beyond today', () => {
    const r = record('2026-12-01', '2026-12-29', {}, { day: 14, from: '2026-12-16' })
    expect(bands(calendarPage('month', r.today, r))).toEqual(['.------', '-------', '--(===)', '(=====)', '()--...'])
    expect(bands(calendarPage('week', r.today, r))).toEqual(['()-----'])
  })

  it('goes on across a month, up to the first or last day of each', () => {
    const r = record('2026-11-01', '2026-12-02', {}, { day: 4, from: '2026-11-29' })
    expect(bands(calendarPage('month', '2026-11-30', r)).slice(-2)).toEqual(['------o', 'o......'])
    expect(bands(calendarPage('month', r.today, r))[0]).toBe('.()----')
    expect(bands(calendarPage('week', r.today, r))).toEqual(['(=)----'])
  })

  it('a start today is one day, rounded on both sides', () => {
    const r = record('2026-12-01', '2026-12-16', {}, { day: 1, from: '2026-12-16' })
    expect(bands(calendarPage('month', r.today, r))[2]).toBe('--o----')
  })
})

it('an earlier day that only has a note can be opened, and the days between it and the record stay quiet (D256)', () => {
  const record = { today: '2026-12-23', band: null, days: [
    { date: '2026-12-14', status: 'Not recorded' as const }, { date: '2026-12-22', status: 'All answered' as const }, { date: '2026-12-23', status: 'Not recorded' as const },
  ] }
  const page = calendarPage('month', '2026-12-23', record)
  const kinds = Object.fromEntries(page.rows.flat().flatMap((day) => (day ? [[day.date, day.kind]] : [])))
  expect(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-21', '2026-12-22', '2026-12-23'].map((date) => kinds[date])).toEqual(['quiet', 'past', 'quiet', 'quiet', 'past', 'today'])
})
