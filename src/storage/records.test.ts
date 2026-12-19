// Tests for saving and reading. They use fake-indexeddb, a stand-in
// database that lives in memory, because tests run outside a browser.
// All data here is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openTrackerDB, type Scope, type TrackerDatabase } from './db.ts'

// A made-up real questionnaire id for tests.
const R: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
import {
  answerAnyBleeding,
  answerBleedingKind,
  answerPeriodStart,
  getBleeding,
  getCycleStart,
  getCycleStarts,
  getHistory,
  getRating,
  getRatingsForDate,
  removeCycleStart,
  saveCycleStart,
  saveRating,
} from './records.ts'

const DAY = '2026-12-18'
const T1 = new Date('2026-12-18T20:00:00.000Z')
const T2 = new Date('2026-12-18T20:05:00.000Z')
const T3 = new Date('2026-12-19T09:00:00.000Z')

let db: TrackerDatabase

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory() // a fresh, empty database for every test
  db = await openTrackerDB()
})

afterEach(() => db.close())

describe('ratings', () => {
  it('saves and reads a rating', async () => {
    await saveRating(db, R, DAY, 'item01', 4, T1)
    expect(await getRating(db, R, DAY, 'item01')).toEqual({
      instrumentId: 'instrument-a', date: DAY, itemId: 'item01', value: 4, firstSavedAt: T1.toISOString(), lastEditedAt: T1.toISOString(),
    })
  })

  it('reads a rating that was never answered as missing, not 0', async () => {
    expect(await getRating(db, R, DAY, 'item02')).toBeUndefined()
  })

  it('half a check-in: only the answered items are saved; the rest stay missing', async () => {
    await saveRating(db, R, DAY, 'item01', 2, T1)
    await saveRating(db, R, DAY, 'item05', 6, T1)
    const saved = await getRatingsForDate(db, R, DAY)
    expect(saved.map((r) => [r.itemId, r.value])).toEqual([['item01', 2], ['item05', 6]])
    expect(saved.map((r) => r.value)).not.toContain(0)
  })

  it('a cleared rating stays empty (null), never 0, and the clearing is kept in history', async () => {
    await saveRating(db, R, DAY, 'item03', 5, T1)
    await saveRating(db, R, DAY, 'item03', null, T2)
    const record = await getRating(db, R, DAY, 'item03')
    expect(record?.value).toBeNull()
    expect(record?.value).not.toBe(0)
    const history = await getHistory(db, 'real', 'ratings', `${R.instrumentId}|${DAY}|item03`)
    expect(history.map((h) => [h.oldValue, h.newValue])).toEqual([[null, 5], [5, null]])
  })

  it('clearing a rating that was never saved saves nothing', async () => {
    expect(await saveRating(db, R, DAY, 'item04', null, T1)).toBeUndefined()
    expect(await getRating(db, R, DAY, 'item04')).toBeUndefined()
    expect(await getHistory(db, 'real', 'ratings', `${R.instrumentId}|${DAY}|item04`)).toEqual([])
  })

  it('refuses 0 and other values outside 1–6, saving nothing', async () => {
    for (const bad of [0, 7, 2.5, -1]) {
      await expect(saveRating(db, R, DAY, 'item01', bad as never, T1)).rejects.toThrow()
    }
    expect(await getRating(db, R, DAY, 'item01')).toBeUndefined()
  })

  it('refuses unknown items and bad dates', async () => {
    await expect(saveRating(db, R, DAY, 'item15', 3, T1)).rejects.toThrow('Unknown item id.')
    await expect(saveRating(db, R, '2026-02-30', 'item01', 3, T1)).rejects.toThrow('Not a valid date')
  })

  it('keeps its first save time after edits (D10); only lastEditedAt changes', async () => {
    await saveRating(db, R, DAY, 'item01', 2, T1)
    await saveRating(db, R, DAY, 'item01', 3, T2)
    await saveRating(db, R, DAY, 'item01', null, T3)
    await saveRating(db, R, DAY, 'item01', 1, T3)
    const record = await getRating(db, R, DAY, 'item01')
    expect(record?.firstSavedAt).toBe(T1.toISOString())
    expect(record?.lastEditedAt).toBe(T3.toISOString())
  })

  it('an edit keeps the old value in history, with the time of each change', async () => {
    await saveRating(db, R, DAY, 'item01', 2, T1)
    await saveRating(db, R, DAY, 'item01', 5, T2)
    const history = await getHistory(db, 'real', 'ratings', `${R.instrumentId}|${DAY}|item01`)
    expect(history).toEqual([
      { id: 1, dataset: 'real', instrumentId: 'instrument-a', store: 'ratings', key: `instrument-a|${DAY}|item01`, oldValue: null, newValue: 2, at: T1.toISOString() },
      { id: 2, dataset: 'real', instrumentId: 'instrument-a', store: 'ratings', key: `instrument-a|${DAY}|item01`, oldValue: 2, newValue: 5, at: T2.toISOString() },
    ])
  })

  it('saving the same value again changes nothing and adds no history', async () => {
    await saveRating(db, R, DAY, 'item01', 2, T1)
    await saveRating(db, R, DAY, 'item01', 2, T2)
    expect((await getRating(db, R, DAY, 'item01'))?.lastEditedAt).toBe(T1.toISOString())
    expect(await getHistory(db, 'real', 'ratings', `${R.instrumentId}|${DAY}|item01`)).toHaveLength(1)
  })

  it('reading one date never returns another date’s ratings (D16)', async () => {
    await saveRating(db, R, '2026-12-17', 'item01', 6, T1)
    await saveRating(db, R, DAY, 'item02', 1, T1)
    const today = await getRatingsForDate(db, R, DAY)
    expect(today.map((r) => r.date)).toEqual([DAY])
  })

  it('ratings survive closing and reopening the database (like a reload)', async () => {
    await saveRating(db, R, DAY, 'item07', 3, T1)
    db.close()
    db = await openTrackerDB()
    expect((await getRating(db, R, DAY, 'item07'))?.value).toBe(3)
  })
})

describe('bleeding', () => {
  const answers = async () => {
    const r = await getBleeding(db, 'real', DAY)
    return r && { anyBleeding: r.anyBleeding, value: r.value, periodStart: r.periodStart }
  }

  it('a day with no answer reads as not recorded', async () => {
    expect(await getBleeding(db, 'real', DAY)).toBeUndefined()
  })

  it('No saves none and reads back as No, not as unanswered', async () => {
    await answerAnyBleeding(db, 'real', DAY, false, T1)
    expect(await getBleeding(db, 'real', DAY)).toEqual({
      dataset: 'real', date: DAY, anyBleeding: false, value: 'none', periodStart: null,
      firstSavedAt: T1.toISOString(), lastEditedAt: T1.toISOString(),
    })
  })

  it('a Yes is saved on its own, before spotting or bleeding is chosen', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    expect(await answers()).toEqual({ anyBleeding: true, value: null, periodStart: null })
  })

  it('saves spotting or bleeding, and the period start answer, after a Yes', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    await answerBleedingKind(db, 'real', DAY, 'spotting', T1)
    await answerPeriodStart(db, 'real', DAY, false, T1)
    expect(await answers()).toEqual({ anyBleeding: true, value: 'spotting', periodStart: false })
  })

  it('a saved period start "No" reads back as No, not as unanswered (null)', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    await answerPeriodStart(db, 'real', DAY, false, T1)
    const record = await getBleeding(db, 'real', DAY)
    expect(record?.periodStart).toBe(false)
    expect(record?.periodStart).not.toBeNull()
  })

  it('period start Yes adds a confirmed start; changing it to No removes it; both are in history', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    await answerBleedingKind(db, 'real', DAY, 'bleeding', T1)
    await answerPeriodStart(db, 'real', DAY, true, T2)
    expect(await getCycleStart(db, 'real', DAY)).toEqual({ dataset: 'real', date: DAY, confirmedAt: T2.toISOString(), estimated: false })

    await answerPeriodStart(db, 'real', DAY, false, T3)
    expect(await getCycleStart(db, 'real', DAY)).toBeUndefined()
    expect((await getBleeding(db, 'real', DAY))?.periodStart).toBe(false)

    const starts = await getHistory(db, 'real', 'cycleStarts', DAY)
    expect(starts.map((h) => [h.oldValue, h.newValue, h.at])).toEqual([
      [null, { estimated: false }, T2.toISOString()],
      [{ estimated: false }, null, T3.toISOString()],
    ])
    const bleeding = await getHistory(db, 'real', 'bleeding', DAY)
    expect(bleeding.at(-2)?.newValue).toEqual({ anyBleeding: true, value: 'bleeding', periodStart: true })
    expect(bleeding.at(-1)?.oldValue).toEqual({ anyBleeding: true, value: 'bleeding', periodStart: true })
    expect(bleeding.at(-1)?.newValue).toEqual({ anyBleeding: true, value: 'bleeding', periodStart: false })
  })

  it('changing the first answer to No clears the later answers and removes the period start', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    await answerBleedingKind(db, 'real', DAY, 'bleeding', T1)
    await answerPeriodStart(db, 'real', DAY, true, T1)
    await answerAnyBleeding(db, 'real', DAY, false, T2)
    expect(await answers()).toEqual({ anyBleeding: false, value: 'none', periodStart: null })
    expect(await getCycleStart(db, 'real', DAY)).toBeUndefined()
  })

  it('tap-to-clear on the first answer clears all three; nothing becomes 0 or No', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    await answerBleedingKind(db, 'real', DAY, 'spotting', T1)
    await answerAnyBleeding(db, 'real', DAY, null, T2)
    expect(await answers()).toEqual({ anyBleeding: null, value: null, periodStart: null })
  })

  it('refuses the later questions without a Yes first, saving nothing', async () => {
    await expect(answerBleedingKind(db, 'real', DAY, 'spotting', T1)).rejects.toThrow()
    await expect(answerPeriodStart(db, 'real', DAY, true, T1)).rejects.toThrow()
    await answerAnyBleeding(db, 'real', DAY, false, T1)
    await expect(answerPeriodStart(db, 'real', DAY, true, T1)).rejects.toThrow()
    expect(await getCycleStart(db, 'real', DAY)).toBeUndefined()
    expect(await answers()).toEqual({ anyBleeding: false, value: 'none', periodStart: null })
  })

  it('refuses none or unknown answers to "Spotting or bleeding?"', async () => {
    await answerAnyBleeding(db, 'real', DAY, true, T1)
    await expect(answerBleedingKind(db, 'real', DAY, 'none' as never, T1)).rejects.toThrow()
    await expect(answerBleedingKind(db, 'real', DAY, 'period' as never, T1)).rejects.toThrow()
  })

  it('an edit keeps the first save time', async () => {
    await answerAnyBleeding(db, 'real', DAY, false, T1)
    await answerAnyBleeding(db, 'real', DAY, true, T2)
    const record = await getBleeding(db, 'real', DAY)
    expect(record?.firstSavedAt).toBe(T1.toISOString())
    expect(record?.lastEditedAt).toBe(T2.toISOString())
  })
})

describe('cycleStarts', () => {
  it('saves and reads a period start, confirmed or estimated', async () => {
    await saveCycleStart(db, 'real', '2026-11-20', true, T1)
    await saveCycleStart(db, 'real', DAY, false, T2)
    expect(await getCycleStart(db, 'real', DAY)).toEqual({ dataset: 'real', date: DAY, confirmedAt: T2.toISOString(), estimated: false })
    expect(await getCycleStarts(db, 'real')).toEqual([
      { dataset: 'real', date: '2026-11-20', confirmedAt: T1.toISOString(), estimated: true },
      { dataset: 'real', date: DAY, confirmedAt: T2.toISOString(), estimated: false },
    ])
  })

  it('a day without a period start reads as missing', async () => {
    expect(await getCycleStart(db, 'real', DAY)).toBeUndefined()
    expect(await getCycleStarts(db, 'real')).toEqual([])
  })

  it('confirming an estimated start, then removing it, is all kept in history', async () => {
    await saveCycleStart(db, 'real', DAY, true, T1)
    await saveCycleStart(db, 'real', DAY, false, T2)
    await removeCycleStart(db, 'real', DAY, T3)
    expect(await getCycleStart(db, 'real', DAY)).toBeUndefined()
    const history = await getHistory(db, 'real', 'cycleStarts', DAY)
    expect(history.map((h) => [h.oldValue, h.newValue])).toEqual([
      [null, { estimated: true }],
      [{ estimated: true }, { estimated: false }],
      [{ estimated: false }, null],
    ])
  })

  it('removing a start that does not exist adds no history', async () => {
    await removeCycleStart(db, 'real', DAY, T1)
    expect(await getHistory(db, 'real', 'cycleStarts', DAY)).toEqual([])
  })
})

describe('history', () => {
  it('keeps each record’s history separate', async () => {
    await saveRating(db, R, DAY, 'item01', 1, T1)
    await saveRating(db, R, DAY, 'item02', 2, T1)
    await answerAnyBleeding(db, 'real', DAY, false, T1)
    expect(await getHistory(db, 'real', 'ratings', `${R.instrumentId}|${DAY}|item01`)).toHaveLength(1)
    expect(await getHistory(db, 'real', 'ratings', `${R.instrumentId}|${DAY}|item02`)).toHaveLength(1)
    expect(await getHistory(db, 'real', 'bleeding', DAY)).toHaveLength(1)
  })
})
