// Loading, keeping and unloading the question file on the device.
// Uses the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import { readQuestionFile } from '../questions/questionFile.ts'
import type { Questionnaire } from '../questions/types.ts'
import { loadDayAnswers } from '../checkin/loadDay.ts'
import { openTrackerDB, type TrackerDatabase } from './db.ts'
import { saveRating } from './records.ts'
import { scopeFor, showsTestBanner } from './scope.ts'
import { getStoredQuestionnaire, storeQuestionnaire, unloadQuestionnaire } from './settings.ts'

const DAY = '2026-12-18'
let db: TrackerDatabase

function madeUpFile(instrumentId = 'instrument-a'): Questionnaire {
  const text = JSON.stringify({
    ...placeholderQuestionnaire,
    instrumentId,
    mode: 'licensed',
    items: placeholderQuestionnaire.items.map((i, n) => ({ ...i, text: `Made-up question ${n + 1}` })),
  })
  const result = readQuestionFile(text)
  if (!result.ok) throw new Error(result.errors.join(' '))
  return result.questionnaire
}

// What the app does on opening: the stored file if there is one, else the TEST items.
async function activeQuestionnaire(): Promise<Questionnaire> {
  return (await getStoredQuestionnaire(db))?.questionnaire ?? placeholderQuestionnaire
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())

describe('loading the question file', () => {
  it('with nothing loaded, the TEST items are used and the banner shows', async () => {
    expect(await getStoredQuestionnaire(db)).toBeNull()
    expect(showsTestBanner(await activeQuestionnaire())).toBe(true)
  })

  it('a valid file loads and is still there after a reload; the banner goes', async () => {
    const file = madeUpFile()
    await storeQuestionnaire(db, file, new Date('2026-12-18T21:00:00.000Z'))
    db.close()
    db = await openTrackerDB() // like a reload
    const stored = await getStoredQuestionnaire(db)
    expect(stored).toEqual({ questionnaire: file, loadedAt: '2026-12-18T21:00:00.000Z' })
    expect(showsTestBanner(await activeQuestionnaire())).toBe(false)
  })

  it('an invalid file is refused and nothing is stored', async () => {
    const result = readQuestionFile('{ "mode": "licensed", "items": [] }')
    expect(result.ok).toBe(false)
    expect(await getStoredQuestionnaire(db)).toBeNull()
    expect(showsTestBanner(await activeQuestionnaire())).toBe(true)
  })

  it('refuses to store the TEST items as if they were a real file', async () => {
    await expect(storeQuestionnaire(db, placeholderQuestionnaire)).rejects.toThrow()
  })

  it('if what is stored no longer passes the checks, falls back to the TEST items', async () => {
    await db.put('settings', { key: 'questionnaire', value: { questionnaire: { mode: 'licensed', items: [] }, loadedAt: 'x' } })
    expect(await getStoredQuestionnaire(db)).toBeNull()
    expect(showsTestBanner(await activeQuestionnaire())).toBe(true)
  })

  it('after loading, the real check-in starts clean even if test answers exist (D6)', async () => {
    await saveRating(db, scopeFor(placeholderQuestionnaire), DAY, 'item01', 4)
    await storeQuestionnaire(db, madeUpFile())
    const answers = await loadDayAnswers(db, scopeFor(await activeQuestionnaire()), DAY)
    expect(answers.ratings).toEqual({})
  })

  it('warns when a file with a different instrumentId replaces an earlier one', async () => {
    expect((await storeQuestionnaire(db, madeUpFile('instrument-a'))).previousDifferentId).toBeNull()
    expect((await storeQuestionnaire(db, madeUpFile('instrument-a'))).previousDifferentId).toBeNull()
    expect((await storeQuestionnaire(db, madeUpFile('instrument-b'))).previousDifferentId).toBe('instrument-a')
  })
})

describe('unloading the question file', () => {
  it('goes back to the TEST items and deletes no answers', async () => {
    const file = madeUpFile()
    await storeQuestionnaire(db, file)
    await saveRating(db, scopeFor(file), DAY, 'item02', 5)
    await saveRating(db, scopeFor(placeholderQuestionnaire), DAY, 'item03', 1)

    await unloadQuestionnaire(db)
    expect(await getStoredQuestionnaire(db)).toBeNull()
    expect(showsTestBanner(await activeQuestionnaire())).toBe(true)

    // Both sets of answers are still saved.
    expect((await loadDayAnswers(db, scopeFor(file), DAY)).ratings).toEqual({ item02: 5 })
    expect((await loadDayAnswers(db, scopeFor(placeholderQuestionnaire), DAY)).ratings).toEqual({ item03: 1 })

    // Loading the same file again brings the real answers back.
    await storeQuestionnaire(db, file)
    expect((await loadDayAnswers(db, scopeFor(await activeQuestionnaire()), DAY)).ratings).toEqual({ item02: 5 })
  })
})
