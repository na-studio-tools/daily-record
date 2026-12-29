// Where the person is in the app, and what moves them: opening a page, going
// back, opening a past day, and coming back to the app (D147, D190, D194).
// Pure: every function only uses what it is given.
//
// Home, a question and "All questions" are the screens underneath. The menu's
// pages open over them, and "Back" returns to the one that was there. "Get help
// now" can open over anything, and returns to exactly that.

import { checkInDay, type CheckInDay } from './day.ts'

export type View = 'home' | 'checkin' | 'list' | 'help' | 'setup' | 'backup' | 'pastdays' | 'dailyreminder' | 'customise' | 'look' | 'about'
export type Page = Exclude<View, 'home' | 'checkin' | 'list'>
type Underneath = Exclude<View, Page>

export interface Place {
  today: CheckInDay // worked out when the app, or the past day, was opened
  pastDay: string | null // the past day that is open (D96), or null for today
  view: View
  underneath: Underneath // where the menu's pages go back to
  helpFrom: View // where "Get help now" goes back to
  listFrom: 'home' | 'checkin' // where closing "All questions" goes
  menuOpen: boolean
}

export function appOpened(now: Date): Place {
  return {
    today: checkInDay(now), pastDay: null, view: 'home',
    underneath: 'home', helpFrom: 'home', listFrom: 'checkin', menuOpen: false,
  }
}

const isUnderneath = (view: View): view is Underneath => view === 'home' || view === 'checkin' || view === 'list'

// Home always works out today's date again, and closes a past day.
export function goHome(place: Place, now: Date): Place {
  return { ...place, today: checkInDay(now), pastDay: null, view: 'home', underneath: 'home', menuOpen: false }
}

export function openPage(place: Place, page: Page): Place {
  if (page === place.view) return { ...place, menuOpen: false }
  if (page === 'help') return { ...place, helpFrom: place.view, view: 'help', menuOpen: false }
  // The TEST banner's link is on the help page too.
  const from = place.view === 'help' ? place.helpFrom : place.view
  return { ...place, underneath: isUnderneath(from) ? from : place.underneath, view: page, menuOpen: false }
}

// "Back" on a page, or × on one of the two lists. "Look and feel" is opened from
// Customise, so it goes back there (D199).
export function goBack(place: Place, now: Date): Place {
  let view: View = place.view
  if (place.view === 'help') view = place.helpFrom
  else if (place.view === 'list') view = place.listFrom
  else if (place.view === 'look') view = 'customise'
  else if (!isUnderneath(place.view)) view = place.underneath
  return view === 'home' ? goHome(place, now) : { ...place, view }
}

// Today's check-in, on a question.
export function openToday(place: Place): Place {
  return { ...place, pastDay: null, view: 'checkin' }
}

// "Change an answer" on Home: "All questions" for today, which closes back to Home (D193).
export function changeAnAnswer(place: Place): Place {
  return { ...place, pastDay: null, view: 'list', listFrom: 'home' }
}

// A past day stays open only until this check-in day changes (D147). A fully
// answered one opens on its "All questions" list. Opened from Home, that list
// closes back to Home (D194).
export function openPastDay(place: Place, day: string, now: Date): Place {
  return { ...place, today: checkInDay(now), pastDay: day, view: 'checkin', listFrom: place.view === 'home' ? 'home' : 'checkin' }
}

// A different question file or a restored backup changes the answers and which days
// exist, so an open past day is left (D103), and "Back" leads to Home.
export function answersReplaced(place: Place, now: Date): Place {
  return { ...place, today: checkInDay(now), pastDay: null, underneath: 'home', listFrom: 'checkin' }
}

// Coming back to the app. On the same check-in day everything stays where it was,
// an open past day included. Once the check-in day has changed, a past day left
// open is closed, so new answers can't replace old ones, and Home opens for the
// new day. Help and the menu's pages stay open, with Home underneath, unless the
// menu was over them (D189).
export function comeBack(place: Place, now: Date): Place {
  const today = checkInDay(now)
  if (today.date === place.today.date) return { ...place, today }
  return {
    today,
    pastDay: null,
    view: isUnderneath(place.view) || place.menuOpen ? 'home' : place.view,
    underneath: 'home',
    helpFrom: isUnderneath(place.helpFrom) ? 'home' : place.helpFrom,
    listFrom: 'checkin',
    menuOpen: false,
  }
}
