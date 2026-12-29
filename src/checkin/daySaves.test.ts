// The notes about each day's failed saves, and the box on Home (D195, D253). All data is
// made up. When a note goes is tested in saveState.test.ts.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWriteGate } from '../storage/connection.ts'
import { createStuckWatch, STUCK_AFTER_MS } from '../storage/stuck.ts'
import { createDaySaves, dayToCheck, type DaySaves } from './daySaves.ts'
import { EMPTY_DAY } from './flow.ts'
import { createOpenDay } from './openDay.ts'
import type { PastDay } from './pastDays.ts'

const SET = 'test|placeholder|0'
const TODAY = '2026-12-29'
const PAST = '2026-12-27'
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const recorded = (...dates: string[]): PastDay[] => dates.map((date) => ({ date, status: 'Partly answered' }))
const failOn = (days: DaySaves, date: string, key = 'item01', set = SET) => {
  const saves = days.of(set, date)
  saves.failed(saves.begin(key))
}

// One open day, wired as in CheckIn.tsx: how each save ended is noted under that day.
function openDay(days: DaySaves, date: string, watch: Parameters<typeof createOpenDay>[0]['watch'] = () => () => {}) {
  const day = createOpenDay({ read: async () => EMPTY_DAY, gate: createWriteGate(), watch, cannotRead: () => {} })
  const saves = days.of(SET, date)
  const onScreen = vi.fn()
  return {
    day, onScreen,
    save(key: string, write: () => Promise<unknown>) {
      const mine = saves.begin(key)
      return day.saveAnswer(write, {
        ended: (worked) => (worked ? saves.worked(mine) : saves.failed(mine)),
        saved: onScreen, failed: onScreen, stored: onScreen,
      })
    },
  }
}

describe('a past day whose save fails', () => {
  it('after the day has closed: it is noted, and nothing on screen is told', async () => {
    const days = createDaySaves()
    const { day, onScreen, save } = openDay(days, PAST)
    let fail = () => {}
    const saving = save('item03', () => new Promise((_, reject) => { fail = () => reject(new Error('made-up failure')) }))
    day.close()
    expect(days.isSavingPastDay(SET, TODAY)).toBe(true) // Home waits for it
    expect(days.failedDays(SET, TODAY)).toEqual([])
    fail()
    await saving
    expect(days.isSavingPastDay(SET, TODAY)).toBe(false)
    expect(days.failedDays(SET, TODAY)).toEqual([PAST])
    expect(onScreen).not.toHaveBeenCalled()
  })

  it('while it is still open: the note stays after it closes', async () => {
    const days = createDaySaves()
    const { day, save } = openDay(days, PAST)
    await save('item03', () => Promise.reject(new Error('made-up failure')))
    day.close()
    expect(days.failedDays(SET, TODAY)).toEqual([PAST])
  })

  it('a save that works after the day has closed leaves no note', async () => {
    const days = createDaySaves()
    const { day, save } = openDay(days, PAST)
    const saving = save('item03', settle)
    day.close()
    await saving
    expect(days.failedDays(SET, TODAY)).toEqual([])
  })

  it('opened again, the day has the same notes, so they lead to the question; opening that takes the day out', () => {
    const days = createDaySaves()
    failOn(days, PAST, 'item05')
    failOn(days, PAST, 'item02')
    const again = days.of(SET, PAST)
    expect(again.toCheck(['anyBleeding', 'item02', 'item05'])).toEqual(['item02', 'item05'])
    again.opened('item02')
    expect(days.failedDays(SET, TODAY)).toEqual([PAST]) // the other one is left
    again.opened('item05')
    expect(days.failedDays(SET, TODAY)).toEqual([])
  })

  it('or a newer save for that question that has worked', () => {
    const days = createDaySaves()
    failOn(days, PAST)
    const saves = days.of(SET, PAST)
    const again = saves.begin('item01')
    expect(days.failedDays(SET, TODAY)).toEqual([PAST])
    saves.worked(again)
    expect(days.failedDays(SET, TODAY)).toEqual([])
  })
})

it("today's failed save is never in the box, until a new check-in day starts (D253)", () => {
  const days = createDaySaves()
  failOn(days, TODAY)
  days.of(SET, TODAY).begin('item02') // still running
  expect(days.failedDays(SET, TODAY)).toEqual([])
  expect(days.isSavingPastDay(SET, TODAY)).toBe(false)
  expect(days.failedDays(SET, '2026-12-30')).toEqual([TODAY])
  expect(days.isSavingPastDay(SET, '2026-12-30')).toBe(true)
})

describe('notes never mix', () => {
  it('between days', () => {
    const days = createDaySaves()
    failOn(days, PAST)
    expect(days.of(SET, '2026-12-26').notSaved()).toEqual([])
    days.of(SET, '2026-12-26').opened('item01')
    expect(days.failedDays(SET, TODAY)).toEqual([PAST])
  })

  it('between test and real answers (D6), even on the same day', () => {
    const days = createDaySaves()
    const REAL = 'real|instrument-a|0'
    failOn(days, PAST, 'item01', SET)
    days.of(REAL, PAST)
    expect(days.failedDays(REAL, TODAY)).toEqual([])
    expect(days.of(REAL, PAST).notSaved()).toEqual([])
    failOn(days, '2026-12-20', 'anyBleeding', REAL)
    expect(days.failedDays(SET, TODAY)).toEqual([PAST])
    expect(days.failedDays(REAL, TODAY)).toEqual(['2026-12-20'])
  })

  it('with those from before a restore, or before a question file was loaded or unloaded', () => {
    const days = createDaySaves()
    failOn(days, PAST, 'item01', 'real|instrument-a|0')
    expect(days.of('real|instrument-a|1', PAST).notSaved()).toEqual([])
    expect(days.failedDays('real|instrument-a|1', TODAY)).toEqual([])
  })
})

describe('which day the box names', () => {
  it('the newest one, then the next', () => {
    const days = createDaySaves()
    for (const date of ['2026-12-20', PAST, '2026-12-22']) failOn(days, date)
    const all = recorded('2026-12-20', '2026-12-22', PAST, TODAY)
    expect(dayToCheck(days.failedDays(SET, TODAY), all, TODAY)).toBe(PAST)
    days.of(SET, PAST).opened('item01')
    expect(dayToCheck(days.failedDays(SET, TODAY), all, TODAY)).toBe('2026-12-22')
  })

  it('only a day that can be opened (D96). With none, there is no box', () => {
    expect(dayToCheck([PAST, '2026-12-22'], recorded('2026-12-22', TODAY), TODAY)).toBe('2026-12-22')
    expect(dayToCheck([PAST], recorded(TODAY), TODAY)).toBeNull()
    expect(dayToCheck([PAST], [], TODAY)).toBeNull()
    expect(dayToCheck([], recorded(PAST), TODAY)).toBeNull()
    expect(dayToCheck([TODAY], recorded(PAST, TODAY), TODAY)).toBeNull()
  })
})

describe('a past day\'s save that never finishes (D147)', () => {
  afterEach(() => vi.useRealTimers())

  it('sets off the 5 second alarm although its day has closed, so Home never waits for ever', () => {
    vi.useFakeTimers()
    const alarm = vi.fn()
    const page = { visibilityState: 'visible', addEventListener: () => {} } as unknown as Document
    const watch = createStuckWatch(page, createWriteGate(), alarm)
    const days = createDaySaves()
    const { day, save } = openDay(days, PAST, watch)
    void save('item01', () => new Promise(() => {}))
    day.close() // the person goes Home
    vi.advanceTimersByTime(STUCK_AFTER_MS - 1)
    expect(days.isSavingPastDay(SET, TODAY)).toBe(true)
    expect(alarm).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(alarm).toHaveBeenCalledTimes(1) // app.tsx shows the reload screen in place of Home
  })
})
