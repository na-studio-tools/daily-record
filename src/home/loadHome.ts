// Everything Home shows, read in one go for ONE set of answers, test or real (D6).
// It returns only how much was answered, never a rating (hard rule 4).

import { loadRecordedDays, type DayStatus } from '../checkin/pastDays.ts'
import type { Questionnaire } from '../questions/types.ts'
import type { Scope, TrackerDatabase } from '../storage/db.ts'
import { getCycleStarts } from '../storage/records.ts'
import { cycleBand, type CalendarRecord } from './calendar.ts'
import { isAfterGap } from './lastDays.ts'

export interface HomeRecord {
  todayStatus: DayStatus
  afterGap: boolean
  calendar: CalendarRecord
}

export async function loadHome(db: TrackerDatabase, questionnaire: Questionnaire, scope: Scope, today: string): Promise<HomeRecord> {
  const [days, starts] = await Promise.all([loadRecordedDays(db, questionnaire, scope, today), getCycleStarts(db, scope.dataset)])
  const afterGap = isAfterGap(days, today)
  return {
    todayStatus: days.find((day) => day.date === today)?.status ?? 'Not recorded',
    afterGap,
    calendar: { today, days, band: cycleBand(today, starts, afterGap) },
  }
}
