// The last few days of the record. All data is made up.

import { describe, expect, it } from 'vitest'
import type { DayStatus, PastDay } from '../checkin/pastDays.ts'
import { isAfterGap } from './lastDays.ts'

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
