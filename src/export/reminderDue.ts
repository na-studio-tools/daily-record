// Is the reminder to back up due on this screen? The one place that decides it
// (D106): the reminder shows when it is, and the update message only when it
// isn't, so the two never show together.

import type { ReminderPlace } from '../checkin/flow.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { getLastBackup } from '../storage/settings.ts'
import { shouldPromptBackup } from './backup.ts'
import { countRealRecords, hasRealAnswers } from './restore.ts'

// When a real answer was last added, changed or cleared, or null. Every change
// is in history. Test answers don't count (D6).
export async function lastRealChangeAt(db: TrackerDatabase): Promise<string | null> {
  const times = (await db.getAll('history')).filter((h) => h.dataset === 'real').map((h) => h.at).sort()
  return times.at(-1) ?? null
}

export async function isBackupReminderDue(db: TrackerDatabase, place: ReminderPlace, now: Date = new Date()): Promise<boolean> {
  const [counts, lastBackup, lastChangeAt] = await Promise.all([countRealRecords(db), getLastBackup(db), lastRealChangeAt(db)])
  return shouldPromptBackup(place, { hasRealAnswers: hasRealAnswers(counts), lastBackup, lastChangeAt }, now)
}
