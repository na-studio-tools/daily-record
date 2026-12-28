// What Home reads, from the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import type { Questionnaire } from '../questions/types.ts'
import { openTrackerDB, TEST_SCOPE, type Scope, type TrackerDatabase } from '../storage/db.ts'
import { answerAnyBleeding, saveRating } from '../storage/records.ts'
import { loadHome } from './loadHome.ts'

const REAL: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const q: Questionnaire = { ...placeholderQuestionnaire, mode: 'licensed', instrumentId: 'instrument-a' }
const TODAY = '2026-12-23'

let db: TrackerDatabase
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())
const load = (today = TODAY) => loadHome(db, q, REAL, today)

describe("today's status", () => {
  it('no records, one answer today, and that answer cleared', async () => {
    expect((await load()).todayStatus).toBe('Not recorded')
    await saveRating(db, REAL, TODAY, 'item01', 5)
    expect((await load()).todayStatus).toBe('Partly answered')
    await saveRating(db, REAL, TODAY, 'item01', null)
    expect((await load()).todayStatus).toBe('Not recorded')
  })

  it('all answered', async () => {
    for (const item of q.items) await saveRating(db, REAL, TODAY, item.id, 1)
    expect((await load()).todayStatus).toBe('Partly answered')
    await answerAnyBleeding(db, 'real', TODAY, false)
    expect((await load()).todayStatus).toBe('All answered')
  })
})

describe('missed days', () => {
  it.each([['2026-12-20', false], ['2026-12-19', true]])('last recorded on %s: after a gap is %s', async (last, afterGap) => {
    await saveRating(db, REAL, last, 'item01', 5)
    expect((await load()).afterGap).toBe(afterGap)
  })
})

it('test and real answers never mix (D6)', async () => {
  await saveRating(db, TEST_SCOPE, '2026-12-01', 'item01', 6)
  await saveRating(db, TEST_SCOPE, TODAY, 'item01', 6)
  await answerAnyBleeding(db, 'test', TODAY, true)
  expect(await load()).toMatchObject({ todayStatus: 'Not recorded', afterGap: false })
  const test = await loadHome(db, placeholderQuestionnaire, TEST_SCOPE, TODAY)
  expect(test).toMatchObject({ todayStatus: 'Partly answered', afterGap: true })
})

it('nothing it returns is a rating, only how much was answered (hard rule 4)', async () => {
  await saveRating(db, REAL, '2026-12-22', 'item01', 5)
  expect(JSON.stringify(await load())).not.toMatch(/item\d|ratings|"value"/)
})
