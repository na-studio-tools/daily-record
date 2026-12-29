// Everything Home shows, read in one go for ONE set of answers, test or real (D6).
// It returns only how much was answered, never a rating (hard rule 4).

import { loadDays, type DayStatus } from '../checkin/pastDays.ts'
import { localDateText } from '../export/backup.ts'
import { isBackupReminderDue } from '../export/reminderDue.ts'
import { countRealRecords, hasSomethingToBackUp } from '../export/restore.ts'
import type { Questionnaire } from '../questions/types.ts'
import type { Scope, TrackerDatabase } from '../storage/db.ts'
import { getCycleStarts } from '../storage/records.ts'
import { getHomeLayout, getLastBackup } from '../storage/settings.ts'
import { cycleBand, type CalendarRecord } from './calendar.ts'
import { NORMAL_LAYOUT, type HomeLayout } from './homeBlocks.ts'
import { isAfterGap, lastSevenDays } from './lastDays.ts'

export interface HomeRecord {
  layout: HomeLayout // what the person chose to see, and in what order (D196)
  todayStatus: DayStatus
  afterGap: boolean
  calendar: CalendarRecord
  lastSevenDays: string | null
  reminderDue: boolean // the reminder to back up takes the place of "Last backup"
  lastBackup: string | null // the date it was saved. Real answers and notes only, like the reminder (D6).
}

export async function loadHome(db: TrackerDatabase, questionnaire: Questionnaire, scope: Scope, today: string, now: Date = new Date()): Promise<HomeRecord> {
  const [layout, { recorded, all }, starts, reminderDue, realRecords, backup] = await Promise.all([
    // D197: this setting can never stop Home from opening.
    getHomeLayout(db).catch(() => NORMAL_LAYOUT),
    loadDays(db, questionnaire, scope, today),
    getCycleStarts(db, scope.dataset),
    isBackupReminderDue(db, 'home', now),
    countRealRecords(db),
    getLastBackup(db),
  ])
  const afterGap = isAfterGap(recorded, today)
  return {
    layout,
    todayStatus: recorded.find((day) => day.date === today)?.status ?? 'Not recorded',
    afterGap,
    calendar: { today, days: all, band: cycleBand(today, starts, afterGap) },
    lastSevenDays: lastSevenDays(recorded, today),
    reminderDue,
    lastBackup: !reminderDue && backup && hasSomethingToBackUp(realRecords) ? localDateText(new Date(backup.savedAt)) : null,
  }
}
