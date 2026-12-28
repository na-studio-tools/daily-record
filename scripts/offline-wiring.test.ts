// D105, D118: where the update message shows, and that every reload for a
// new version goes the safe way. There is no screen-testing set-up (it would
// need a new package), so this checks the code itself.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const checkIn = read('../src/checkin/CheckIn.tsx')
const message = read('../src/offline/UpdateMessage.tsx')
const about = read('../src/AboutPage.tsx')
const updates = read('../src/offline/updates.ts')

describe('the update message (D105 rule 6, D118)', () => {
  it('uses the approved words', () => {
    expect(message).toContain("<p>A new version is ready. Your saved answers won't change.</p>")
    expect(message).toMatch(/>Update now<\/button>/)
  })

  it('on the check-in, shows only where the backup reminder may, just above it at the bottom', () => {
    expect(checkIn).toContain('const update = place && updateMessage?.(place)')
    expect(checkIn).not.toMatch(/\{updateMessage\}/)
    expect(checkIn.match(/\{update\}\s*\n\s*\{reminder\}\s*\n\s*<\/(?:div|QuestionSheet)>\s*\n\s*<\/section>/g)).toHaveLength(2)
    expect(checkIn.match(/\{update\}/g)).toHaveLength(2)
  })

  it('there, gives way to the backup reminder, using the same rule for the same screen (D106)', () => {
    expect(app).toMatch(/updateMessage=\{\(place\) => <UpdateMessage key=\{view\} giveWayToBackupReminder=\{ready\.db\} place=\{place\}/)
    expect(message).toMatch(/isBackupReminderDue\(db, place\)\s*\.then\(\(due\) => current && setMayShow\(!due\)\)/)
    expect(read('../src/export/BackupReminder.tsx')).toMatch(/isBackupReminderDue\(db, place\)\s*\.then\(\(isDue\) => current && setDue\(isDue\)\)/)
    for (const file of [message, read('../src/export/BackupReminder.tsx')]) {
      expect(file).toContain("import { isBackupReminderDue } from '")
      expect(file).not.toContain('shouldPromptBackup')
    }
  })

  it('on "About this app" it shows even when the backup reminder is due', () => {
    expect(about).toContain('<UpdateMessage giveWayToBackupReminder={null}')
    expect(message).toContain('useState(db === null)')
  })

  it('is decided when the screen opens, never while it is open', () => {
    expect(message.match(/isNewVersionWaiting\(\)/g)).toHaveLength(1)
    expect(message).toContain('const [isWaiting] = useState(() => offline.isNewVersionWaiting())')
  })

  it('ignores a double-tap (0.4 seconds)', () => {
    expect(message).toContain('onClick={() => guard.answer(onUpdateNow)}')
    expect(message).toContain('guard.screenOpened()')
  })
})

describe('"About this app" (D105 rule 8, D189)', () => {
  it('has the two lines and "Update now", which are no longer on "Back up and export"', () => {
    expect(about).toContain('About this app</h2>')
    expect(about).toContain('Ready to open without a connection:')
    expect(about).toContain("'Yes' : 'Not yet'")
    expect(about).toContain('Version: {runningVersion()}')
    expect(app).toContain("{ready && view === 'about' && <AboutPage onUpdateNow={updateNow} onClose={() => setView('checkin')} />}")
    expect(read('../src/export/BackupPage.tsx')).not.toMatch(/This app|thisApp|UpdateMessage|runningVersion/)
  })
})

describe('reloading for a new version', () => {
  it('app.tsx: each reload for a newer version puts the new version in charge first (D105 rule 7)', () => {
    // An old copy giving way to a database upgrade.
    expect(app).toContain("leaveFor(opened, 'updating', () => offline.takeOver('load'))")
    // Reload on "A newer version of this app is open".
    expect(app).toMatch(/if \(kind === 'newer-version'\) \{\s*\n.*\n\s*await offline\.takeOver\('load'\)\s*\n\s*\}\s*\n\s*window\.location\.reload\(\)/)
    // "Update now".
    expect(app).toContain("leaveFor(ready.db, 'update-now', () => offline.takeOver('waiting'))")
    // Only two reloads in the app: leaveFor's, and the Reload button's.
    expect(app.match(/location\.reload\(\)/g)).toHaveLength(2)
  })

  it('a page that has begun to leave never starts a second reload (D119)', () => {
    expect(app).toMatch(/if \(leaving\.current\) return\s*\n\s*leaving\.current = true\s*\n\s*moveToNewVersion\(/)
    expect(app.match(/moveToNewVersion\(/g)).toHaveLength(1)
  })

  it('answers the remove worker, so that worker does not reload it from outside (D119)', () => {
    expect(app).toContain("if (leaving.current) event.ports[0]?.postMessage('will-reload')")
  })

  it('tidies the address once, when the app has opened (D119)', () => {
    expect(app).toMatch(/useEffect\(\(\) => \{\s*\n\s*tidyAddress\(\)\s*\n\s*offline\.start\(\)\s*\n\s*\}, \[\]\)/)
  })

  it('"Updating…" is in the calm box, chosen by the tested rule (D119)', () => {
    expect(app).toContain("isCalmMessage(status.kind, outcome) ? 'message-ok' : 'message-problem'")
  })

  it('"Update now" waits for saves and restores through the app\'s one save gate', () => {
    expect(app).toMatch(/moveToNewVersion\(\{\s*\n\s*db,\s*\n\s*gate: appWriteGate,/)
    expect(read('../src/export/BackupPage.tsx')).toContain('appWriteGate.run(() => restoreBackup(')
  })

  it('the first screen waits only for the short early look (D118)', () => {
    expect(app).toMatch(/const lookedEarly = offline\.lookEarly\(\)[\s\S]*await lookedEarly\n[\s\S]*kind: 'ready', db, questionnaire/)
  })
})

describe('the offline worker', () => {
  it('has one fixed address, and never runs under npm run dev', () => {
    expect(updates).toContain("WORKER_ADDRESS = './sw.js'")
    expect(updates).toMatch(/import\.meta\.env\.PROD && 'serviceWorker' in navigator \? navigator\.serviceWorker : null/)
  })

  it('only takeOver ever tells a new version to take over', () => {
    expect(updates.match(/postMessage\('take-over'\)/g)).toHaveLength(1)
    expect(app + message + about).not.toContain('take-over')
  })
})
