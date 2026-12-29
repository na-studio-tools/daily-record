// D52: Next, Back, All questions, Past days and Get help now are never blocked by the
// double-tap guard (src/checkin/tapGuard.ts). The guard itself is tested in
// src/checkin/tapGuard.test.ts.
// D108: every answer button also goes through the rule for a very fast second tap.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself: only the answer buttons go through the guard.
describe('navigation buttons are never blocked (D52)', () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
  const checkIn = read('../src/checkin/CheckIn.tsx')
  const app = read('../src/app.tsx')

  it('in the check-in, only the answers and what can appear under the button just tapped use the guard (D104, D186, D187)', () => {
    const clickLines = checkIn.split('\n').filter((line) => line.includes('onClick='))
    const guarded = clickLines.filter((line) => line.includes('guard'))
    expect(guarded.map((line) => line.match(/guard\.answer\((\(\) => \w+\([^)]*\)|[^)]*)\)/)?.[0])).toEqual([
      'guard.answer(() => goTo(entry.key))', // the questions in the list
      'guard.answer(() => goTo(s.key))', // the questions on "Done"
      'guard.answer(onPastDays)', // on "Done" of a past day
      'guard.answer(c.onTap)',
    ])
    // The day's note (D255): it can be where a question in "All questions" was, or where Next was.
    expect(checkIn.match(/<NoteButton [^\n]*onTap=\{\(\) => guard\.answer\(onNote\)\} \/>/g)).toHaveLength(2)
    expect(checkIn.match(/<NoteButton/g)).toHaveLength(2)
    // Back, Next, All questions and "Close list" (D65) are not guarded.
    expect(clickLines.length).toBeGreaterThan(guarded.length)
    const free = clickLines.filter((line) => /onClick=\{(back|next|openList|closeList)/.test(line))
    expect(free).toHaveLength(4) // three in the bottom bar, and the list's ×
    for (const line of free) expect(line).not.toContain('guard')
    // "Back to Home" can be where Next was, below a long list of unsaved answers (D193).
    expect(checkIn).toContain('onButton={() => guard.answer(onHome)}')
  })

  it('Get help now (in app.tsx) never uses the guard', () => {
    // One link in app.tsx is guarded: the TEST banner's (D88). Nothing else is.
    const guarded = app.split('\n').filter((line) => line.includes('onClick=') && /guard/i.test(line))
    expect(guarded).toHaveLength(1)
    expect(guarded[0]).toContain('banner-link')
  })
})

describe('the line about an earlier answer that was not saved', () => {
  const checkIn = readFileSync(fileURLToPath(new URL('../src/checkin/CheckIn.tsx', import.meta.url)), 'utf8')

  it('ignores taps for 0.4 seconds after it appears, or leads somewhere else, and after a screen opens', () => {
    expect(checkIn).toMatch(/earlierGuard\.screenOpened\(\)\s*\}, \[earlierGuard, earlier, currentKey, showList, onScreen, loaded, afterMidnightNote, label\]\)/)
    expect(checkIn).toContain('onCheckEarlier={() => earlierGuard.answer(() => earlier !== null && goTo(earlier))}')
  })

  it('has its own guard, so the answers are not blocked when it appears', () => {
    expect(checkIn).toContain('[guard, currentKey, showList, onScreen, loaded, afterMidnightNote, label])')
    expect(checkIn.match(/earlierGuard\./g)).toHaveLength(2)
  })
})

describe('the guard on "Done" (D187)', () => {
  it('starts when its buttons appear, not while "Loading…" shows', () => {
    const checkIn = readFileSync(fileURLToPath(new URL('../src/checkin/CheckIn.tsx', import.meta.url)), 'utf8')
    expect(checkIn).toContain('onShown={() => guard.screenOpened()}')
    expect(checkIn).toMatch(/if \(isRead\) onShown\(\)\s*\}, \[isRead\]\)/)
  })
})

describe('every answer goes through the D108 rule', () => {
  const checkIn = readFileSync(fileURLToPath(new URL('../src/checkin/CheckIn.tsx', import.meta.url)), 'utf8')
  // The body of one function inside CheckIn, up to its closing brace.
  const body = (name: string) => checkIn.match(new RegExp(`\\n  (?:async )?function ${name}(?:<T>)?\\([\\s\\S]*?\\n  \\}\\n`))?.[0] ?? ''

  it('all four kinds of answer save only from inside the rule', () => {
    const rules = {
      tapRating: 'repeatTap.tap(itemId, answers!.ratings[itemId], value, (next) => {',
      tapAnyBleeding: "repeatTap.tap('anyBleeding', answers!.bleeding.anyBleeding, value, (next) => {",
      tapKind: "repeatTap.tap('bleedingKind', current, value, (next) => {",
      tapPeriodStart: "repeatTap.tap('periodStart', answers!.bleeding.periodStart, value, (next) => {",
    }
    for (const [name, rule] of Object.entries(rules)) {
      const code = body(name)
      expect(code.split(rule), name).toHaveLength(2)
      expect(code.match(/\bsave\(/g), name).toHaveLength(1)
      expect(code.indexOf('save('), name).toBeGreaterThan(code.indexOf(rule))
    }
    // No other way to save an answer, and no other way to work out a clear.
    expect(checkIn.match(/(?<!function )\bsave\(/g)).toHaveLength(4)
    expect(checkIn).not.toContain('tapAnswer')
    // The answer buttons call these four and nothing else.
    const taps = [...checkIn.matchAll(/onTap: \(\) => (\w+)\(/g)].map((m) => m[1])
    expect(new Set(taps)).toEqual(new Set(Object.keys(rules)))
    expect(taps).toHaveLength(checkIn.match(/onTap: \(\) => /g)!.length - 1) // minus the type
  })

  it('what is said about a save changes only when something is saved, so an ignored tap leaves it alone', () => {
    for (const change of ['saves.begin(', 'saves.worked(', 'saves.failed(', 'saves.readAgain(begunByThen, stored)', "tell('Saved')", 'tell(NOT_SAVED)']) {
      expect(checkIn.split(change), change).toHaveLength(2)
      expect(body('save'), change).toContain(change)
    }
  })
})
