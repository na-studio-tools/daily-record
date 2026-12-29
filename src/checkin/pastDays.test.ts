// Editing past days (D96, D103). Uses the in-memory stand-in database.
// All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addMadeUpPastDays } from '../devHandTest.ts'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import type { Questionnaire } from '../questions/types.ts'
import { openTrackerDB, TEST_SCOPE, type RatingRecord, type Scope, type TrackerDatabase } from '../storage/db.ts'
import { saveNote } from '../storage/notes.ts'
import {
  answerAnyBleeding, answerBleedingKind, answerPeriodStart, getBleeding, getCycleStart, getCycleStarts, getHistory,
  getRating, ratingKey, saveRating,
} from '../storage/records.ts'
import { buildSteps, firstUnansweredKey } from './flow.ts'
import { loadDayAnswers } from './loadDay.ts'
import { canOpenPastDay, loadDays, pastDaysList, recordedDays, withEarlierNotes } from './pastDays.ts'

const R: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const q: Questionnaire = { ...placeholderQuestionnaire, mode: 'licensed', instrumentId: 'instrument-a' }
const TODAY = '2026-12-23'
const PAST = '2026-12-20'
const THEN = new Date('2026-12-20T21:00:00Z')
const NOW = new Date('2026-12-23T20:00:00Z')

let db: TrackerDatabase
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())

async function reload() {
  db.close()
  db = await openTrackerDB()
}
// The "Past days" list, as the page makes it.
const buildPastDays = (...record: Parameters<typeof recordedDays>) => pastDaysList(recordedDays(...record), record[3])
const loadPastDays = async (...from: Parameters<typeof loadDays>) => pastDaysList((await loadDays(...from)).all, from[3])
const list = () => loadPastDays(db, q, R, TODAY)
const rating = (date: string, value: RatingRecord['value'] = 3): RatingRecord => ({
  instrumentId: 'instrument-a', date, itemId: 'item01', value, firstSavedAt: 'x', lastEditedAt: 'x',
})
async function fillItems(date: string, count = 14) {
  for (const item of q.items.slice(0, count)) await saveRating(db, R, date, item.id, 2, THEN)
}

describe('correcting an answer on a past day', () => {
  it('survives a reload, keeps the first save time, and puts the old value in history', async () => {
    await saveRating(db, R, PAST, 'item01', 2, THEN)
    await saveRating(db, R, PAST, 'item01', 5, NOW)
    await reload()
    expect((await loadDayAnswers(db, R, PAST)).ratings.item01).toBe(5)
    const saved = await getRating(db, R, PAST, 'item01')
    expect(saved?.firstSavedAt).toBe(THEN.toISOString())
    expect(saved?.lastEditedAt).toBe(NOW.toISOString())
    const history = await getHistory(db, 'real', 'ratings', ratingKey(R, PAST, 'item01'))
    expect(history.map((h) => [h.oldValue, h.newValue])).toEqual([[null, 2], [2, 5]])
  })

  it('never changes today, or any other day', async () => {
    await saveRating(db, R, TODAY, 'item01', 1, NOW)
    await answerAnyBleeding(db, 'real', TODAY, false, NOW)
    const before = await loadDayAnswers(db, R, TODAY)
    await saveRating(db, R, PAST, 'item01', 6, NOW)
    await answerAnyBleeding(db, 'real', PAST, true, NOW)
    await answerPeriodStart(db, 'real', PAST, true, NOW)
    expect(await loadDayAnswers(db, R, TODAY)).toEqual(before)
    expect((await list()).filter((d) => d.status !== 'Not recorded').map((d) => d.date)).toEqual([PAST])
  })

  it('changing the period start answer updates the period starts, with history', async () => {
    await answerAnyBleeding(db, 'real', PAST, true, THEN)
    await answerPeriodStart(db, 'real', PAST, false, THEN)
    expect(await getCycleStarts(db, 'real')).toEqual([])
    await answerPeriodStart(db, 'real', PAST, true, NOW)
    expect(await getCycleStart(db, 'real', PAST)).toMatchObject({ date: PAST, estimated: false })
    await answerPeriodStart(db, 'real', PAST, false, NOW)
    expect(await getCycleStarts(db, 'real')).toEqual([])
    expect(await getHistory(db, 'real', 'cycleStarts', PAST)).toHaveLength(2)
  })

  it('changing a bleeding Yes to No clears the follow-ups and the period start, and history keeps them', async () => {
    await answerAnyBleeding(db, 'real', PAST, true, THEN)
    await answerBleedingKind(db, 'real', PAST, 'bleeding', THEN)
    await answerPeriodStart(db, 'real', PAST, true, THEN)
    await answerAnyBleeding(db, 'real', PAST, false, NOW)
    const saved = await getBleeding(db, 'real', PAST)
    expect(saved).toMatchObject({ anyBleeding: false, value: 'none', periodStart: null, firstSavedAt: THEN.toISOString() })
    expect(await getCycleStarts(db, 'real')).toEqual([])
    const last = (await getHistory(db, 'real', 'bleeding', PAST)).at(-1)
    expect(last?.oldValue).toEqual({ anyBleeding: true, value: 'bleeding', periodStart: true })
  })

  it('a half-finished past day can be resumed at its first gap', async () => {
    await answerAnyBleeding(db, 'real', PAST, false, NOW)
    await fillItems(PAST, 3)
    await reload()
    const answers = await loadDayAnswers(db, R, PAST)
    expect(firstUnansweredKey(buildSteps(q, answers), answers)).toBe('item04')
    expect((await list()).find((d) => d.date === PAST)?.status).toBe('Partly answered')
  })
})

describe('which days are listed', () => {
  it('first recorded day up to yesterday, newest first, missed days included', () => {
    const days = buildPastDays(q, [rating(PAST)], [], TODAY)
    expect(days).toEqual([
      { date: '2026-12-22', status: 'Not recorded' },
      { date: '2026-12-21', status: 'Not recorded' },
      { date: PAST, status: 'Partly answered' },
    ])
  })

  it('is empty with no records, or with records from today only', () => {
    expect(buildPastDays(q, [], [], TODAY)).toEqual([])
    expect(buildPastDays(q, [rating(TODAY)], [], TODAY)).toEqual([])
  })

  it('never lists today or a future date, even if one is saved', () => {
    const days = buildPastDays(q, [rating(PAST), rating(TODAY), rating('2026-12-25')], [], TODAY)
    expect(days.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-21', PAST])
    expect(buildPastDays(q, [rating('2026-12-25')], [], TODAY)).toEqual([])
  })

  it('a first day whose answers were all cleared stays on the list', () => {
    expect(buildPastDays(q, [rating(PAST, null)], [], TODAY).at(-1)).toEqual({ date: PAST, status: 'Not recorded' })
  })

  // Tests run in the computer's own time zone, so set one with clock changes.
  it.each([
    ['clocks go forward', '2026-03-27', '2026-03-31', ['2026-03-30', '2026-03-29', '2026-03-28', '2026-03-27']],
    ['clocks go back', '2026-10-23', '2026-10-27', ['2026-10-26', '2026-10-25', '2026-10-24', '2026-10-23']],
  ])('no day is skipped or repeated when the %s (D103)', (_name, first, today, expected) => {
    vi.stubEnv('TZ', 'Europe/London')
    try {
      expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(-60) // the time zone really is in use
      expect(buildPastDays(q, [rating(first)], [], today).map((d) => d.date)).toEqual(expected)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('what each day says', () => {
  const statusOf = async () => (await list()).find((d) => d.date === PAST)?.status

  it('all 14 items and a bleeding No: all answered', async () => {
    await fillItems(PAST)
    expect(await statusOf()).toBe('Partly answered') // bleeding still empty
    await answerAnyBleeding(db, 'real', PAST, false, THEN)
    expect(await statusOf()).toBe('All answered')
  })

  it('after a Yes, both follow-ups are needed too', async () => {
    await fillItems(PAST)
    await answerAnyBleeding(db, 'real', PAST, true, THEN)
    await answerBleedingKind(db, 'real', PAST, 'spotting', THEN)
    expect(await statusOf()).toBe('Partly answered')
    await answerPeriodStart(db, 'real', PAST, false, THEN)
    expect(await statusOf()).toBe('All answered')
  })

  it('holds a date and a status only, never a rating (hard rule 4)', async () => {
    await fillItems(PAST)
    for (const day of await list()) expect(Object.keys(day).sort()).toEqual(['date', 'status'])
  })
})

describe('test and real answers never mix (D6)', () => {
  it('each list is built from its own set only', async () => {
    await saveRating(db, TEST_SCOPE, '2026-12-10', 'item01', 6, THEN)
    await answerAnyBleeding(db, 'test', '2026-12-11', true, THEN)
    await saveRating(db, R, PAST, 'item01', 2, THEN)
    expect((await list()).map((d) => d.date)).toEqual(['2026-12-22', '2026-12-21', PAST])
    const test = await loadPastDays(db, placeholderQuestionnaire, TEST_SCOPE, TODAY)
    expect(test.at(-1)).toEqual({ date: '2026-12-10', status: 'Partly answered' })
    expect(test.find((d) => d.date === PAST)?.status).toBe('Not recorded')
  })
})

describe('a day with only a note (D256)', () => {
  const note = (date: string, dataset: 'test' | 'real' = 'real') => saveNote(db, dataset, date, 'Made-up note.', THEN, THEN)

  it('before the first recorded day: listed as "Not recorded", and can be opened. Not the days in between', async () => {
    await saveRating(db, R, PAST, 'item01', 2, THEN)
    await note('2026-12-10')
    const days = await list()
    expect(days.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-21', PAST, '2026-12-10'])
    expect(days.at(-1)).toEqual({ date: '2026-12-10', status: 'Not recorded' })
    expect(canOpenPastDay(days, '2026-12-10', TODAY)).toBe(true)
    expect(canOpenPastDay(days, '2026-12-11', TODAY)).toBe(false)
  })

  it('with nothing else recorded at all', async () => {
    await note('2026-12-21')
    await note(TODAY)
    expect(await list()).toEqual([{ date: '2026-12-21', status: 'Not recorded' }])
  })

  it('is never among the days that are counted, and never changes the status of one that is', async () => {
    await saveRating(db, R, PAST, 'item01', 2, THEN)
    const before = (await loadDays(db, q, R, TODAY)).recorded
    for (const date of ['2026-12-10', PAST, '2026-12-22', TODAY]) await note(date)
    expect((await loadDays(db, q, R, TODAY)).recorded).toEqual(before)
  })

  it('a TEST note never adds a day to the real list, or the other way round (D6)', async () => {
    await note('2026-12-10', 'test')
    expect(await list()).toEqual([])
    await note('2026-12-11')
    expect((await loadPastDays(db, placeholderQuestionnaire, TEST_SCOPE, TODAY)).map((d) => d.date)).toEqual(['2026-12-10'])
  })

  it('a future day or a damaged date is left out', () => {
    expect(withEarlierNotes([], ['2026-12-25', TODAY, 'nonsense', '2026-12-01', '2026-12-01'], TODAY).map((d) => d.date)).toEqual(['2026-12-01'])
  })
})

describe('opening a day', () => {
  const days = buildPastDays(q, [rating(PAST)], [], TODAY)

  it('opens a listed day', () => {
    for (const day of days) expect(canOpenPastDay(days, day.date, TODAY)).toBe(true)
  })

  it('refuses a future date, today, and days before the first recorded one', () => {
    const withFuture = [{ date: '2026-12-24', status: 'Not recorded' as const }, { date: TODAY, status: 'Not recorded' as const }, ...days]
    expect(canOpenPastDay(withFuture, '2026-12-24', TODAY)).toBe(false)
    expect(canOpenPastDay(withFuture, TODAY, TODAY)).toBe(false)
    expect(canOpenPastDay(days, '2026-12-19', TODAY)).toBe(false)
    expect(canOpenPastDay(days, 'nonsense', TODAY)).toBe(false)
  })
})

describe('made-up past days for the hand test (dev only)', () => {
  it('fill a hand-test database once, in the TEST set, and never the normal one', async () => {
    await expect(addMadeUpPastDays(db, NOW)).rejects.toThrow('Only for a hand test database.')
    const mock = await openTrackerDB('pmdd-tracker-handtest-1')
    const now = new Date(2026, 11, 23, 20, 0)
    await addMadeUpPastDays(mock, now)
    const statuses = (await loadPastDays(mock, placeholderQuestionnaire, TEST_SCOPE, TODAY)).map((d) => d.status)
    expect(statuses).toEqual([
      'All answered', 'All answered', 'Not recorded', 'Partly answered', 'Not recorded', 'All answered',
    ])
    expect(await mock.count('bleeding')).toBe(4)
    await saveRating(mock, TEST_SCOPE, '2026-12-22', 'item01', 5)
    await addMadeUpPastDays(mock, now) // a reload: the edit stays
    expect((await getRating(mock, TEST_SCOPE, '2026-12-22', 'item01'))?.value).toBe(5)
    mock.close()
  })
})
