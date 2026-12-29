// Past days (D96, D103): which days can be opened, and how much of each one
// is answered. Only ever says HOW MUCH is answered, never what the answers
// are, so the list can't show a rating (hard rule 4).
//
// The days run from the first recorded day up to yesterday. Missed days in
// between are listed too. Nothing earlier, except a day that has a note (D256): it is "Not
// recorded", because a note is not an answer. Never today or a future date.

import { datesFrom } from '../export/spreadsheet.ts'
import type { Questionnaire } from '../questions/types.ts'
import { PLACEHOLDER_INSTRUMENT_ID, type BleedingRecord, type RatingRecord, type Scope, type TrackerDatabase } from '../storage/db.ts'
import { answersOf } from '../storage/records.ts'
import { isValidDate } from '../storage/validate.ts'
import { buildSteps, isAnswered, type DayAnswers } from './flow.ts'

export type DayStatus = 'All answered' | 'Partly answered' | 'Not recorded'

export interface PastDay {
  date: string
  status: DayStatus
}

// All answered = every question that is asked that day (after a bleeding Yes,
// that includes both follow-ups). Not recorded = no answers now, even if some
// were given and then cleared.
export function dayStatus(questionnaire: Questionnaire, answers: DayAnswers): DayStatus {
  const steps = buildSteps(questionnaire, answers)
  const answered = steps.filter((step) => isAnswered(step, answers)).length
  if (answered === 0) return 'Not recorded'
  return answered === steps.length ? 'All answered' : 'Partly answered'
}

// Pure: every day from the first recorded one to today, oldest first. Home uses
// them all, and the "Past days" list all but today. The records given must all be
// from one set of answers, test or real (D6). `today` is the check-in day (D28).
//
// A day that was recorded and then cleared still counts when finding the first
// recorded day. Otherwise clearing that day would remove it from the list for good.
export function recordedDays(
  questionnaire: Questionnaire,
  ratings: readonly RatingRecord[],
  bleeding: readonly BleedingRecord[],
  today: string,
): PastDay[] {
  const recorded = [...ratings, ...bleeding].map((r) => r.date).filter(isValidDate).sort()
  if (recorded.length === 0) return []

  const byDate = new Map<string, DayAnswers>()
  const answersFor = (date: string): DayAnswers => {
    const found = byDate.get(date) ?? { ratings: {}, bleeding: answersOf(undefined) }
    byDate.set(date, found)
    return found
  }
  for (const r of ratings) {
    // Only ratings given under the questionnaire in use are shown on a day.
    if (r.instrumentId === questionnaire.instrumentId) answersFor(r.date).ratings[r.itemId] = r.value
  }
  for (const b of bleeding) answersFor(b.date).bleeding = answersOf(b)

  // datesFrom goes from calendar day to calendar day, never by adding 24
  // hours, so clock changes can't skip or repeat a day (D103).
  return datesFrom(recorded[0], today)
    .map((date) => ({ date, status: dayStatus(questionnaire, answersFor(date)) }))
}

// Pure: the same days, and before them any earlier day that has a note (D256), so that the
// note can be opened. Only those days, not the ones in between.
export function withEarlierNotes(recorded: readonly PastDay[], noteDates: readonly string[], today: string): PastDay[] {
  const first = recorded[0]?.date ?? today
  const earlier = [...new Set(noteDates)].filter((date) => isValidDate(date) && date < first).sort()
  return [...earlier.map((date): PastDay => ({ date, status: 'Not recorded' })), ...recorded]
}

// Pure: the "Past days" list, from those days: newest first, without today.
export function pastDaysList(days: readonly PastDay[], today: string): PastDay[] {
  return days.filter((day) => day.date < today).reverse()
}

// The days of ONE set of answers, test or real (D6), oldest first.
export interface Days {
  recorded: PastDay[] // from the first recorded day. All counts use these: a note never changes one.
  all: PastDay[] // these, and earlier days with a note: the days that show and can be opened
}

export async function loadDays(
  db: TrackerDatabase,
  questionnaire: Questionnaire,
  scope: Scope,
  today: string,
): Promise<Days> {
  const tx = db.transaction(['ratings', 'bleeding', 'notes'], 'readonly')
  // Of the notes only their days are read, never the words.
  const [ratings, bleeding, noteKeys] = await Promise.all([
    tx.objectStore('ratings').getAll(),
    tx.objectStore('bleeding').getAll(),
    tx.objectStore('notes').getAllKeys(),
  ])
  await tx.done
  const isTest = (r: RatingRecord) => r.instrumentId === PLACEHOLDER_INSTRUMENT_ID
  const recorded = recordedDays(
    questionnaire,
    ratings.filter((r) => isTest(r) === (scope.dataset === 'test')),
    bleeding.filter((b) => b.dataset === scope.dataset),
    today,
  )
  const noteDates = noteKeys.filter(([dataset]) => dataset === scope.dataset).map(([, date]) => date)
  return { recorded, all: withEarlierNotes(recorded, noteDates, today) }
}

// The last check before a day opens: it must be on the list, and before today.
// Refuses today, future dates and days before the first recorded one.
export function canOpenPastDay(days: readonly PastDay[], date: string, today: string): boolean {
  return isValidDate(date) && date < today && days.some((day) => day.date === date)
}
