// D52: Next, Back, All questions, Past days and Get help now are never blocked by the
// double-tap guard (src/checkin/tapGuard.ts). The guard itself is tested in
// src/checkin/tapGuard.test.ts.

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
