// The approved words on "Back up and export" about notes (D255, D256). What a backup holds is
// tested in src/export/backup.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this checks the code
// itself.

import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const page = readFileSync(new URL('../src/export/BackupPage.tsx', import.meta.url), 'utf8')
const text = page.replace(/\s+/g, ' ')

it.each([
  "A backup is a file with your answers, your notes and when each was saved. It also keeps your colour and what's on Home. It doesn't include the question file, or test answers and test notes.",
  'Anyone who can open the file can read your answers and notes.',
  'There is nothing to back up yet.',
  "This phone already has answers or notes, so this backup can't be restored over them.",
  "Keep what's on this phone",
  'first, save a safety backup of the answers and notes on this phone now.',
  "The answers and notes on this phone now will be removed from the app. Your safety backup keeps a copy of them. Test answers and test notes aren't changed.",
  'This backup holds no notes, so there will be no notes on this phone afterwards.',
  "It doesn't include your notes or test answers, and it can't be used to restore.",
])('says: %s', (words) => {
  expect(text).toContain(words)
})

it('says which Customise choices will change before both ways of restoring', () => {
  expect(page.match(/\{customiseChange\(restore\.backup\) && <p>/g)).toHaveLength(2)
})

it('the spreadsheet is made from the answers only: it is never handed the notes (D255)', () => {
  expect(page).toMatch(/const \{ ratings, bleeding \} = await readSnapshot\(db\)\s*const rows = buildSpreadsheetRows\(\{ ratings, bleeding \}, /)
  expect(page.match(/buildSpreadsheetRows\(/g)).toHaveLength(1)
})
