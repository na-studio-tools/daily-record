// The reminder to back up (R1). D69, D190: shown in two places only, on Home (between
// the greeting and the calendar) and at the bottom of "Done" for today. Never on a
// question, and it never blocks answering.
//
// Whether it is due there: see reminderDue.ts (D106).

import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { createTapGuard } from '../checkin/tapGuard.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { isBackupReminderDue } from './reminderDue.ts'

// On "Done". It looks again every time it appears, so it shows even when the first
// real answers were only just saved. (On Home, loadHome.ts looks.)
export function BackupReminder({ db, onBackUp }: { db: TrackerDatabase; onBackUp: () => void }) {
  const [due, setDue] = useState(false)

  useEffect(() => {
    let current = true
    isBackupReminderDue(db, 'done')
      .then((isDue) => current && setDue(isDue))
      .catch(() => {}) // the database may be closing (D42); the reminder just stays hidden
    return () => {
      current = false
    }
  }, [db])

  // It can appear where Next was, so for a moment "Back up now" ignores taps (D187).
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => guard.screenOpened(), [guard, due])

  return due ? <BackupReminderBox onBackUp={() => guard.answer(onBackUp)} /> : null
}

export function BackupReminderBox({ onBackUp }: { onBackUp: () => void }) {
  const [showWhy, setShowWhy] = useState(false)
  return (
    <div class="backup-reminder" role="note">
      <p>Your answers are stored only on this phone. Back up to keep a safe copy.</p>
      <p class="backup-reminder-actions">
        <button type="button" class="wide" onClick={onBackUp}>Back up now</button>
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
