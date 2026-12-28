// D69: the backup reminder appears in two places only, at the bottom of the
// first check-in screen and on "Done for today". The rule itself is tested in
// src/checkin/flow.test.ts (reminderPlace).
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself: the reminder is drawn only by the check-in, only
// through the rule, and only at the end of those screens.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const checkIn = read('../src/checkin/CheckIn.tsx')

describe('backup reminder placement (D69)', () => {
  it('app.tsx draws the reminder only by handing it to the check-in', () => {
    expect(app.match(/<BackupReminder\b/g)).toHaveLength(1)
    expect(app).toMatch(/backupReminder=\{\(where\) => <BackupReminder key=\{view\} db=\{ready\.db\} place=\{where\}/)
  })

  it('the check-in decides where, using the D69 rule', () => {
    expect(checkIn).toMatch(/const place = reminderPlace\(steps, currentKey, isPast\)\s*const reminder = place && backupReminder\?\.\(place\)/)
    expect(checkIn).not.toMatch(/\{backupReminder\}/) // never drawn without the rule
  })

  it('it is drawn twice (the question screen and "Done"), each time last on the screen', () => {
    const uses = [...checkIn.matchAll(/\{reminder\}\s*\n\s*<\/(?:div|QuestionSheet)>\s*\n\s*<\/section>/g)]
    expect(uses).toHaveLength(2)
    expect(checkIn.match(/\{reminder\}/g)).toHaveLength(2)
  })

  it('it is not drawn on the "All questions" list', () => {
    const list = checkIn.slice(checkIn.indexOf('if (showList)'), checkIn.indexOf('// ----- "Done"'))
    expect(list).not.toContain('reminder')
  })
})

describe('"Back up now" (D187)', () => {
  it('ignores a double-tap on "Done", where it can appear under Next, and only there', () => {
    const reminder = read('../src/export/BackupReminder.tsx')
    expect(reminder).toContain('onClick={() => guard.answer(onBackUp)}>Back up now')
    expect(reminder.match(/onBackUp\)/g)).toHaveLength(1)
    // The time starts when it appears, and only on "Done".
    expect(reminder).toMatch(/if \(place === 'done'\) guard\.screenOpened\(\)\s*\}, \[guard, place, due\]\)/)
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
