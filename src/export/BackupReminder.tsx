// The reminder to back up (R1). D69: shown in two places only, at the bottom
// of the first check-in screen and on "Done for today" (the check-in decides
// where, see reminderPlace in src/checkin/flow.ts). Never at the top,
// never on the other question screens, and it never blocks answering.
//
// Whether it is due on that screen: see reminderDue.ts (D106).

import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import type { ReminderPlace } from '../checkin/flow.ts'
import { createTapGuard } from '../checkin/tapGuard.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { isBackupReminderDue } from './reminderDue.ts'

interface Props {
  db: TrackerDatabase
  place: ReminderPlace
  onBackUp: () => void
}

// It looks again every time it appears, so it shows on "Done for today" even
// when the first real answers were only just saved.
export function BackupReminder({ db, place, onBackUp }: Props) {
  const [due, setDue] = useState(false)
  const [showWhy, setShowWhy] = useState(false)

  useEffect(() => {
    let current = true
    isBackupReminderDue(db, place)
      .then((isDue) => current && setDue(isDue))
      .catch(() => {}) // the database may be closing (D42); the reminder just stays hidden
    return () => {
      current = false
    }
  }, [db, place])

  // On "Done" it can appear where Next was, so for a moment "Back up now"
  // ignores taps there (D187).
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    if (place === 'done') guard.screenOpened()
  }, [guard, place, due])

  if (!due) return null

  return (
    <div class="backup-reminder" role="note">
      <p>Your answers are stored only on this phone. Back up to keep a safe copy.</p>
      <p class="backup-reminder-actions">
        <button type="button" class="wide" onClick={() => guard.answer(onBackUp)}>Back up now</button>
        <button type="button" class="link-button" aria-expanded={showWhy} onClick={() => setShowWhy(!showWhy)}>
          Why?
        </button>
      </p>
      {showWhy && (
        <p class="note">
          Your answers can be lost if this app is deleted, if the phone is lost or broken, or if iOS clears its data.
          A backup saved off this phone covers all three.
        </p>
      )}
    </div>
  )
}
