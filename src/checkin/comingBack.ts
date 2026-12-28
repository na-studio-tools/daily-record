// What happens on coming back to the app (D147): which day is open, and which
// screen. Pure: it only uses what it is given.
//
// On the same check-in day everything stays where it was, an open past day
// included. Once the check-in day has changed, a past day left open is closed,
// so new answers can't replace old ones.

import { checkInDay, type CheckInDay } from './day.ts'

export type View = 'checkin' | 'list' | 'help' | 'setup' | 'backup' | 'pastdays'

export interface Place {
  today: CheckInDay // worked out when the app, or the past day, was opened
  pastDay: string | null // the past day that is open (D96), or null for today
  view: View
  pastDaysFrom: View // where closing the "Past days" list goes (D104)
}

export function comeBack(place: Place, now: Date): Place {
  const today = checkInDay(now)
  if (today.date === place.today.date) return { ...place, today }
  return {
    today,
    pastDay: null,
    // The "All questions" list closes, so a new day starts at a question.
    // Help, "Back up", Setup and "Past days" stay open, with today underneath.
    view: place.view === 'list' ? 'checkin' : place.view,
    pastDaysFrom: 'checkin',
  }
}
