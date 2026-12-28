// The last few days of the record (D190, D193, D194). Pure functions. `days` is every
// day from the first recorded one to today, oldest first (see recordedDays in
// src/checkin/pastDays.ts). A cleared day is "Not recorded".

import type { PastDay } from '../checkin/pastDays.ts'

const GAP_DAYS = 3

// Are the 3 or more check-in days before today empty, with something recorded
// before them? The one place that decides it: the welcome after missed days,
// "Last 7 days", the cycle line and the band all ask here, so they can't differ.
// Today itself doesn't count, whether it is answered or not.
export function isAfterGap(days: readonly PastDay[], today: string): boolean {
  const before = days.filter((day) => day.date < today)
  const last = before.findLastIndex((day) => day.status !== 'Not recorded')
  return last !== -1 && before.length - 1 - last >= GAP_DAYS
}
