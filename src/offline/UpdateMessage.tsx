// "A new version is ready", with "Update now" (D105 rule 6, D118, D190).
//
// Whether to show it is decided when the screen opens, and stays that way
// while the screen is open, so it never appears under someone's finger.
// On Home and "Done" it gives way to the backup reminder, by the rule of the screen
// it is on (D106): never both. Home decides that itself (HomePage.tsx).
// On "About this app" it shows even then.

import { useLayoutEffect, useEffect, useState } from 'preact/hooks'
import { createTapGuard } from '../checkin/tapGuard.ts'
import { isBackupReminderDue } from '../export/reminderDue.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { offline } from './updates.ts'

interface Props {
  // On "Done", the database: give way to the backup reminder. null: always show.
  giveWayToBackupReminder: TrackerDatabase | null
  onUpdateNow: () => void
}

export function UpdateMessage({ giveWayToBackupReminder: db, onUpdateNow }: Props) {
  const [isWaiting] = useState(() => offline.isNewVersionWaiting())
  const [mayShow, setMayShow] = useState(db === null)

  useEffect(() => {
    if (!db || !isWaiting) return
    let current = true
    isBackupReminderDue(db, 'done')
      .then((due) => current && setMayShow(!due))
      .catch(() => {}) // the database may be closing (D42); the message stays hidden
    return () => {
      current = false
    }
  }, [db, isWaiting])

  // A double-tap on Next must not land on "Update now" (D52, D105 rule 6).
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => guard.screenOpened(), [guard])

  return isWaiting && mayShow ? <UpdateBox onUpdateNow={() => guard.answer(onUpdateNow)} /> : null
}

export function UpdateBox({ onUpdateNow }: { onUpdateNow: () => void }) {
  return (
    <div class="update-message" role="note">
      <p>A new version is ready. Your saved answers won't change.</p>
      <button type="button" class="wide" onClick={onUpdateNow}>Update now</button>
    </div>
  )
}
