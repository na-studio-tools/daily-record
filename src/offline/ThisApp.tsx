// "This app": the last section of "Back up and export" (D105 rule 8, D118).
// Says whether the app would open without a connection, and which version is
// open. The page itself (src/export/BackupPage.tsx) only shows it.

import { useEffect, useState } from 'preact/hooks'
import { UpdateMessage } from './UpdateMessage.tsx'
import { offline, runningVersion } from './updates.ts'

export function ThisApp({ onUpdateNow }: { onUpdateNow: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null) // null = still asking

  useEffect(() => {
    let current = true
    offline.isReady().then((answer) => current && setReady(answer))
    return () => {
      current = false
    }
  }, [])

  return (
    <>
      <h3>This app</h3>
      <p>Ready to open without a connection: <strong>{ready === null ? '…' : ready ? 'Yes' : 'Not yet'}</strong></p>
      <p>Version: {runningVersion()}</p>
      <UpdateMessage giveWayToBackupReminder={null} onUpdateNow={onUpdateNow} />
    </>
  )
}
