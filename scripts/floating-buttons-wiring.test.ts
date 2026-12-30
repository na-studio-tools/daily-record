// D261, D263: the menu and "Get help now" float over the page. How they look and what they
// cover was checked in a browser; these tests keep the rules in the code.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cssRules } from './css-rules.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const css = read('../src/index.css')
const app = read('../src/app.tsx')
const menu = read('../src/Menu.tsx')
const rules = cssRules(css)
const bodies = (selector: string) => rules.filter(([name]) => name === selector).map(([, body]) => body)

describe('the two buttons', () => {
  it('stay at the top, above everything else on the page, with nothing behind them', () => {
    const [row] = bodies('.top')
    expect(row).toMatch(/position: sticky;\s*z-index: 3;\s*top: var\(--top-gap\);\s*bottom: calc\(var\(--bar-room, 0px\) \+ 9px\);/)
    expect(row).not.toMatch(/background|shadow|border/)
    for (const [name, body] of rules) if (!name.startsWith('.top')) expect(Number(/z-index: (-?\d+)/.exec(body)?.[1] ?? 0), name).toBeLessThan(3)
  })
  it('a tap between them reaches the page', () => {
    expect(bodies('.top')[0]).toContain('pointer-events: none;')
    expect(bodies('.top button')[0]).toContain('pointer-events: auto;')
  })
  it('the menu is a circle, as high as "Get help now", with the same outline', () => {
    const [circle] = bodies('.menu-button')
    expect(circle).toMatch(/width: 46\.8px;\s*height: 46\.8px;/)
    expect(circle).toContain('border-radius: 50%;')
    expect(circle).not.toMatch(/border:|background|margin: /)
    expect(bodies('.top-button')[0]).toContain('min-height: 46.8px;')
    expect(bodies('.top-button')[0]).not.toMatch(/border:|background/)
    expect(menu).toContain('class="menu-button menu-close"') // × has the same circle
  })
  it('are see-through only with a blur, and solid if the phone asks for it', () => {
    const at = (text: string) => { expect(css, text).toContain(text); return css.indexOf(text) }
    const order = [
      at('.top button { background: var(--card);'),
      at('@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n  .top button { background: var(--floating);'),
      at('@media (prefers-contrast: more), (prefers-reduced-transparency: reduce) {\n  .top button { background: var(--card); -webkit-backdrop-filter: none; backdrop-filter: none; }'),
    ]
    expect(order).toEqual(order.toSorted((a, b) => a - b))
    // The named exception to "no see-through or blurred bars" is for these two only.
    expect(css.match(/var\(--floating\)/g)).toHaveLength(1)
    expect(rules.filter(([, body]) => /backdrop-filter/.test(body)).map(([name]) => name)).toEqual(['.top button', '.top button'])
  })
  it('the menu\'s × and "Get help now" are outside the part that scrolls', () => {
    expect(menu.indexOf('class="top menu-top"')).toBeLessThan(menu.indexOf('<div class="menu-scroll">'))
    expect(menu.slice(menu.indexOf('<div class="menu-scroll">'))).not.toMatch(/help-button|menu-close/)
    expect(bodies('.menu-top')[0]).toContain('position: absolute; top: var(--menu-row);')
    expect(bodies('.menu-panel')[0]).toContain('--menu-row: max(var(--menu-top, 0px), var(--top-gap));')
  })
})

describe('what is under them', () => {
  it('the title of a list is pinned below them, solid up to the top of the screen', () => {
    expect(bodies('.list-head')[0]).toContain('top: var(--top-room);')
    expect(bodies('.list-head::before')[0]).toMatch(/bottom: calc\(100% - 1px\); height: calc\(var\(--top-room\) \+ 1px\); background: inherit;/)
  })
  it('nothing a keyboard reaches is left behind them, on the page and in the menu', () => {
    expect(bodies(':root')[0]).toContain('scroll-padding-top: calc(var(--top-room) + 8px);')
    expect(bodies('.menu-scroll')[0]).toContain('scroll-padding-top: calc(var(--menu-row) + 54px);')
    expect(app).toContain('useEffect(keepClearOfTopButtons, [])')
    // Only for something that can be pressed or typed in, or the page would move after a tap.
    expect(read('../src/topButtons.ts')).toContain("item?.matches('button:focus-visible, a:focus-visible, .keyboard-in-use :is(input, textarea)')")
  })
  it('the note\'s box scrolls to below them while someone types, if it fits', () => {
    expect(read('../src/notes/NotePage.tsx')).toContain('topButtonsEnd() + 8')
  })
})

describe('"Back" returns to the same place on the page (D263)', () => {
  it('after "Get help now", and after a page from the menu', () => {
    expect(app).toContain("const toHelp = () => toPageAndBack('help', 'help')")
    expect(app.match(/=\{toHelp\}/g)).toHaveLength(2) // at the top of the page, and in the menu
    expect(app).toContain("else if (isUnderneath(view)) toPageAndBack(item, 'underneath')")
    expect(app.match(/toPageAndBack\(/g)).toHaveLength(2)
    // Where the person was is noted before the page changes.
    expect(app).toMatch(/const here = samePlace\.here\(\)\s*toPage\(page\)\s*samePlace\.keep\(kept, here\)/)
  })
  it('not from one question to the next, "Look and feel", the note, or "Back to Home"', () => {
    expect(app).toMatch(/if \(view === 'help'\) samePlace\.goBackTo\('help'\)\s*else if \(view !== 'look' && !isUnderneath\(view\)\) samePlace\.goBackTo\('underneath'\)/)
    expect(app.match(/samePlace\.goBackTo\(/g)).toHaveLength(2)
    expect(read('../src/checkin/CheckIn.tsx')).not.toContain('samePlace')
  })
  it('not after a new check-in day, a restore, or another question file', () => {
    expect(app).toMatch(/if \(next\.today\.date === today\.date\) return\s*samePlace\.forgetAll\(\)/)
    expect(app).toMatch(/const replaceCheckIns = \(\) => \{\s*samePlace\.forgetAll\(\)/)
  })
  it('and the page ignores taps for 0.4 seconds after it has moved (D194)', () => {
    expect(app).toContain('createSamePlace(() => pageGuard.screenOpened())')
  })
})
