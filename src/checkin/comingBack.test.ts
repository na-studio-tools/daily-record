// D147: coming back to the app. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { openTrackerDB, TEST_SCOPE } from '../storage/db.ts'
import { saveRating } from '../storage/records.ts'
import { comeBack, type Place, type View } from './comingBack.ts'
import { checkInDay } from './day.ts'
import { loadDayAnswers } from './loadDay.ts'

const evening = new Date(2026, 11, 18, 20) // Friday
const laterThatNight = new Date(2026, 11, 19, 1) // still Friday's check-in
const nextEvening = new Date(2026, 11, 19, 20)
const PAST = '2026-12-16'

const place = (changes: Partial<Place> = {}): Place => ({
  today: checkInDay(evening), pastDay: PAST, view: 'checkin', pastDaysFrom: 'checkin', menuOpen: false, ...changes,
})

describe('coming back on the same check-in day', () => {
  it('leaves an open past day, and every screen, where they were', () => {
    for (const view of ['checkin', 'list', 'help', 'setup', 'backup', 'pastdays', 'about'] as View[]) {
      for (const menuOpen of [false, true]) {
        const before = place({ view, pastDaysFrom: 'list', menuOpen })
        expect(comeBack(before, new Date(2026, 11, 18, 23, 59))).toEqual(before)
      }
    }
  })

  it('after midnight but before 03:00 is the same day: only the line appears', () => {
    const after = comeBack(place(), laterThatNight)
    expect(after.pastDay).toBe(PAST)
    expect(after.today).toEqual({ date: '2026-12-18', afterMidnightNote: '(This check-in is for Friday 18 December.)' })
  })
})

describe('coming back on another check-in day', () => {
  it('closes the past day and opens today', () => {
    expect(comeBack(place(), nextEvening)).toEqual({
      today: { date: '2026-12-19', afterMidnightNote: null }, pastDay: null, view: 'checkin', pastDaysFrom: 'checkin', menuOpen: false,
    })
  })

  it('03:00 is where the day changes', () => {
    expect(comeBack(place(), new Date(2026, 11, 19, 2, 59)).pastDay).toBe(PAST)
    expect(comeBack(place(), new Date(2026, 11, 19, 3)).pastDay).toBeNull()
  })

  it('also when the day is now an earlier one (a flight west, or a changed clock)', () => {
    const after = comeBack(place(), new Date(2026, 11, 16, 20)) // the past day is now today
    expect(after.today.date).toBe(PAST)
    expect(after.pastDay).toBeNull()
  })

  it('an open menu closes and leads to today, whatever it was over (D189)', () => {
    for (const view of ['checkin', 'list', 'setup', 'backup', 'pastdays', 'about'] as View[]) {
      expect(comeBack(place({ view, menuOpen: true }), nextEvening)).toMatchObject({ view: 'checkin', pastDay: null, menuOpen: false })
    }
  })

  it('the other pages stay open, with today underneath', () => {
    for (const view of ['help', 'setup', 'backup', 'pastdays', 'about'] as View[]) {
      const after = comeBack(place({ view }), nextEvening)
      expect(after.view).toBe(view)
      expect(after.pastDay).toBeNull()
    }
  })

  it('"All questions" closes, for a past day and for today', () => {
    expect(comeBack(place({ view: 'list' }), nextEvening).view).toBe('checkin')
    expect(comeBack(place({ view: 'list', pastDay: null }), nextEvening).view).toBe('checkin')
  })

  it('closing "Past days" then leads to today, not to a list', () => {
    expect(comeBack(place({ view: 'pastdays', pastDaysFrom: 'list' }), nextEvening).pastDaysFrom).toBe('checkin')
  })
})

it('a save already in progress goes to the day it was made for', async () => {
  globalThis.indexedDB = new IDBFactory()
  const db = await openTrackerDB()
  const before = place()
  const saving = saveRating(db, TEST_SCOPE, before.pastDay!, 'item01', 4)
  const after = comeBack(before, nextEvening)
  await saving
  expect((await loadDayAnswers(db, TEST_SCOPE, PAST)).ratings).toEqual({ item01: 4 })
  expect((await loadDayAnswers(db, TEST_SCOPE, after.today.date)).ratings).toEqual({})
  db.close()
})
