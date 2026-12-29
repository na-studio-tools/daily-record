// D186: the colours, the fonts and the ruled lines. There is no screen-testing
// set-up (it would need a new package), so this checks the code itself.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const src = fileURLToPath(new URL('../src', import.meta.url))
const read = (path: string) => readFileSync(join(src, path), 'utf8')
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')
const css = withoutComments(read('index.css'))
const theme = withoutComments(read('theme.css'))
const app = read('app.tsx')
const screens = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.tsx'))

describe('colours', () => {
  it('are written once, by name, in theme.css', () => {
    const colour = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i
    expect(theme).toMatch(colour)
    expect(css).not.toMatch(colour)
    for (const path of screens) expect(read(path), path).not.toMatch(colour)
  })

  it('every name that is used exists', () => {
    const names = new Set([...(theme + css).matchAll(/(--[\w-]+):/g)].map((m) => m[1]))
    // Measured on the screen: the bar's height, how far the spacing is closed up, where the menu goes, the note's size.
    for (const path of ['checkin/QuestionFrame.tsx', 'Menu.tsx', 'notes/NotePage.tsx']) {
      for (const [, name] of read(path).matchAll(/setProperty\('(--[\w-]+)'/g)) names.add(name)
    }
    const used = [theme, css, ...screens.map(read)].flatMap((text) => [...text.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))
    expect(used.filter((name) => !names.has(name))).toEqual([])
  })

  it('one switch changes the pair for a past day, and nothing else uses them (D204)', () => {
    expect(theme).toMatch(/\.past-day \{\s*--panel: var\(--past-panel\);\s*--accent: var\(--past-accent\);\s*\}/)
    expect(app.match(/past-day'/g)).toHaveLength(1)
    expect(app).toContain("<main class={(onCheckIn || onNote) && pastDay !== null ? 'past-day' : undefined} ")
    expect(css + screens.map(read).join('')).not.toMatch(/--(past|today)-/)
  })

  it('on a past day, "All questions" gets the outline of "Back", so grey doesn\'t look switched off (D204)', () => {
    expect(css).toMatch(/\nbutton \{[^}]*border: 2px solid var\(--border\);/)
    expect(css).toContain('.past-day .bottom-buttons .bottom-middle { border-color: var(--border); }')
    // Only its colour: it always has an outline, so its size and place stay the same.
    expect(css).toContain('.bottom-buttons .bottom-middle { border-color: transparent; background: var(--panel); }')
  })

  it('the boxes on Home and the reminder take the theme\'s second colour; "saved" and "it worked" stay green (D205)', () => {
    const uses = (name: string) => css.split('}').filter((rule) => rule.includes(`var(${name})`)).map((rule) => rule.split('{')[0].trim())
    expect(uses('--box')).toEqual(['.note-button', '.block', '.preview .preview-box', '.backup-reminder'])
    expect([...uses('--good'), ...uses('--good-text')]).toEqual(['.message-ok', '.answer-saved'])
    expect(css).toContain('.backup-reminder .link-button { color: var(--text); }') // "Why?"
  })

  it('the drawings: each part is named after what it is, not after a colour', () => {
    const used = new Set([...read('Greeting.tsx').matchAll(/fill-(\w+)/g)].map((m) => m[1]))
    expect([...used].sort()).toEqual(['card', 'cover', 'flower', 'label', 'leaf', 'mug', 'pot', 'ribbon'])
    expect(css).toContain('.fill-mug, .fill-cover, .fill-leaf { fill: var(--drawing-main); }')
    expect(css).toContain('.fill-flower, .fill-ribbon { fill: var(--drawing-second); }')
    expect(css).toContain('.fill-pot, .fill-label { fill: var(--drawing-plain); }')
  })

  it('something going wrong always has a border, not colour alone', () => {
    for (const block of css.split('}').filter((rule) => rule.includes('background: var(--warn-bg)'))) {
      expect(block).toMatch(/border(-color)?: [^;]*var\(--warn-border\)/)
    }
  })
})

describe('fonts', () => {
  it('come from the app itself, and are used only when they were ready in time', () => {
    const urls = [...css.matchAll(/url\('([^']*)'\)/g)].map((m) => m[1])
    expect(urls).toEqual(['./fonts/literata-latin-600-normal.woff2', './fonts/nanum-pen-script-latin-400-normal.woff2'])
    expect(css.match(/'Literata'/g)).toHaveLength(2) // the font itself, and under its mark
    expect(css).toContain(".has-literata { --font-title: 'Literata', Georgia, serif; }")
    expect(css).toContain(".has-nanum-pen { --font-greeting: 'Nanum Pen Script', cursive; }")
  })

  it('are chosen before the first screen shows', () => {
    expect(app).toMatch(/const fontsChosen = chooseFonts\([\s\S]*await fontsChosen\n[\s\S]*kind: 'ready', db, questionnaire/)
  })
})

describe('"Get help now"', () => {
  it('is plain: the device\'s own font, no lines, no greeting, no drawing', () => {
    expect(css).toContain('.help h2 { font-family: inherit; font-weight: 700; }')
    expect(read('HelpPage.tsx')).not.toMatch(/lined|sheet|greeting|svg/i)
  })
})
