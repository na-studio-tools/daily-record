// The last few days of the record. All data is made up.

import { describe, expect, it } from 'vitest'
import type { DayStatus, PastDay } from '../checkin/pastDays.ts'
import { isAfterGap, lastSevenDays } from './lastDays.ts'

const LETTERS: Record<string, DayStatus> = { a: 'All answered', p: 'Partly answered', '-': 'Not recorded' }
const TODAY = '2027-01-02'
// "p--a": the last letter is today, the one before it yesterday, and so on, over a new year.
const days = (letters: string): PastDay[] =>
  [...letters].map((letter, i) => ({
    date: new Date(Date.UTC(2027, 0, 2 - (letters.length - 1 - i))).toISOString().slice(0, 10), status: LETTERS[letter],
  }))

describe('after a gap: 3 or more empty days before today, with something recorded before them', () => {
  it.each([
    ['', false], // no records
    ['p', false], // one record, today
    ['a---', false], // two empty days
    ['a----', true], // three
    ['p----', true], // part of a day counts as recorded
    ['a---p', true], // answering today doesn't change it (D193)
    ['a---a', true],
    ['a---pa', false], // the next day: yesterday is recorded
    ['a--------', true],
    ['-----', false], // only cleared days before: nothing is recorded
    ['a-----a-', false],
  ])('%s: %s', (letters, expected) => {
    expect(isAfterGap(days(letters), TODAY)).toBe(expected)
  })
})

describe('"Last 7 days"', () => {
  it.each([
    ['', null], // no records
    ['p', '1 day recorded'], // one record, today
    ['a-', '1 day recorded'],
    ['ap-aap', '5 days recorded'], // six days so far: the first week of the record
    ['ap-aap-', '5 of 7 days recorded'], // from the seventh day on
    ['aaaaaaaaaaaa', '7 of 7 days recorded'], // only the last seven count
    ['a------', null], // after a gap
    ['aaaaaa---a', null], // still hidden once today is answered
    ['aaaaaa---aa', '4 of 7 days recorded'], // and back the next day
    ['a--p---p', null],
    ['-', null], // the only recorded day was cleared: nothing to count
    ['--', null],
    ['-p', '1 day recorded'],
  ])('%s: %s', (letters, expected) => {
    expect(lastSevenDays(days(letters), TODAY)).toBe(expected)
  })

  it('never shows together with the welcome after missed days: both ask the same function (D194)', () => {
    for (let n = 1; n < 3 ** 6; n++) {
      const letters = `a${n.toString(3).padStart(6, '0').replace(/0/g, '-').replace(/1/g, 'p').replace(/2/g, 'a')}`
      if (isAfterGap(days(letters), TODAY)) expect(lastSevenDays(days(letters), TODAY), letters).toBeNull()
    }
  })
})
