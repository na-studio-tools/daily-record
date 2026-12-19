// Reads ONE day's answers from the database, for ONE set of answers (test or
// real, D6). It only ever asks for the date it is given, so other days'
// ratings never reach the check-in (D16).

import type { Scope, TrackerDatabase } from '../storage/db.ts'
import { answersOf, getBleeding, getRatingsForDate } from '../storage/records.ts'
import type { DayAnswers } from './flow.ts'

export async function loadDayAnswers(db: TrackerDatabase, scope: Scope, date: string): Promise<DayAnswers> {
  const [ratings, bleeding] = await Promise.all([
    getRatingsForDate(db, scope, date),
    getBleeding(db, scope.dataset, date),
  ])
  const mine = ratings.filter((r) => r.date === date && r.instrumentId === scope.instrumentId)
  return {
    ratings: Object.fromEntries(mine.map((r) => [r.itemId, r.value])),
    bleeding: answersOf(bleeding && bleeding.date === date && bleeding.dataset === scope.dataset ? bleeding : undefined),
  }
}
