// D69: the backup reminder appears in two places only, at the bottom of the
// first check-in screen and on "Done for today". The rule itself is tested in
// src/checkin/flow.test.ts (showsBackupReminder).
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
    expect(app).toMatch(/backupReminder=\{<BackupReminder\b/)
  })

  it('the check-in decides where, using the D69 rule', () => {
    expect(checkIn).toMatch(/const reminder = showsBackupReminder\(steps, currentKey, isPast\) \? backupReminder : null/)
    expect(checkIn).not.toMatch(/\{backupReminder\}/) // never drawn without the rule
  })

  it('it is drawn twice (the question screen and "Done for today"), each time last on the screen', () => {
    const uses = [...checkIn.matchAll(/\{reminder\}\s*\n\s*<\/section>/g)]
    expect(uses).toHaveLength(2)
    expect(checkIn.match(/\{reminder\}/g)).toHaveLength(2)
  })

  it('it is not drawn on the "All questions" list', () => {
    const list = checkIn.slice(checkIn.indexOf('if (showList)'), checkIn.indexOf('const statusLine'))
    expect(list).not.toContain('reminder')
  })
})
