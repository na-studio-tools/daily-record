// D6: answers to the placeholder TEST items never mix with the real record.
// Uses the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import { buildSteps, firstUnansweredKey } from '../checkin/flow.ts'
import { loadDayAnswers } from '../checkin/loadDay.ts'
import { DB_NAME, isValidScope, openTrackerDB, TEST_SCOPE, type Scope, type TrackerDatabase } from './db.ts'
import {
  answerAnyBleeding, answerPeriodStart, getCycleStarts, getHistory, getRating, ratingKey, saveRating,
} from './records.ts'

const DAY = '2026-12-18'
const REAL: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
let db: TrackerDatabase

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())

async function answerAsTester() {
  await saveRating(db, TEST_SCOPE, DAY, 'item01', 5)
  await saveRating(db, TEST_SCOPE, DAY, 'item02', 2)
  await answerAnyBleeding(db, 'test', DAY, true)
  await answerPeriodStart(db, 'test', DAY, true)
}

describe('test answers are kept apart from the real record (D6)', () => {
  it('placeholder answers never appear in the real check-in', async () => {
    await answerAsTester()
    const real = await loadDayAnswers(db, REAL, DAY)
    expect(real.ratings).toEqual({})
    expect(real.bleeding).toEqual({ anyBleeding: null, value: null, periodStart: null })
  })

  it('when the real file is loaded, the real check-in starts clean at the first question', async () => {
    await answerAsTester()
    const real = await loadDayAnswers(db, REAL, DAY)
    expect(firstUnansweredKey(buildSteps(placeholderQuestionnaire, real), real)).toBe('anyBleeding')
  })

  it('a test period start never appears in the real period starts', async () => {
    await answerAsTester()
    expect(await getCycleStarts(db, 'test')).toHaveLength(1)
    expect(await getCycleStarts(db, 'real')).toEqual([])
  })

  it('test history never appears in real history', async () => {
    await answerAsTester()
    expect(await getHistory(db, 'test', 'ratings', ratingKey(TEST_SCOPE, DAY, 'item01'))).toHaveLength(1)
    expect(await getHistory(db, 'real', 'ratings', ratingKey(TEST_SCOPE, DAY, 'item01'))).toEqual([])
    expect(await getHistory(db, 'real', 'ratings', ratingKey(REAL, DAY, 'item01'))).toEqual([])
    expect(await getHistory(db, 'real', 'bleeding', DAY)).toEqual([])
    expect(await getHistory(db, 'real', 'cycleStarts', DAY)).toEqual([])
  })

  it('every rating is saved with the instrumentId it was answered under', async () => {
    await saveRating(db, TEST_SCOPE, DAY, 'item01', 5)
    await saveRating(db, REAL, DAY, 'item01', 3)
    expect((await getRating(db, TEST_SCOPE, DAY, 'item01'))?.instrumentId).toBe('placeholder')
    expect((await getRating(db, REAL, DAY, 'item01'))?.instrumentId).toBe('instrument-a')
    expect((await getRating(db, REAL, DAY, 'item01'))?.value).toBe(3)
  })

  it('real answers never appear in the test check-in either, and test answers are kept, not deleted', async () => {
    await answerAsTester()
    await saveRating(db, REAL, DAY, 'item01', 1)
    const test = await loadDayAnswers(db, TEST_SCOPE, DAY)
    expect(test.ratings).toEqual({ item01: 5, item02: 2 })
  })

  it('refuses a mixed-up scope, so nothing can be saved in the wrong set', async () => {
    expect(isValidScope({ dataset: 'test', instrumentId: 'instrument-a' })).toBe(false)
    expect(isValidScope({ dataset: 'real', instrumentId: 'placeholder' })).toBe(false)
    expect(isValidScope({ dataset: 'real', instrumentId: ' ' })).toBe(false)
    await expect(saveRating(db, { dataset: 'real', instrumentId: 'placeholder' }, DAY, 'item01', 3)).rejects.toThrow()
    await expect(saveRating(db, { dataset: 'test', instrumentId: 'instrument-a' }, DAY, 'item01', 3)).rejects.toThrow()
  })
})

describe('upgrading a version 1 database (Stage 2–3 test answers on the laptop)', () => {
  it('keeps every old answer and marks it as a test answer', async () => {
    db.close()
    globalThis.indexedDB = new IDBFactory()
    // Build a version 1 database exactly as Stage 3 made it.
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(d) {
        const r = d.createObjectStore('ratings', { keyPath: ['date', 'itemId'] })
        r.createIndex('by-date', 'date')
        d.createObjectStore('bleeding', { keyPath: 'date' })
        d.createObjectStore('cycleStarts', { keyPath: 'date' })
        const h = d.createObjectStore('history', { keyPath: 'id', autoIncrement: true })
        h.createIndex('by-store-key', ['store', 'key'])
      },
    })
    const t = '2026-12-18T20:00:00.000Z'
    await v1.put('ratings', { date: DAY, itemId: 'item03', value: 4, firstSavedAt: t, lastEditedAt: t })
    await v1.put('bleeding', { date: DAY, anyBleeding: true, value: 'spotting', periodStart: true, firstSavedAt: t, lastEditedAt: t })
    await v1.put('cycleStarts', { date: DAY, confirmedAt: t, estimated: false })
    await v1.add('history', { store: 'ratings', key: `${DAY}|item03`, oldValue: null, newValue: 4, at: t })
    v1.close()

    db = await openTrackerDB()
    expect(db.version).toBe(2)
    expect(await getRating(db, TEST_SCOPE, DAY, 'item03')).toEqual({
      instrumentId: 'placeholder', date: DAY, itemId: 'item03', value: 4, firstSavedAt: t, lastEditedAt: t,
    })
    expect((await loadDayAnswers(db, TEST_SCOPE, DAY)).bleeding).toEqual({ anyBleeding: true, value: 'spotting', periodStart: true })
    expect(await getCycleStarts(db, 'test')).toEqual([{ dataset: 'test', date: DAY, confirmedAt: t, estimated: false }])
    expect(await getHistory(db, 'test', 'ratings', `placeholder|${DAY}|item03`)).toEqual([
      { id: 1, dataset: 'test', instrumentId: 'placeholder', store: 'ratings', key: `placeholder|${DAY}|item03`, oldValue: null, newValue: 4, at: t },
    ])
    // And nothing from version 1 shows up as real.
    expect(await loadDayAnswers(db, REAL, DAY)).toEqual({ ratings: {}, bleeding: { anyBleeding: null, value: null, periodStart: null } })
    expect(await getCycleStarts(db, 'real')).toEqual([])
  })
})
