// The reminder to back up (R1). D69: shown in two places only, at the bottom
// of the first check-in screen and on "Done for today" (the check-in decides
// where, see showsBackupReminder in src/checkin/flow.ts). Never at the top,
// never on the other question screens, and it never blocks answering.
//
// Shown only when there are real answers and there has never been a backup,
// or the last one was 7 or more days ago. Test answers don't count.

import { useEffect, useState } from 'preact/hooks'
import { shouldPromptBackup } from './backup.ts'
import { countRealRecords, hasRealAnswers } from './restore.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { getLastBackupAt } from '../storage/settings.ts'

interface Props {
  db: TrackerDatabase
  onBackUp: () => void
}

// It looks again every time it appears, so it shows on "Done for today" even
// when the first real answers were only just saved.
export function BackupReminder({ db, onBackUp }: Props) {
  const [due, setDue] = useState(false)
  const [showWhy, setShowWhy] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([countRealRecords(db), getLastBackupAt(db)])
      .then(([counts, lastAt]) => {
        if (current) setDue(shouldPromptBackup(hasRealAnswers(counts), lastAt))
      })
      .catch(() => {}) // the database may be closing (D42); the reminder just stays hidden
    return () => {
      current = false
    }
  }, [db])

  if (!due) return null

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
          iOS can clear data that web apps keep on the phone, for example when the phone needs space.
          If that happens, your answers can't be brought back unless you have a backup.
        </p>
      )}
    </div>
  )
}
