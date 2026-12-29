// D147: every save and every reading of a day goes through the 5 second watch,
// and what the app does when it goes off. The rules themselves are tested in
// src/storage/stuck.test.ts and src/checkin/openDay.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like the other wiring tests.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const checkIn = read('../src/checkin/CheckIn.tsx')

describe('the check-in', () => {
  it('reads and saves only through the open day', () => {
    expect(checkIn.match(/loadDayAnswers\(/g)).toHaveLength(1)
    // Together with the day's note (D255).
    expect(checkIn).toContain('const readDay = () => Promise.all([loadDayAnswers(db, scope, date), note.read()]).then(([stored]) => stored)')
    expect(checkIn).toContain('createOpenDay({ read: readDay, gate: appWriteGate, watch, cannotRead: onCannotRead })')
    expect(checkIn).not.toContain('appWriteGate.run')
    expect(checkIn.match(/openDay\.saveAnswer\(/g)).toHaveLength(1)
  })

  it('closes it when the check-in is replaced', () => {
    expect(checkIn).toMatch(/return \(\) => openDay\.close\(\)\n  \}, \[db, scope, date, questionnaire\]\)/)
  })
})

it('after every bleeding answer, the screen takes over what was really saved (D148)', () => {
  for (const save of ['answerAnyBleeding', 'answerBleedingKind', 'answerPeriodStart']) {
    expect(checkIn).toContain(`() => ${save}(db, scope.dataset, date, next), keepBleeding)`)
  }
  expect(checkIn).toContain('setAnswers((shown) => shown && { ...shown, bleeding: answersOf(saved) })')
  // After a failure, the stored day is taken over by the tested rule (saveState.test.ts).
  expect(checkIn).toMatch(/stored: \(stored\) => \{\s*const keep = saves\.readAgain\(begunByThen, stored\)\s*setAnswers\(\(shown\) => shown && takeStored\(shown, stored, keep\)\)[\s\S]{0,60}\}, kept\)/)
})

describe('"Done"', () => {
  const done = checkIn.slice(checkIn.indexOf('if (!step) {'), checkIn.indexOf('// ----- One question'))
  const again = checkIn.slice(checkIn.indexOf('function ReadAgain'))

  it('is all inside the part that reads the day again, each time it appears', () => {
    expect(done).toMatch(/return \(\s*<ReadAgain key=\{String\(onScreen\)\} openDay=\{openDay\} onRead=\{setAnswers\} onShown=\{\(\) => guard\.screenOpened\(\)\}>\s*<section[\s\S]*<\/section>\s*<\/ReadAgain>\s*\)/)
    expect(checkIn.match(/<GreetingPanel\b/g)).toHaveLength(1)
    expect(done).toContain('<GreetingPanel')
  })

  it('first waits for any save still running, so a failed one is never hidden (D187)', () => {
    expect(done).toMatch(/^if \(!step\) \{\s*if \(saves\.isRunning\(\)\) return <p class="loading">Loading…<\/p>/)
    expect(done).toContain('doneScreen(steps, answers, saves.toCheck(steps.map((s) => s.key)))')
  })

  it('shows only "Loading…" until then, not the heading (D181)', () => {
    expect(again).toContain('useState(false)')
    expect(again).toMatch(/openDay\.load\(\(stored\) => \{\s*onRead\(stored\)\s*setIsRead\(true\)/)
    expect(again).toContain('return isRead ? <>{children}</> : <p class="loading">Loading…</p>')
  })
})

describe('the app', () => {
  const cannotGoOn = app.slice(app.indexOf('const cannotGoOn'), app.indexOf('const [watch]'))

  it('starts no new saves and shows the reload screen', () => {
    expect(cannotGoOn).toContain('appWriteGate.close()')
    expect(cannotGoOn).toContain("s.kind === 'ready' ? { kind: 'lost' } : s")
  })

  it('but never interrupts a page that is already leaving for another version', () => {
    expect(cannotGoOn).toMatch(/=> \{\s*if \(leaving\.current\) return\n/)
  })

  it('does so for a stuck save or read, and for a day that cannot be read', () => {
    expect(app).toContain('createStuckWatch(document, appWriteGate, cannotGoOn)')
    expect(app).toContain('onCannotRead: cannotGoOn,') // the two check-ins
    expect(app).toContain('onCannotRead={cannotGoOn}') // Home
  })

  it('nothing takes the reload screen away except leaving for another version, or Reload', () => {
    // Every other change of status starts from "opening", "blocked" or "ready".
    const changes = app.split('\n').filter((line) => line.includes('setStatus('))
    const free = changes.filter((line) => !/s\.kind === '(opening|ready)'/.test(line)).map((line) => line.trim())
    expect(free).toEqual([
      'show: (outcome) => setStatus({ kind, outcome }),',
      // An unsaved note that can't be kept over that reload: its words are shown instead (D256).
      "reload: () => (holdNotes() ? window.location.reload() : setStatus({ kind: 'lost' })),",
      "blocked: () => setStatus({ kind: 'blocked' }),",
      "setStatus({ kind: 'lost' })",
      '(error) => setStatus({ kind: openProblem(error) }),',
      "setStatus({ kind: 'update-now', outcome: null })",
    ])
  })
})

it('a restore is marked as a long job, and nothing else is', () => {
  expect(read('../src/export/BackupPage.tsx')).toContain("appWriteGate.run(() => restoreBackup(db, backup, { replace }), 'long')")
  for (const file of [app, checkIn, read('../src/SetupPage.tsx')]) expect(file).not.toContain("'long'")
})
