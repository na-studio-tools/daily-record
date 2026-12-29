// The rules of the calendar on Home (D190, D193): which days show, what each one
// is, how far it goes, and the band behind the current cycle. Pure functions.
//
// Dates are check-in days written "YYYY-MM-DD" (D28). All the sums use calendar
// dates only, never times, so the phone's time zone and clock changes can't shift
// a day.

import type { DayStatus, PastDay } from '../checkin/pastDays.ts'
import { cycleDay } from '../cycle/cycleDay.ts'
import type { CycleStartRecord } from '../storage/db.ts'

export type CalendarTab = 'week' | 'month'

export interface CycleBand {
  day: number // today's forward count
  from: string // the last confirmed period start
}

// What the calendar is made from. `days`: every day from the first recorded one to
// today, and earlier days that have a note, oldest first (see src/checkin/pastDays.ts).
export interface CalendarRecord {
  today: string
  days: readonly PastDay[]
  band: CycleBand | null
}

export interface CalendarDay {
  date: string
  // past: can be opened. quiet: any other day before the first recorded one, or in the future.
  kind: 'past' | 'today' | 'quiet'
  status: DayStatus | null // null for a quiet day
  // The band behind it, and whether it is rounded there. null = no band.
  band: { starts: boolean; ends: boolean } | null
}

export interface CalendarPage {
  month: string // "December", or "December 2025" if it isn't this year
  rows: (CalendarDay | null)[][] // seven columns, Monday first. null = another month.
  canGoEarlier: boolean
  canGoLater: boolean
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}
// 0 = Monday … 6 = Sunday
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
const mondayOf = (date: string) => addDays(date, -weekday(date))
const monthOf = (date: string) => date.slice(0, 7)
const firstOfMonth = (date: string) => `${monthOf(date)}-01`
const firstOfNextMonth = (date: string) => firstOfMonth(addDays(firstOfMonth(date), 31))

// The band: from the last confirmed period start to today (D14). Never a guess, and
// never beyond today. After a gap it is hidden, because a period may have started
// without being recorded (D194).
export function cycleBand(today: string, starts: readonly CycleStartRecord[], afterGap: boolean): CycleBand | null {
  const day = cycleDay(today, starts).forward
  return day === null || afterGap ? null : { day, from: addDays(today, 1 - day) }
}

function monthName(date: string, today: string): string {
  const [y, m] = date.split('-').map(Number)
  const name = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
  return date.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${y}`
}

// showing: any day in the week or month to show.
export function calendarPage(tab: CalendarTab, showing: string, { today, days, band }: CalendarRecord): CalendarPage {
  const status = new Map(days.map((day) => [day.date, day.status]))
  const first = days[0]?.date ?? today
  const isInBand = (date: string) => band !== null && date >= band.from && date <= today

  // The dates, in rows of seven. In a month, other months' days are left out.
  const start = tab === 'week' ? showing : firstOfMonth(showing)
  const rows: (string | null)[][] = []
  for (let monday = mondayOf(start); rows.length === 0 || (tab === 'month' && monthOf(monday) === monthOf(showing)); monday = addDays(monday, 7)) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
    rows.push(week.map((date) => (tab === 'week' || monthOf(date) === monthOf(showing) ? date : null)))
  }

  // A week is named after its Thursday's month. Weeks and months compare as text.
  const unit = tab === 'week' ? mondayOf : monthOf
  return {
    month: monthName(tab === 'week' ? addDays(mondayOf(showing), 3) : showing, today),
    rows: rows.map((row) =>
      row.map((date, i) => {
        if (date === null) return null
        const kind = date === today ? 'today' : date < today && status.has(date) ? 'past' : 'quiet'
        const hasBand = (other: string | null | undefined) => other != null && isInBand(other)
        return {
          date,
          kind,
          status: kind === 'quiet' ? null : (status.get(date) ?? 'Not recorded'),
          band: isInBand(date) ? { starts: !hasBand(row[i - 1]), ends: !hasBand(row[i + 1]) } : null,
        }
      }),
    ),
    canGoEarlier: unit(showing) > unit(first),
    canGoLater: unit(showing) < unit(today),
  }
}

// The day to show after an arrow: one week or month on, never before the first
// recorded day or after today. A month is shown by its last day, so changing to
// "Week" shows its latest week.
export function goTo(direction: 'earlier' | 'later', tab: CalendarTab, showing: string, { today, days }: CalendarRecord): string {
  const first = days[0]?.date ?? today
  let next: string
  if (tab === 'week') next = addDays(showing, direction === 'earlier' ? -7 : 7)
  else if (direction === 'earlier') next = addDays(firstOfMonth(showing), -1)
  else next = addDays(firstOfNextMonth(firstOfNextMonth(showing)), -1)
  return next < first ? first : next > today ? today : next
}
