// D106: is the reminder due, worked out from the database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openTrackerDB, TEST_SCOPE, type RatingValue, type Scope, type TrackerDatabase } from '../storage/db.ts'
import { saveNote } from '../storage/notes.ts'
import { answerAnyBleeding, saveRating } from '../storage/records.ts'
import { recordBackupMade } from '../storage/settings.ts'
import { isBackupReminderDue, lastRealChangeAt } from './reminderDue.ts'

const A: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const MONDAY = '2026-12-21'
const on = (day: number, hour = 21, minute = 0) => new Date(2026, 11, day, hour, minute)
const THURSDAY = on(24)

let db: TrackerDatabase
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
  // Monday: an answer at 20:00, then a backup whose file was made at 20:50 and saved at 21:00.
  await saveRating(db, A, MONDAY, 'item01', 3, on(21, 20))
  await recordBackupMade(db, on(21, 20, 50).toISOString(), on(21))
})
afterEach(() => db.close())

describe('"Done for today", three days after a backup', () => {
  it('is not due if nothing changed', async () => {
    expect(await isBackupReminderDue(db, 'done', THURSDAY)).toBe(false)
  })

  it.each([
    ['added', () => saveRating(db, A, '2026-12-22', 'item02', 1, on(22))],
    ['changed', () => saveRating(db, A, MONDAY, 'item01', 5, on(22))],
    ['cleared', () => saveRating(db, A, MONDAY, 'item01', null, on(22))],
    ['given to a bleeding question', () => answerAnyBleeding(db, 'real', '2026-12-22', false, on(22))],
    ['given after the file was made, before Save was tapped', () => saveRating(db, A, MONDAY, 'item02', 1, on(21, 20, 55))],
  ])('is due if an answer was %s', async (_, change) => {
    await change()
    expect(await isBackupReminderDue(db, 'done', on(23))).toBe(false) // Wednesday
    expect(await isBackupReminderDue(db, 'done', THURSDAY)).toBe(true)
  })

  it('a TEST answer never counts (D6)', async () => {
    await saveRating(db, TEST_SCOPE, '2026-12-22', 'item01', 6, on(22))
    await answerAnyBleeding(db, 'test', '2026-12-22', true, on(22))
    expect(await lastRealChangeAt(db)).toBe(on(21, 20).toISOString())
    expect(await isBackupReminderDue(db, 'done', THURSDAY)).toBe(false)
  })

  it.each([['added', [22]], ['changed', [21, 22]], ['cleared', [21, 0]]])('is due if a note was %s (D255)', async (_, days) => {
    // 0 = cleared on Tuesday.
    for (const day of days) await saveNote(db, 'real', MONDAY, day === 0 ? '' : `Note ${day}.`, on(day || 22, 20), on(day || 22, 20))
    expect(await isBackupReminderDue(db, 'done', THURSDAY)).toBe(true)
  })

  it('a TEST note never counts (D6)', async () => {
    await saveNote(db, 'test', MONDAY, 'Test note.', on(22), on(22))
    expect(await isBackupReminderDue(db, 'done', THURSDAY)).toBe(false)
  })

  it('does not depend on what the answer is', async () => {
    for (const value of [1, 2, 3, 4, 5, 6] as RatingValue[]) {
      await saveRating(db, A, '2026-12-22', 'item02', value, on(22, 20, value))
      expect(await isBackupReminderDue(db, 'done', THURSDAY)).toBe(true)
    }
  })

  it('a new backup hides it again', async () => {
    await saveRating(db, A, '2026-12-22', 'item02', 1, on(22))
    await recordBackupMade(db, on(24, 20).toISOString(), on(24, 20, 1))
    expect(await isBackupReminderDue(db, 'done', on(29))).toBe(false)
  })
})

it('a note alone is something to back up, on both screens (D255)', async () => {
  await db.clear('ratings')
  await db.clear('history')
  await db.clear('settings')
  expect(await isBackupReminderDue(db, 'done', on(22))).toBe(false)
  await saveNote(db, 'real', MONDAY, 'Only a note.', on(22), on(22))
  expect([await isBackupReminderDue(db, 'done', on(22)), await isBackupReminderDue(db, 'home', on(22))]).toEqual([true, true])
})

it('Home has its own rule: 7 days, changes or not', async () => {
  await saveRating(db, A, '2026-12-22', 'item02', 1, on(22))
  expect(await isBackupReminderDue(db, 'home', on(27))).toBe(false)
  expect(await isBackupReminderDue(db, 'home', on(28))).toBe(true)
})
