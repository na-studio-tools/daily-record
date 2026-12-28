// D69, D190: the backup reminder and the update message appear in two places only, on
// Home and on "Done" for today.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const checkIn = read('../src/checkin/CheckIn.tsx')
const home = read('../src/home/HomePage.tsx')
const reminder = read('../src/export/BackupReminder.tsx')

describe('where the reminder is (D69, D190)', () => {
  it('on "Done" for today, last on the screen, never on a question, the list or a past day', () => {
    expect(checkIn.match(/\{[^{}\n]*belowDone\}/g)).toEqual(['{!isPast && belowDone}'])
    expect(checkIn).toMatch(/\{!isPast && belowDone\}\s*<\/div>\s*<\/section>\s*<\/ReadAgain>/)
    expect(checkIn).not.toMatch(/<(BackupReminder|UpdateMessage)/)
    // Only today's check-in is given it, and it looks again on coming back.
    expect(app.match(/<BackupReminder\b/g)).toHaveLength(1)
    expect(app).toMatch(/belowDone=\{\(\s*<Fragment key=\{view\}>\s*<UpdateMessage giveWayToBackupReminder=\{ready\.db\} [^\n]*\s*<BackupReminder db=\{ready\.db\}/)
    expect(app.indexOf('belowDone=')).toBeLessThan(app.indexOf('key={`${answerSet}|past'))
  })

  it('on Home, straight below the greeting whatever else shows (D196), one of the two at most, and decided when Home is read', () => {
    expect(home).toMatch(/\{shown\.reminderDue \? <BackupReminderBox onBackUp=\{props\.onBackUp\} \/>\s*: shown\.updateWaiting && <UpdateBox onUpdateNow=\{props\.onUpdateNow\} \/>\}\s*\{homeRows\(/)
    expect(home.indexOf('<GreetingPanel')).toBeLessThan(home.indexOf('<BackupReminderBox'))
    expect(home.match(/isNewVersionWaiting\(\)/g)).toHaveLength(1)
    expect(home).toMatch(/const next = \{[^}]*updateWaiting: offline\.isNewVersionWaiting\(\) \}/)
    expect(read('../src/home/loadHome.ts')).toContain("isBackupReminderDue(db, 'home', now)")
  })
})

describe('"Back up now" (D187)', () => {
  it('ignores a double-tap where it can appear under Next: on "Done", and on Home with everything else', () => {
    expect(reminder).toContain('<BackupReminderBox onBackUp={() => guard.answer(onBackUp)} />')
    expect(reminder).toContain('useLayoutEffect(() => guard.screenOpened(), [guard, due])') // from when it appears
    expect(reminder).toContain('onClick={onBackUp}>Back up now')
  })
})

describe('the last backup (D106)', () => {
  const page = read('../src/export/BackupPage.tsx')
  const part = (from: string, to: string) => page.slice(page.indexOf(from), page.indexOf(to))

  it('changes only when a backup was really saved, and keeps when its file was made', () => {
    expect(page.match(/recordBackupMade\(/g)).toHaveLength(1)
    const counted = part('async function counted', '// Called straight from the tap (iPhone). Never counts')
    expect(counted).toMatch(/^[^\n]*\n\s*if \(outcome !== 'shared' && outcome !== 'downloaded'\) return false\n/)
    expect(counted).toContain('recordBackupMade(db, saved.summary.exportedAt, now)')
    // Only the two backup buttons ask, each with the file it saved.
    expect(page.match(/await counted\(/g)).toHaveLength(2)
    expect(page).toContain('const outcome = await saveFile(p.file)\n    if (await counted(outcome, p))')
    expect(page).toContain('const outcome = await saveFile(safety.file)\n    if (await counted(outcome, safety))')
  })

  it('is never touched by the spreadsheet, or by opening the page', () => {
    expect(part('async function saveSheet', '// ----- Restore -----')).not.toMatch(/counted|recordBackupMade/)
    expect(part('// Make the backup file ready', '// Called straight from the tap, with nothing')).not.toMatch(/counted|recordBackupMade/)
  })
})

describe('the wording (D152)', () => {
  it('"Choose where to save it" is the same in all three places', () => {
    const page = read('../src/export/BackupPage.tsx')
    expect(page).toContain(
      "\"Choose where to save it. On My iPhone keeps it on this phone, so it's lost if the phone is lost. For a safer copy, use AirDrop to send it to your own computer. iCloud Drive or another app sends a copy to your own account.\"",
    )
    expect(page.match(/Choose where to save it/g)).toHaveLength(1)
    expect(page.match(/<p class="note">\{WHERE_TO_SAVE\}<\/p>/g)).toHaveLength(3)
  })

  it('"Why?", and the reminder\'s own sentence', () => {
    const words = read('../src/export/BackupReminder.tsx').replace(/\s+/g, ' ')
    expect(words).toContain(
      '<p class="note"> Your answers can be lost if this app is deleted, if the phone is lost or broken, or if iOS clears its data. A backup saved off this phone covers all three. </p>',
    )
    expect(words).toContain('<p>Your answers are stored only on this phone. Back up to keep a safe copy.</p>')
  })
})
