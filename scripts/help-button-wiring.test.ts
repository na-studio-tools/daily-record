// D88: "Get help now" is in the header of every screen except the help page
// itself, and nothing takes its place there.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like the other wiring tests.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const help = read('../src/HelpPage.tsx')
const css = read('../src/index.css')
const header = app.slice(app.indexOf('<header class="top">'), app.indexOf('</header>'))

describe('"Get help now" in the header (D88)', () => {
  it('is hidden on the help page only, so it stays on every other screen', () => {
    expect(header).toMatch(/\{view !== 'help' && \(\s*<button type="button" class="top-button help-button" onClick=\{\(\) => setView\('help'\)\}>\s*Get help now\s*<\/button>\s*\)\}/)
    expect(app.match(/help-button/g)).toHaveLength(1)
  })

  it('the only other header button, "All questions", is not on the help page either', () => {
    expect(header.match(/<button/g)).toHaveLength(2)
    expect(header).toMatch(/\{onCheckIn && \(\s*<button/)
    expect(app).toContain("const onCheckIn = ready !== null && (view === 'checkin' || view === 'list')")
  })

  it('its space stays empty on the help page, so the header does not jump', () => {
    expect(header).toContain("view === 'help' ? 'top-buttons top-buttons-empty' : 'top-buttons'")
    // Two 2.75rem buttons and the 0.4rem gap between them.
    expect(css).toMatch(/\.top-buttons \{[^}]*gap: 0\.4rem/)
    expect(css).toMatch(/\.top-button \{[^}]*min-height: 2\.75rem/)
    expect(css).toMatch(/\.top-buttons-empty \{[^}]*min-height: 5\.9rem/)
  })

  it('a double-tap cannot open Setup through the TEST banner', () => {
    expect(app).toMatch(/banner-link" onClick=\{\(\) => bannerGuard\.answer\(\(\) => setView\('setup'\)\)\}/)
    expect(app).toMatch(/bannerGuard\.screenOpened\(\)\s*\}, \[bannerGuard, view, pastDay\]\)/)
  })

  it('the help page keeps its own way back, to the check-in left open underneath', () => {
    expect(help.match(/<button/g)).toHaveLength(1)
    expect(help).toContain('<button type="button" onClick={onClose}>Back to check-in</button>')
    expect(app).toContain("<HelpPage onClose={() => setView('checkin')} />")
    expect(app).toContain('<div hidden={!onCheckIn}>') // hidden, not closed
  })

  it('opening help moves keyboards and screen readers to its heading', () => {
    expect(help).toContain('<h2 ref={heading} tabIndex={-1}>')
    expect(help).toContain('heading.current?.focus({ preventScroll: true })')
  })

  it('the help page wording and phone links are unchanged (D70)', () => {
    const text = help.slice(help.indexOf('<section')).replace(/\{' '\}/g, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ')
    expect(text).toContain("Get help now If you're in danger or might act on thoughts of harming yourself, call 999 or go to A&amp;E. To talk to someone now: Samaritans, call 116 123 (free, any time). Back to check-in")
    expect(help.match(/href="[^"]*"/g)).toEqual(['href="tel:999"', 'href="tel:116123"'])
  })
})
