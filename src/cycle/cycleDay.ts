// Cycle-day counting (D14, D76). Pure functions: they only use what they are given.
//
// - Only confirmed period starts count. A start saved as estimated is ignored.
// - Forward count = (date − last confirmed start on or before the date) + 1.
//   The start day itself is day 1.
// - Backward count = date − next confirmed start after the date.
//   The day before the next start is −1.
// - There is no day 0 in either direction.
// - With no confirmed start to count from, the count is null: never a guess.
// - Both counts are returned separately. This function never picks one: each
//   screen or report decides which count it uses (D76).
// - No cycle-length cap, short-cycle rule or threshold (open research task 6).
//
// Dates are check-in days as stored ("YYYY-MM-DD", D28). The arithmetic uses
// calendar dates only, never times, so the phone's time zone and clock
// changes can't shift a count.

import type { CycleStartRecord } from '../storage/db.ts'

export interface CycleDay {
  forward: number | null // 1, 2, 3… or null when there is no earlier confirmed start
  backward: number | null // −1, −2, −3… or null until the next start is confirmed
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

// "2026-12-20" -> the number of milliseconds for midnight UTC that day.
// Throws for anything that isn't a real calendar date written as "YYYY-MM-DD":
// that can only come from a mistake in the code, never from a person.
function utcDay(date: string): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split('-').map(Number)
    const day = new Date(Date.UTC(y, m - 1, d))
    if (day.getUTCFullYear() === y && day.getUTCMonth() === m - 1 && day.getUTCDate() === d) {
      return day.getTime()
    }
  }
  throw new Error('cycleDay: expected a calendar date written as YYYY-MM-DD')
}

// Whole days from one date to another: positive when `to` is later.
// Examples: "2026-12-20" -> "2026-12-21" = 1; "2026-12-21" -> "2026-12-20" = −1.
export function daysBetween(from: string, to: string): number {
  return (utcDay(to) - utcDay(from)) / MS_PER_DAY
}

// One date's forward and backward counts. `starts` is one dataset's
// cycleStarts records: the caller passes the real set, never the test set (D6).
export function cycleDay(date: string, starts: readonly CycleStartRecord[]): CycleDay {
  utcDay(date) // check the date first

  let last: string | null = null // latest confirmed start on or before the date
  let next: string | null = null // earliest confirmed start after the date
  for (const start of starts) {
    if (start.estimated) continue // an estimated start counts as not confirmed
    utcDay(start.date) // check it, so the text comparisons below are safe
    if (start.date <= date) {
      if (last === null || start.date > last) last = start.date
    } else if (next === null || start.date < next) {
      next = start.date
    }
  }

  return {
    forward: last === null ? null : daysBetween(last, date) + 1,
    backward: next === null ? null : daysBetween(next, date),
  }
}
