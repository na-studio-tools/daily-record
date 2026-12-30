// D65: the "All questions" list has a close button (×) pinned to the top,
// with the accessible label "Close list", and no button at the bottom.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like tap-guard-wiring and backup-reminder-wiring.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { wrongTextSizes } from './css-rules.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const checkIn = read('../src/checkin/CheckIn.tsx')
const css = read('../src/index.css')

// The code that draws the list: from `if (showList)` to the end of its return.
const list = checkIn.slice(checkIn.indexOf('if (showList)'), checkIn.indexOf('// ----- "Done"'))

// One CSS rule's body, e.g. rule('.list-head') -> "position: sticky; ...".
function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `CSS rule ${selector}`).toBeGreaterThan(-1)
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
}

describe('"All questions" close button (D65)', () => {
  it('has no "Back to the question" button any more', () => {
    expect(checkIn).not.toContain('Back to the question')
    expect(list).not.toContain('class="nav"')
  })

  it('has exactly one close button, labelled "Close list", that closes the list', () => {
    const closeButtons = list.match(/<button[^>]*aria-label="Close list"[^>]*>/g) ?? []
    expect(closeButtons).toHaveLength(1)
    expect(closeButtons[0]).toContain('class="close-button"')
    expect(closeButtons[0]).toContain('onClick={closeList}')
    expect(checkIn).toMatch(/const closeList = \(\) => \{\s*onCloseList\(\)/)
    // The × itself is hidden from screen readers; the label says what it does.
    expect(list).toContain('<span aria-hidden="true">×</span>')
  })

  it('the close button sits in the top bar, above the list of questions', () => {
    const head = list.indexOf('<div class="list-head">')
    expect(head).toBeGreaterThan(-1)
    expect(list.indexOf('aria-label="Close list"')).toBeGreaterThan(head)
    expect(list.indexOf('aria-label="Close list"')).toBeLessThan(list.indexOf('<ol class="question-list">'))
  })

  it('the close button is never blocked by the double-tap guard (D52)', () => {
    // Only the questions are guarded (D186).
    expect(list.match(/guard\.[^\n]*/g)).toEqual(['guard.answer(() => goTo(entry.key))}>'])
    expect(checkIn.slice(checkIn.indexOf('const closeList'), checkIn.indexOf('if (showList)'))).not.toContain('guard')
  })

  it('its questions ignore a double-tap on the button that opened it, which is over them (D186)', () => {
    expect(list.match(/class="list-entry"[^>]*=> [^\n]*/g)).toEqual(['class="list-entry" onClick={() => guard.answer(() => goTo(entry.key))}>'])
    // Opening the list starts the 0.4 seconds, from the top of the page.
    expect(checkIn).toMatch(/guard\.screenOpened\(\)\s*\}, \[[^\]]*\bshowList\b[^\]]*\]\)/)
    expect(checkIn).toMatch(/const openList = \(\) => \{\s*onShowList\(\)\s*window\.scrollTo\(0, 0\)/)
  })

  it('opening it moves keyboards and screen readers to its heading, because the button is gone', () => {
    expect(list).toContain('<h2 ref={listHeading} tabIndex={-1}>')
    expect(checkIn).toMatch(/if \(!showList\) return\s*listHeading\.current\?\.focus\(\{ preventScroll: true \}\)/)
  })

  it('closing the list re-arms the guard on the question screen it returns to (D52)', () => {
    expect(checkIn).toMatch(/guard\.screenOpened\(\)\s*\}, \[[^\]]*\bshowList\b[^\]]*\]\)/)
  })

  it('the list shows the open day only, built from that day\'s answers (D16)', () => {
    expect(list).toContain('questionList(steps, answers, wording)')
    expect(list.match(/questionList\(/g)).toHaveLength(1)
  })

  it('the top bar sticks to the top with a solid background', () => {
    const head = rule('.list-head')
    expect(head).toMatch(/position:\s*sticky/)
    expect(head).toContain('top: var(--top-room);') // below the two floating buttons (D261)
    expect(head).toMatch(/background:\s*var\(--bg\)/)
  })

  it('the close button has a large tap target (at least 54px each way)', () => {
    const button = rule('.close-button')
    expect(button).toMatch(/min-width:\s*54px/)
    expect(button).toMatch(/min-height:\s*54px/)
  })

  it('new styles use relative text sizes and colour variables only (D75)', () => {
    for (const selector of ['.list-head', '.list-head h2', '.close-button']) {
      const body = rule(selector)
      expect(wrongTextSizes(`${selector} {${body}}`)).toEqual([])
      expect(body, selector).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
    }
  })

  it('no parent of the list sets an overflow that would stop the bar sticking', () => {
    // On .visually-hidden, "clip" on <main> for the ruled lines (D186), the one kind
    // of overflow that leaves sticky bars alone, and the menu (D189): in it, and on
    // the page behind it only while it is open. And words of a note that are shown on
    // their own (D256), which have nothing pinned in them.
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const overflowRules = withoutComments.split('\n').map((line) => line.trim()).filter((line) => /overflow/.test(line) && !/overflow-wrap: (break-word|normal);/.test(line)) // about breaking words
    expect(overflowRules).toEqual([
      '@supports (overflow: clip) {',
      'main { position: relative; isolation: isolate; overflow: clip; }',
      'overflow: hidden;', // .menu
      'html:has(.menu[open]) { overflow: hidden; }',
      'overflow-y: auto;', // .menu-scroll
      '.kept-words { overflow-wrap: anywhere; white-space: pre-wrap; }', // not "overflow" at all
      '.note-problem .kept-words { max-height: 216px; overflow-y: auto; }',
      expect.stringMatching(/^\.visually-hidden/),
    ])
  })
})
