// The pretend clock for hand tests (D48, D147). Dev only, never in the build.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clockNote, readHandTestOptions, startPretendClock, type HandTestOptions } from './devHandTest.ts'
import { DB_NAME } from './storage/db.ts'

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

beforeEach(() => {
  vi.useFakeTimers({ now: new RealDate(2026, 11, 18, 14, 30) })
})
afterEach(() => {
  vi.useRealTimers()
  globalThis.Date = RealDate
})

describe('the pretend clock', () => {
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
