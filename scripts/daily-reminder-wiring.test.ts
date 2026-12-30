// D227, D229, D231, D236: the "Daily reminder" page. Its place in the menu is tested in
// menu-wiring.test.ts, its title in title-wiring.test.ts, its way back in
// src/checkin/comingBack.test.ts, the button's rules in src/dailyReminder.test.ts, and the
// calendar file in offline-worker.test.ts.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ReminderWords } from '../src/DailyReminderPage.tsx'
import { NO_TIME, NOT_ADDED } from '../src/dailyReminder.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const code = read('../src/DailyReminderPage.tsx')
const app = read('../src/app.tsx')
const add = code.slice(code.indexOf('function AddToCalendar'))

// Every heading, paragraph and step, with its words, in order.
type Drawn = { type?: unknown; props?: { children?: unknown; class?: string } }
function words(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(words)
  const { type, props } = (node ?? {}) as Drawn
  if (typeof type === 'string' && ['p', 'h3', 'li'].includes(type)) return [`${type}${props!.class ? `.${props!.class}` : ''}: ${props!.children}`]
  return props ? words(props.children) : []
}

const STEPS = [
  'li: In your phone\'s calendar, add an event called "Daily check-in".',
  'li: Choose a time and set it to repeat every day.',
  'li: Set an alert for the time of the event, then save.',
]
const CHANGE = [
  'h3: To change or stop it',
  "p: Open the event in your calendar, then change the time or delete it. If your phone asks, choose all future events. This app can't change or remove it for you.",
]

describe('the approved words, in order', () => {
  it('by hand', () => {
    expect(words(ReminderWords({ hasButton: false }))).toEqual([
      "p: Your phone's calendar can remind you to check in each day.",
      'h3: Set it up yourself',
      ...STEPS,
      "p.note: Anyone who can see your calendar will see the event's name, but never your answers.",
      ...CHANGE,
    ])
  })

  it('with the button', () => {
    expect(words(ReminderWords({ hasButton: true, children: 'THE BUTTON' }))).toEqual([
      "p: Your phone's calendar can remind you to check in each day.",
      'p.note: It\'s called "Daily check-in". Anyone who can see your calendar will see that name, but never your answers.',
      'h3: Or set it up yourself',
      ...STEPS,
      ...CHANGE,
      'p: To add it again here with a new time, delete the old one first. Otherwise you may get two.',
    ])
    // The time and the button come straight after the first line.
    expect(code).toMatch(/check in each day\.<\/p>\s*\{children\}/)
    expect(add).toMatch(/<label for="reminder-time">Time<\/label>\s*<input id="reminder-time" type="time" [^>]*defaultValue=\{FIRST_TIME\}/)
    expect(add).toMatch(/<button type="button" class="wide main-button" [^\n]*>Add to my calendar<\/button>/)
    expect(code.match(/main-button/g)).toHaveLength(1)
  })

  it('the line about the phone\'s own question: straight below the button, above any message, and only where the button is (D250)', () => {
    const line = "<p class=\"note\">Your phone may ask to show a calendar invite from this app's web address. You can allow it.</p>"
    const order = ['>Add to my calendar</button>', line, '<p class="visually-hidden" role="status">', '{problem.text && <p class="message'].map((part) => add.indexOf(part))
    expect(order).not.toContain(-1)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
    expect(add.slice(order[0], order[1])).not.toMatch(/<(p|div|h3|input)\b/) // nothing between the two
    expect(code.split('calendar invite')).toHaveLength(2) // once, in the part that has the button
    expect(code).toContain('{hasButton && <AddToCalendar ')
    expect(code.match(/<AddToCalendar\b/g)).toHaveLength(1)
    for (const hasButton of [true, false]) expect(words(ReminderWords({ hasButton })).join()).not.toContain('invite')
  })

  it('the two messages', () => {
    expect([NO_TIME, NOT_ADDED]).toEqual(['Choose a time first.', 'Nothing was added. You can use the steps below instead.'])
  })

  it('never say that a reminder is set', () => {
    expect(code.replace(/^\s*\/\/.*$/gm, '') + NO_TIME + NOT_ADDED).not.toMatch(/reminder (is|was|has been)|is set|added to your/i)
  })
})

describe('how it works', () => {
  it('whether it has the button is asked when the menu opens, and decided before the page is drawn', () => {
    expect(app).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(showsMenu\) reminderOffer\.current = offerButton\(navigator, offline\.canMakeReminder\)\s*\}, \[showsMenu\]\)/)
    expect(app).toContain('<DailyReminderPage offer={reminderOffer.current} onClose={back} />')
    expect(code).toContain('useState<boolean | null>(offer === false ? false : null)')
    expect(code).toContain('{hasButton === null ? <p class="loading">Loading…</p> : (')
    expect(code.match(/setHasButton\(/g)).toHaveLength(1)
  })

  it('a tap waits for saves and asks the worker again, by the tested rules, and opens in the same tab', () => {
    expect(add).toContain('savesDone: appWriteGate.savesDone,')
    expect(add).toContain('canMakeFile: offline.canMakeReminder,')
    expect(add).toContain('open: (address) => window.location.assign(address),')
    expect(add).toContain('onClick={() => adding.tap(field.current!.value)}')
    expect(add).toContain('adding.close()')
    expect(add.match(/adding\.cameBack\(\)/g)).toHaveLength(1)
    for (const event of ['visibilitychange', 'pageshow']) expect(add).toContain(`addEventListener('${event}', onReturn)`)
  })

  it('a message is said once, goes when the time changes, and makes "Back" wait 0.4 seconds', () => {
    expect(add.match(/role="status"/g)).toHaveLength(1)
    expect(add).toContain('{problem.text && <p class="message message-problem" aria-hidden="true">{problem.text}</p>}')
    expect(add).toContain('onInput={() => show(null)}')
    expect(add).toContain('useLayoutEffect(onMove, [problem.text])')
    expect(code).toContain('onMove={() => guard.screenOpened()}')
    expect(code).toContain('<button type="button" onClick={() => guard.answer(onClose)}>Back</button>')
  })

  it('stores nothing', () => {
    for (const file of [code, read('../src/dailyReminder.ts')]) {
      expect(file.replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/indexedDB|localStorage|sessionStorage|TrackerDatabase|settings\.ts|\.run\(/)
    }
  })
})

it('looks like the other pages to read, with relative sizes and named colours only (D75, D230)', () => {
  expect(code).toContain('<section class="screen reading">')
  expect(code).toMatch(/<ol class="steps">(\s*<li>[^<]*<\/li>){3}\s*<\/ol>/) // numbered by the browser, so screen readers hear the numbers
  const css = read('../src/index.css')
  expect(css).toMatch(/\.steps \{ padding-left: 28px; \}/)
  const field = /\.reminder-time input \{([^}]*)\}/.exec(css)![1]
  expect(field).toContain('font-size: max(16px, 1rem);') // under 16px an iPhone zooms in
  expect(field).toContain('min-height: 54px;')
  expect(field).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
})
