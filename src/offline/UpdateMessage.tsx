// "A new version is ready", with "Update now" (D105 rule 6, D118).
//
// Whether to show it is decided when the screen opens, and stays that way
// while the screen is open, so it never appears under someone's finger.
// On the check-in it gives way to the backup reminder: never both.
// On "Back up and export" it shows even then.

import { useLayoutEffect, useEffect, useState } from 'preact/hooks'
import { createTapGuard } from '../checkin/tapGuard.ts'
import { shouldPromptBackup } from '../export/backup.ts'
import { countRealRecords, hasRealAnswers } from '../export/restore.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { getLastBackupAt } from '../storage/settings.ts'
import { offline } from './updates.ts'

// The same rule the backup reminder uses (src/export/BackupReminder.tsx).
export async function isBackupReminderDue(db: TrackerDatabase): Promise<boolean> {
  const [counts, lastAt] = await Promise.all([countRealRecords(db), getLastBackupAt(db)])
  return shouldPromptBackup(hasRealAnswers(counts), lastAt)
}

interface Props {
  // The check-in's database: give way to the backup reminder. null: always show.
  giveWayToBackupReminder: TrackerDatabase | null
  onUpdateNow: () => void
}

export function UpdateMessage({ giveWayToBackupReminder: db, onUpdateNow }: Props) {
  const [isWaiting] = useState(() => offline.isNewVersionWaiting())
  const [mayShow, setMayShow] = useState(db === null)

  useEffect(() => {
    if (!db || !isWaiting) return
    let current = true
    isBackupReminderDue(db)
      .then((due) => current && setMayShow(!due))
      .catch(() => {}) // the database may be closing (D42); the message stays hidden
    return () => {
      current = false
    }
  }, [db, isWaiting])

  // A double-tap on Next must not land on "Update now" (D52, D105 rule 6).
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => guard.screenOpened(), [guard])

  if (!isWaiting || !mayShow) return null

  return (
    <div class="update-message" role="note">
      <p>A new version is ready. Your saved answers won't change.</p>
      <button type="button" class="wide" onClick={() => guard.answer(onUpdateNow)}>Update now</button>
    </div>
  )
}
