// Moving around the app, and coming back to it (D147, D190, D194). All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { openTrackerDB, TEST_SCOPE } from '../storage/db.ts'
import { saveRating } from '../storage/records.ts'
import {
  answersReplaced, appOpened, changeAnAnswer, comeBack, goBack, goHome, openNote, openNoteFromHome, openPage, openPastDay, openToday,
  type Page, type Place, type View,
} from './comingBack.ts'
import { checkInDay } from './day.ts'
import { loadDayAnswers } from './loadDay.ts'

const evening = new Date(2026, 11, 18, 20) // Friday
const laterThatNight = new Date(2026, 11, 19, 1) // still Friday's check-in
const nextEvening = new Date(2026, 11, 19, 20)
const PAST = '2026-12-16'
const ALL: View[] = ['home', 'checkin', 'list', 'note', 'help', 'setup', 'backup', 'pastdays', 'dailyreminder', 'customise', 'look', 'about']
const MENU_PAGES: Page[] = ['setup', 'backup', 'pastdays', 'dailyreminder', 'customise', 'about']

const place = (changes: Partial<Place> = {}): Place => ({ ...appOpened(evening), view: 'checkin', pastDay: PAST, ...changes })
const back = (from: Place) => goBack(from, evening)

it('the app opens on Home, for today', () => {
  expect(appOpened(laterThatNight)).toMatchObject({
    view: 'home', pastDay: null, today: { date: '2026-12-18', afterMidnightNote: '(This check-in is for Friday 18 December.)' },
  })
})

describe('"Home"', () => {
  it('closes a past day and the menu, from anywhere, and works out today again', () => {
    for (const view of ALL) {
      expect(goHome(place({ view, menuOpen: true }), nextEvening)).toMatchObject({
        view: 'home', pastDay: null, menuOpen: false, underneath: 'home', today: { date: '2026-12-19' },
      })
    }
  })
})

describe('"Back" (D190)', () => {
  it('from each page of the menu: to Home, the question, the list or the past day it was opened from', () => {
    for (const page of MENU_PAGES) {
      for (const view of ['home', 'checkin', 'list'] as View[]) {
        for (const pastDay of view === 'home' ? [null] : [null, PAST]) {
          const from = place({ view, pastDay, menuOpen: true })
          expect(openPage(from, page)).toMatchObject({ view: page, pastDay, menuOpen: false })
          expect(back(openPage(from, page))).toMatchObject({ view, pastDay })
        }
      }
    }
  })

  it('from one page of the menu opened over another: to the same place underneath', () => {
    const setup = openPage(openPage(place({ view: 'list' }), 'backup'), 'setup')
    expect(back(setup)).toMatchObject({ view: 'list', pastDay: PAST })
  })

  it('from "Get help now": to exactly where it was opened, a page of the menu included', () => {
    for (const view of ALL.filter((v) => v !== 'help')) {
      const from = place({ view, pastDay: view === 'home' ? null : PAST })
      expect(back(openPage(from, 'help'))).toMatchObject({ view, pastDay: from.pastDay })
    }
    // And from there, still to the place underneath.
    const about = openPage(place({ view: 'list' }), 'about')
    expect(back(back(openPage(about, 'help'))).view).toBe('list')
  })

  it('the TEST banner on the help page: "Question file" goes back to what was under the help page', () => {
    for (const view of ['home', 'checkin', 'list'] as View[]) {
      expect(back(openPage(openPage(place({ view, pastDay: null }), 'help'), 'setup')).view).toBe(view)
    }
    const overAbout = openPage(openPage(openPage(place({ view: 'list' }), 'about'), 'help'), 'setup')
    expect(back(overAbout).view).toBe('list')
  })

  it('"Look and feel" goes back to Customise, and Customise to where it was opened from (D199)', () => {
    for (const view of ['home', 'checkin', 'list'] as View[]) {
      const look = openPage(openPage(place({ view, pastDay: view === 'home' ? null : PAST }), 'customise'), 'look')
      expect(back(look).view).toBe('customise')
      expect(back(back(look)).view).toBe(view)
      // Also after "Get help now" from there, and on another day.
      expect(back(openPage(look, 'help')).view).toBe('look')
      expect(back(back(back(openPage(look, 'help')))).view).toBe(view)
      expect(back(back(comeBack(look, nextEvening))).view).toBe('home')
    }
  })

  it('choosing the page that is already open just closes the menu', () => {
    const list = openPage(place({ view: 'list' }), 'pastdays')
    expect(openPage({ ...list, menuOpen: true }, 'pastdays')).toEqual(list)
  })
})

describe('"All questions"', () => {
  it('from "Change an answer" closes back to Home, not to a question (D193)', () => {
    const list = changeAnAnswer(appOpened(evening))
    expect(list).toMatchObject({ view: 'list', pastDay: null })
    expect(back(list).view).toBe('home')
    // Also after looking at the help page or a page of the menu meanwhile.
    expect(back(back(openPage(list, 'help'))).view).toBe('home')
    expect(back(back(openPage(list, 'about'))).view).toBe('home')
  })

  it('of a past day: opened from Home it closes to Home, from "Past days" to that day (D194)', () => {
    const fromHome = { ...openPastDay(appOpened(evening), PAST, evening), view: 'list' as const }
    expect(back(fromHome)).toMatchObject({ view: 'home', pastDay: null })
    const page = openPage(appOpened(evening), 'pastdays')
    const fromList = { ...openPastDay(page, PAST, evening), view: 'list' as const }
    expect(back(fromList)).toMatchObject({ view: 'checkin', pastDay: PAST })
  })
})

it('opening a day also notes the check-in day it is opened on (D147)', () => {
  expect(openPastDay(appOpened(evening), PAST, nextEvening)).toMatchObject({ pastDay: PAST, view: 'checkin', today: { date: '2026-12-19' } })
  expect(openToday(place())).toMatchObject({ pastDay: null, view: 'checkin' })
})

it('another question file, or a restore, closes a past day, and "Back" leads to Home (D103, D194)', () => {
  for (const page of ['setup', 'backup'] as Page[]) {
    const after = answersReplaced(openPage(place({ view: 'list' }), page), evening)
    expect(after).toMatchObject({ view: page, pastDay: null })
    expect(back(after).view).toBe('home')
  }
})

describe('coming back on the same check-in day', () => {
  it('leaves an open past day, and every screen, where they were', () => {
    for (const view of ALL) {
      for (const menuOpen of [false, true]) {
        const before = place({ view, underneath: 'list', helpFrom: 'backup', listFrom: 'home', menuOpen })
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
  it('closes the past day and opens Home for the new day', () => {
    for (const view of ['home', 'checkin', 'list'] as View[]) {
      expect(comeBack(place({ view, underneath: 'list', listFrom: 'home' }), nextEvening)).toEqual({
        today: { date: '2026-12-19', afterMidnightNote: null }, pastDay: null, view: 'home',
        underneath: 'home', helpFrom: 'home', listFrom: 'checkin', noteFrom: 'checkin', menuOpen: false,
      })
    }
  })

  it('03:00 is where the day changes', () => {
    expect(comeBack(place(), new Date(2026, 11, 19, 2, 59)).pastDay).toBe(PAST)
    expect(comeBack(place(), new Date(2026, 11, 19, 3))).toMatchObject({ pastDay: null, view: 'home' })
  })

  it('also when the day is now an earlier one (a flight west, or a changed clock)', () => {
    const after = comeBack(place(), new Date(2026, 11, 16, 20)) // the past day is now today
    expect(after.today.date).toBe(PAST)
    expect(after.pastDay).toBeNull()
  })

  it('an open menu closes and leads to Home, whatever it was over (D189)', () => {
    for (const view of ALL.filter((v) => v !== 'help')) {
      expect(comeBack(place({ view, menuOpen: true }), nextEvening)).toMatchObject({ view: 'home', pastDay: null, menuOpen: false })
    }
  })

  it('help and the other pages stay open, with Home underneath', () => {
    for (const view of ['help', ...MENU_PAGES] as Page[]) {
      const after = comeBack(openPage(place({ view: 'list' }), view), nextEvening)
      expect(after).toMatchObject({ view, pastDay: null })
      expect(goBack(after, nextEvening).view).toBe('home')
    }
  })

  it('help over a page of the menu still goes back to that page, then to Home', () => {
    const page = goBack(comeBack(openPage(openPage(place(), 'backup'), 'help'), nextEvening), nextEvening)
    expect(page.view).toBe('backup')
    expect(goBack(page, nextEvening).view).toBe('home')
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
  expect((await loadDayAnswers(db, TEST_SCOPE, checkInDay(nextEvening).date)).ratings).toEqual({})
  expect(after.pastDay).toBeNull()
  db.close()
})

describe("the day's note (D255)", () => {
  it('"Done" goes back to the question of the same day, today or a past day', () => {
    for (const pastDay of [null, PAST]) {
      const note = openNote(place({ pastDay }))
      expect(note).toMatchObject({ view: 'note', pastDay })
      expect(back(note)).toMatchObject({ view: 'checkin', pastDay })
    }
  })

  it('"Get help now" and the pages in the menu go back to the note, and then on to the same question', () => {
    for (const page of ['help', ...MENU_PAGES] as Page[]) {
      const again = back(openPage(openNote(place()), page))
      expect(again).toMatchObject({ view: 'note', pastDay: PAST })
      expect(back(again)).toMatchObject({ view: 'checkin', pastDay: PAST })
    }
  })

  it('opened from the box on Home, of today or a past day: "Done" goes back to Home, also after help', () => {
    const home = place({ view: 'home', pastDay: null })
    expect(openNoteFromHome(home, '2026-12-18', evening)).toMatchObject({ view: 'note', pastDay: null, noteFrom: 'home' })
    const past = openNoteFromHome(home, PAST, evening)
    expect(past).toMatchObject({ view: 'note', pastDay: PAST, noteFrom: 'home' })
    expect(back(back(openPage(past, 'help')))).toMatchObject({ view: 'home', pastDay: null, noteFrom: 'checkin' })
  })

  it('if the check-in day has changed since Home was drawn, the note stays with its own day', () => {
    const home = place({ view: 'home', pastDay: null })
    expect(openNoteFromHome(home, '2026-12-18', nextEvening)).toMatchObject({ pastDay: '2026-12-18', today: { date: '2026-12-19' } })
  })

  it('a new check-in day closes it and opens Home; the same day leaves it open', () => {
    expect(comeBack(openNote(place()), laterThatNight)).toMatchObject({ view: 'note', pastDay: PAST })
    expect(comeBack(openNote(place()), nextEvening)).toMatchObject({ view: 'home', pastDay: null })
    expect(comeBack(openPage(openNote(place()), 'help'), nextEvening)).toMatchObject({ view: 'help', helpFrom: 'home' })
  })

  it('a restore, or another question file, leads to Home', () => {
    const backup = openPage(openNote(place()), 'backup')
    expect(back(answersReplaced(backup, evening))).toMatchObject({ view: 'home', pastDay: null })
  })
})
