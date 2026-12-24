// D52: answer buttons ignore taps for 400 ms after a check-in screen opens.
// D108: a very fast second tap on the answer just chosen does nothing.
// Uses a made-up clock and the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openTrackerDB, TEST_SCOPE, type TrackerDatabase } from '../storage/db.ts'
import { answerAnyBleeding, answerBleedingKind, answerPeriodStart, getBleeding, saveRating } from '../storage/records.ts'
import { loadDayAnswers } from './loadDay.ts'
import { ANSWER_TAP_GUARD_MS, createRepeatTapRule, createTapGuard, REPEAT_TAP_MS } from './tapGuard.ts'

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
    clock += 50 // a quick second tap on the same screen, e.g. to change it
    expect(guard.answer(() => {})).toBe(true)
  })
})

// One question on screen, wired up the way CheckIn does it: the answer shows at
// once, then it is saved; if the save fails, what is really saved is shown again.
function question<T>(rule: ReturnType<typeof createRepeatTapRule>, name: string, write: (next: T | null) => Promise<unknown>) {
  const q = {
    shown: null as T | null,
    saves: 0,
    async tapAt(ms: number, tapped: T): Promise<boolean> {
      clock = 1000 + ms
      const before = q.shown
      let saving: Promise<unknown> | undefined
      const accepted = rule.tap(name, q.shown, tapped, (next) => {
        q.saves += 1
        q.shown = next
        saving = write(next).catch(() => { q.shown = before })
      })
      await saving
      return accepted
    },
  }
  return q
}

describe('a very fast second tap on the answer just chosen (D108)', () => {
  const rating = (rule = createRepeatTapRule(now), item = 'item01') =>
    question<1 | 2 | 3 | 4 | 5 | 6>(rule, item, (next) => saveRating(db, TEST_SCOPE, TODAY, item, next))
  const savedRatings = async () => (await loadDayAnswers(db, TEST_SCOPE, TODAY)).ratings

  it('the window is 400 ms', () => {
    expect(REPEAT_TAP_MS).toBe(400)
  })

  it('does nothing: the answer stays, with no second save and no history', async () => {
    const q = rating()
    expect(await q.tapAt(0, 3)).toBe(true)
    const record = await db.getAll('ratings')
    expect(await q.tapAt(150, 3)).toBe(false)

    expect(q.shown).toBe(3)
    expect(q.saves).toBe(1)
    expect(await db.getAll('ratings')).toEqual(record) // save times too
    expect(await db.count('history')).toBe(1)
  })

  it('is ignored at 399 ms and clears the answer at 400 ms', async () => {
    const early = rating()
    await early.tapAt(0, 3)
    expect(await early.tapAt(399, 3)).toBe(false)
    expect(await savedRatings()).toEqual({ item01: 3 })

    const later = rating(createRepeatTapRule(now), 'item02')
    await later.tapAt(0, 3)
    expect(await later.tapAt(400, 3)).toBe(true)
    expect(await savedRatings()).toEqual({ item01: 3, item02: null })
  })

  it('an ignored tap does not restart the time', async () => {
    const q = rating()
    await q.tapAt(0, 3)
    expect(await q.tapAt(300, 3)).toBe(false)
    expect(await q.tapAt(450, 3)).toBe(true) // only 150 ms after the ignored tap
    expect(await savedRatings()).toEqual({ item01: null })
  })

  it('a fast tap on a different answer changes the answer, and starts its own time', async () => {
    const q = rating()
    await q.tapAt(0, 3)
    expect(await q.tapAt(150, 5)).toBe(true)
    expect(await savedRatings()).toEqual({ item01: 5 })
    expect(await q.tapAt(500, 5)).toBe(false) // 350 ms after choosing 5
    expect(await savedRatings()).toEqual({ item01: 5 })
  })

  it('still saves if the first save failed and the answer went back to empty', async () => {
    let fail = true
    const q = question<1 | 2 | 3>(createRepeatTapRule(now), 'item01', (next) =>
      fail ? Promise.reject(new Error('made-up failure')) : saveRating(db, TEST_SCOPE, TODAY, 'item01', next))
    await q.tapAt(0, 3)
    expect(q.shown).toBeNull()
    fail = false
    expect(await q.tapAt(150, 3)).toBe(true)
    expect(await savedRatings()).toEqual({ item01: 3 })
  })

  it('two quick taps on an answer chosen earlier clear it, then choose it again; a third does nothing', async () => {
    const q = rating()
    await q.tapAt(0, 3)
    expect(await q.tapAt(5000, 3)).toBe(true)
    expect(await savedRatings()).toEqual({ item01: null })
    expect(await q.tapAt(5150, 3)).toBe(true)
    expect(await savedRatings()).toEqual({ item01: 3 })
    expect(await q.tapAt(5300, 3)).toBe(false)
    expect(await savedRatings()).toEqual({ item01: 3 })
  })

  it('an answer saved before the screen opened clears on the first tap', async () => {
    const q = rating()
    q.shown = 3 // e.g. after a reload: no tap has chosen it here
    expect(await q.tapAt(0, 3)).toBe(true)
    expect(q.shown).toBeNull()
  })

  it('works the same on all three bleeding questions', async () => {
    const rule = createRepeatTapRule(now)
    const any = question<boolean>(rule, 'anyBleeding', (next) => answerAnyBleeding(db, 'test', TODAY, next))
    const kind = question<'spotting' | 'bleeding'>(rule, 'bleedingKind', (next) => answerBleedingKind(db, 'test', TODAY, next))
    const start = question<boolean>(rule, 'periodStart', (next) => answerPeriodStart(db, 'test', TODAY, next))

    await any.tapAt(0, true)
    expect(await any.tapAt(150, true)).toBe(false)
    await kind.tapAt(1000, 'spotting')
    expect(await kind.tapAt(1150, 'spotting')).toBe(false)
    await start.tapAt(2000, true)
    expect(await start.tapAt(2150, true)).toBe(false)
    expect(await getBleeding(db, 'test', TODAY)).toMatchObject({ anyBleeding: true, value: 'spotting', periodStart: true })
    expect(await db.count('cycleStarts')).toBe(1) // the period start is kept

    expect(await start.tapAt(2400, true)).toBe(true) // a later tap clears it
    expect(await db.count('cycleStarts')).toBe(0)
  })

  it('a "No" is an answer like any other', async () => {
    const q = question<boolean>(createRepeatTapRule(now), 'anyBleeding', (next) => answerAnyBleeding(db, 'test', TODAY, next))
    await q.tapAt(0, false)
    expect(await q.tapAt(150, false)).toBe(false)
    expect((await getBleeding(db, 'test', TODAY))?.anyBleeding).toBe(false)
  })

  it('choosing "Yes" on one question never blocks clearing "Yes" on another', async () => {
    const rule = createRepeatTapRule(now)
    const first = question<boolean>(rule, 'anyBleeding', async () => {})
    const other = question<boolean>(rule, 'periodStart', async () => {})
    other.shown = true // chosen earlier
    await first.tapAt(0, true)
    expect(await other.tapAt(150, true)).toBe(true)
    expect(other.shown).toBeNull()
  })
})
