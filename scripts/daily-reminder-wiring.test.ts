// D227, D229, D231: the "Daily reminder" page. Its place in the menu is tested in
// menu-wiring.test.ts, its title in title-wiring.test.ts, and its way back in
// src/checkin/comingBack.test.ts.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const code = read('../src/DailyReminderPage.tsx')
const page = code.slice(code.indexOf('<section'), code.indexOf('</section>'))

it('has exactly the approved words, in order', () => {
  const words = [...page.matchAll(/<(h2|h3|p|li|button)\b[^>]*>([^<]*)<\/\1>/g)].map((m) => `${m[1]}: ${m[2].replace(/\s+/g, ' ').trim()}`)
  expect(words).toEqual([
    'h2: Daily reminder',
    "p: Your phone's calendar can remind you to check in each day.",
    'h3: Set it up yourself',
    'li: In your phone\'s calendar, add an event called "Daily check-in".',
    'li: Choose a time and set it to repeat every day.',
    'li: Set an alert for the time of the event, then save.',
    "p: Anyone who can see your calendar will see the event's name, but never your answers.",
    'h3: To change or stop it',
    "p: Open the event in your calendar, then change the time or delete it. If your phone asks, choose all future events. This app can't change or remove it for you.",
    'button: Back',
  ])
  // Numbered by the browser, so screen readers hear the numbers too.
  expect(page).toMatch(/<ol class="steps">(\s*<li>[^<]*<\/li>){3}\s*<\/ol>/)
  expect(page).toContain('<p class="note">Anyone who can see')
})

it('the same page on every device: it stores nothing, asks nothing and has only "Back"', () => {
  expect(page.match(/<(button|input|a)\b/g)).toEqual(['<button'])
  expect([...code.matchAll(/^import .* from '(.*)'/gm)].map((m) => m[1])).toEqual(['preact/hooks'])
  expect(code).not.toMatch(/navigator|storage|indexedDB/i)
})

it('looks like the other pages to read, with relative sizes only (D75, D230)', () => {
  expect(page).toContain('<section class="screen reading">')
  expect(read('../src/index.css')).toMatch(/\.steps \{ padding-left: [\d.]+rem; \}/)
})
