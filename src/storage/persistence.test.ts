// D46: ask the browser once to keep this app's data, the first time the app
// runs with the real question file loaded, and save the answer in settings.
// Uses the in-memory stand-in database and a made-up browser. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import { readQuestionFile } from '../questions/questionFile.ts'
import type { Questionnaire } from '../questions/types.ts'
import { openTrackerDB, type TrackerDatabase } from './db.ts'
import {
  getPersistenceRecord, requestPersistenceOnce, storeQuestionnaire, unloadQuestionnaire,
} from './settings.ts'

const AT = new Date('2026-12-19T20:00:00.000Z')
let db: TrackerDatabase

function madeUpFile(): Questionnaire {
  const text = JSON.stringify({
    ...placeholderQuestionnaire,
    instrumentId: 'instrument-a',
    mode: 'licensed',
    items: placeholderQuestionnaire.items.map((i, n) => ({ ...i, text: `Made-up question ${n + 1}` })),
  })
  const result = readQuestionFile(text)
  if (!result.ok) throw new Error(result.errors.join(' '))
  return result.questionnaire
}

const browserSaying = (answer: boolean) => ({ persist: vi.fn(async () => answer) })

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())

describe('asking the browser to keep the data (D46)', () => {
  it('never asks while the TEST items are in use', async () => {
    const browser = browserSaying(true)
    expect(await requestPersistenceOnce(db, placeholderQuestionnaire, browser, AT)).toBeNull()
    expect(browser.persist).not.toHaveBeenCalled()
    expect(await getPersistenceRecord(db)).toBeNull()
  })

  it('the first time with the real file, asks once and saves the answer', async () => {
    const browser = browserSaying(true)
    await requestPersistenceOnce(db, madeUpFile(), browser, AT)
    expect(browser.persist).toHaveBeenCalledTimes(1)
    expect(await getPersistenceRecord(db)).toEqual({ result: 'granted', askedAt: '2026-12-19T20:00:00.000Z' })
  })

  it('never asks again, even after a reload', async () => {
    await requestPersistenceOnce(db, madeUpFile(), browserSaying(true), AT)
    db.close()
    db = await openTrackerDB() // like a reload
    const later = browserSaying(false)
    expect(await requestPersistenceOnce(db, madeUpFile(), later, new Date('2026-12-20T08:00:00.000Z'))).toBeNull()
    expect(later.persist).not.toHaveBeenCalled()
    expect((await getPersistenceRecord(db))?.result).toBe('granted') // the first answer is kept
  })

  it('saves "not granted" when the browser says no', async () => {
    await requestPersistenceOnce(db, madeUpFile(), browserSaying(false), AT)
    expect((await getPersistenceRecord(db))?.result).toBe('not granted')
  })

  it('saves "unavailable", without failing, when the browser cannot be asked', async () => {
    await requestPersistenceOnce(db, madeUpFile(), undefined, AT)
    expect((await getPersistenceRecord(db))?.result).toBe('unavailable')
  })

  it('saves "unavailable", without failing, when asking goes wrong', async () => {
    const broken = { persist: vi.fn(async () => { throw new Error('made-up failure') }) }
    await requestPersistenceOnce(db, madeUpFile(), broken, AT)
    expect((await getPersistenceRecord(db))?.result).toBe('unavailable')
  })

  it('unloading and loading the file again does not ask again', async () => {
    const file = madeUpFile()
    await storeQuestionnaire(db, file)
    await requestPersistenceOnce(db, file, browserSaying(true), AT)
    await unloadQuestionnaire(db)
    await storeQuestionnaire(db, file)
    const again = browserSaying(true)
    await requestPersistenceOnce(db, file, again, AT)
    expect(again.persist).not.toHaveBeenCalled()
  })
})
