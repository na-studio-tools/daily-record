// D52: answer buttons ignore taps for 400 ms after a check-in screen opens.
// Uses a made-up clock and the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openTrackerDB, TEST_SCOPE, type TrackerDatabase } from '../storage/db.ts'
import { getBleeding, saveRating, answerAnyBleeding } from '../storage/records.ts'
import { loadDayAnswers } from './loadDay.ts'
import { ANSWER_TAP_GUARD_MS, createTapGuard } from './tapGuard.ts'

const TODAY = '2026-12-19'
let db: TrackerDatabase
let clock = 0
const now = () => clock

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
  clock = 1000
})
afterEach(() => db.close())

describe('answer taps right after a screen opens (D52)', () => {
  it('the window is 400 ms', () => {
    expect(ANSWER_TAP_GUARD_MS).toBe(400)
  })

  it('a tap inside the window does not save', async () => {
    const guard = createTapGuard(now)
    guard.screenOpened()
    clock += 150 // the second tap of a double-tap
    let saving: Promise<unknown> | undefined
    const accepted = guard.answer(() => { saving = saveRating(db, TEST_SCOPE, TODAY, 'item01', 3) })

    expect(accepted).toBe(false)
    expect(saving).toBeUndefined()
    expect((await loadDayAnswers(db, TEST_SCOPE, TODAY)).ratings).toEqual({})
    expect(await db.count('history')).toBe(0)
  })

  it('a bleeding answer inside the window does not save either', async () => {
    const guard = createTapGuard(now)
    guard.screenOpened()
    clock += 399
    let saving: Promise<unknown> | undefined
    guard.answer(() => { saving = answerAnyBleeding(db, 'test', TODAY, true) })
    expect(saving).toBeUndefined()
    expect(await getBleeding(db, 'test', TODAY)).toBeUndefined()
  })

  it('a tap after the window saves', async () => {
    const guard = createTapGuard(now)
    guard.screenOpened()
    clock += 400
    let saving: Promise<unknown> | undefined
    const accepted = guard.answer(() => { saving = saveRating(db, TEST_SCOPE, TODAY, 'item01', 3) })

    expect(accepted).toBe(true)
    await saving
    expect((await loadDayAnswers(db, TEST_SCOPE, TODAY)).ratings).toEqual({ item01: 3 })
  })

  it('opening the next screen starts the window again', () => {
    const guard = createTapGuard(now)
    guard.screenOpened()
    clock += 2000
    expect(guard.answer(() => {})).toBe(true)
    guard.screenOpened() // e.g. Next
    clock += 100
    expect(guard.answer(() => {})).toBe(false)
  })

  it('changing an answer on the same screen is not slowed down', () => {
    const guard = createTapGuard(now)
    guard.screenOpened()
    clock += 500
    expect(guard.answer(() => {})).toBe(true)
    clock += 50 // a quick second tap on the same screen, e.g. to clear it
    expect(guard.answer(() => {})).toBe(true)
  })
})
