// The pretend clock and pretend trouble for hand tests (D48, D147). Dev only, never in the build.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDayAnswers } from './checkin/loadDay.ts'
import { clockNote, readHandTestOptions, startPretendClock, withTrouble, type HandTestOptions } from './devHandTest.ts'
import { DB_NAME, openTrackerDB, TEST_SCOPE, type TrackerDatabase } from './storage/db.ts'
import { saveRating } from './storage/records.ts'

const RealDate = globalThis.Date

// A stand-in for the page: only what "coming back" needs.
function madeUpPage() {
  const listeners: (() => void)[] = []
  const page = { visibilityState: 'visible', addEventListener: (_: string, run: () => void) => listeners.push(run) }
  const become = (state: string) => {
    page.visibilityState = state
    for (const run of listeners) run()
  }
  return { page: page as unknown as Document, leave: () => become('hidden'), comeBack: () => become('visible'), listeners }
}

const options = (search: string) => readHandTestOptions(search) as HandTestOptions

describe('the pretend clock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new RealDate(2026, 11, 18, 14, 30) })
  })
  afterEach(() => {
    vi.useRealTimers()
    globalThis.Date = RealDate
  })

  it('starts at the time given, and moves on only when you come back', () => {
    const { page, leave, comeBack } = madeUpPage()
    startPretendClock(options('?handtest=a1&clock=2200&away=3'), page)
    expect(new Date()).toEqual(new RealDate(2026, 11, 18, 22))
    leave()
    expect(new Date().getHours()).toBe(22)
    comeBack()
    expect(new Date()).toEqual(new RealDate(2026, 11, 19, 1))
    expect(Date.now()).toBe(new RealDate(2026, 11, 19, 1).getTime())
    expect(new Date(2026, 0, 2).getDate()).toBe(2) // a date that is given stays as given
  })

  it('leaves the clock alone without the switches, or with ones it does not understand', () => {
    for (const search of ['?handtest=a1', '?handtest=a1&clock=2560&away=0', '?handtest=a1&clock=9&away=x']) {
      const { page, listeners } = madeUpPage()
      const before = globalThis.Date
      startPretendClock(options(search), page)
      expect(globalThis.Date).toBe(before)
      expect(listeners).toHaveLength(0)
      expect(clockNote(options(search))).toBe('')
    }
  })

  it('refuses any database that is not for hand tests', () => {
    const real = { ...options('?handtest=a1&clock=2200'), dbName: DB_NAME }
    expect(() => startPretendClock(real, madeUpPage().page)).toThrow('Only for a hand test database.')
  })
})

describe('pretend trouble: two good saves, then', () => {
  const DAY = '2026-12-18'
  // How a promise ends within a moment.
  const ending = (work: Promise<unknown>) =>
    Promise.race([work.then(() => 'done', () => 'failed'), new Promise((resolve) => setTimeout(() => resolve('stuck'), 50))])

  async function afterTwoSaves(trouble: string) {
    globalThis.indexedDB = new IDBFactory()
    const chosen = options(`?handtest=c1&${trouble}`)
    const db = withTrouble(await openTrackerDB(chosen.dbName), chosen)
    await saveRating(db, TEST_SCOPE, DAY, 'item01', 1)
    await saveRating(db, TEST_SCOPE, DAY, 'item02', 2)
    const save = await ending(saveRating(db, TEST_SCOPE, DAY, 'item03', 3))
    return { save, read: await ending(loadDayAnswers(db, TEST_SCOPE, DAY)), db }
  }

  it.each([
    ['stuck', 'stuck', 'stuck'],
    ['failing', 'failed', 'done'],
    ['broken', 'failed', 'failed'],
  ])('%s: a save is %s, a read is %s', async (trouble, save, read) => {
    expect(await afterTwoSaves(trouble)).toMatchObject({ save, read })
  })

  it('refuses any database that is not for hand tests, and is off without a switch', () => {
    const db = {} as TrackerDatabase
    expect(() => withTrouble(db, { ...options('?handtest=c1&stuck'), dbName: DB_NAME })).toThrow('Only for a hand test database.')
    expect(withTrouble(db, options('?handtest=c1'))).toBe(db)
  })
})
