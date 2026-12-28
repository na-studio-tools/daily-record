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

  it('in the check-in, only the answer buttons, "Back to today" (D103) and "Past days" on the list (D104) use the guard', () => {
    const clickLines = checkIn.split('\n').filter((line) => line.includes('onClick='))
    const guarded = clickLines.filter((line) => line.includes('guard'))
    expect(guarded.map((line) => line.match(/guard\.answer\([^)]*\)/)?.[0])).toEqual([
      'guard.answer(onBackToToday)', 'guard.answer(onPastDays)', 'guard.answer(c.onTap)',
    ])
    // Back, Next, the list entries and "Close list" (D65) are not guarded.
    expect(clickLines.length).toBeGreaterThan(guarded.length)
    for (const line of clickLines.filter((l) => /\b(back|next|goTo|onListClosed|closeList)\b/.test(l))) {
      expect(line).not.toContain('guard')
    }
  })

  it('All questions and Get help now (in app.tsx) never use the guard', () => {
    // One link in app.tsx is guarded: the TEST banner's (D88). Nothing else is.
    const guarded = app.split('\n').filter((line) => line.includes('onClick=') && /guard/i.test(line))
    expect(guarded).toHaveLength(1)
    expect(guarded[0]).toContain('banner-link')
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

  it('"Saved" changes only when something is saved, so an ignored tap leaves it alone', () => {
    const inSave = body('save').match(/showStatus\(/g) ?? []
    expect(inSave).toHaveLength(2) // saved, failed
    expect(checkIn.match(/(?<!function )\bshowStatus\(/g)).toHaveLength(2)
  })
})
