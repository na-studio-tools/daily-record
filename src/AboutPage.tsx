// "About this app" (D105 rule 8, D118, D189): whether the app would open without
// a connection, which version is open, and "Update now" when a version is waiting.

import { useEffect, useRef, useState } from 'preact/hooks'
import { UpdateMessage } from './offline/UpdateMessage.tsx'
import { offline, runningVersion } from './offline/updates.ts'

export function AboutPage({ onUpdateNow, onClose }: { onUpdateNow: () => void; onClose: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null) // null = still asking

  useEffect(() => {
    let current = true
    offline.isReady().then((answer) => current && setReady(answer))
    return () => {
      current = false
    }
  }, [])

  // As on the help page (D95): the menu item that opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <section class="screen">
      <h2 ref={heading} tabIndex={-1}>About this app</h2>
      <p>Ready to open without a connection: <strong>{ready === null ? '…' : ready ? 'Yes' : 'Not yet'}</strong></p>
      <p>Version: {runningVersion()}</p>
      <UpdateMessage giveWayToBackupReminder={null} onUpdateNow={onUpdateNow} />
      <nav class="nav">
        <button type="button" onClick={onClose}>Back to check-in</button>
      </nav>
    </section>
  )
}
