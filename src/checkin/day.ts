// Which day a check-in is for, and how to write that day as a heading.
// Pure functions: they only use what they are given.

// A check-in before 03:00 counts as the previous day (D28). Fixed for the MVP.
export const CUT_OFF_HOUR = 3

// The check-in date for a moment in time, as "YYYY-MM-DD", using the
// phone's own clock and time zone.
// Examples: Sat 19 Dec 02:59 -> "2026-12-18"; Sat 19 Dec 03:00 -> "2026-12-19".
export function checkInDate(now: Date): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (now.getHours() < CUT_OFF_HOUR) day.setDate(day.getDate() - 1)
  const y = day.getFullYear()
  const m = String(day.getMonth() + 1).padStart(2, '0')
  const d = String(day.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Before 03:00, the line shown under the first bleeding question, so it is
// clear which day "today" means. From 03:00 onwards: null (no line).
// Example: Sat 19 Dec 02:59 -> "(This check-in is for Friday 18 December.)"
export function afterMidnightNote(now: Date): string | null {
  if (now.getHours() >= CUT_OFF_HOUR) return null
  return `(This check-in is for ${dayHeading(checkInDate(now))}.)`
}

// D147: the check-in day the app is on, worked out once and kept as text.
// Never keep the moment instead: the phone's time zone can change while the app
// is open (a flight), and the same moment can then fall on another day.
export interface CheckInDay {
  date: string
  afterMidnightNote: string | null
}

export function checkInDay(now: Date): CheckInDay {
  return { date: checkInDate(now), afterMidnightNote: afterMidnightNote(now) }
}

// D186: the words in front of the date in the tab. "Today" only if the phone's
// calendar says so. Before 03:00 the check-in is still for the day before (D28), so it
// is "Check-in for", and the same if a screen was left open into another day.
export function dayLabel(date: string, now: Date): 'Today' | 'Check-in for' {
  const calendarDate = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  return date === calendarDate ? 'Today' : 'Check-in for'
}

// "2026-12-18" -> "Friday 18 December"
export function dayHeading(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

// "2027-01-03" -> "3 January"
export function dayAndMonth(date: string): string {
  return dayHeading(date).split(' ').slice(1).join(' ')
}
