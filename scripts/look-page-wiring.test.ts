// D199, D201: how "Look and feel" is wired. Its rules are tested in src/look/themes.test.ts,
// src/storage/homeLayout.test.ts and scripts/theme-contrast.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this checks
// the code itself, like the other wiring tests.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const page = read('../src/look/LookPage.tsx')
const app = read('../src/app.tsx')
const css = read('../src/index.css')
const choose = page.slice(page.indexOf('const choose ='), page.indexOf('// As on the help page'))
const preview = page.slice(page.indexOf('function Preview()'))

describe('opening the app', () => {
  it('reads the colour before the first screen, together with the question file', () => {
    expect(app).toMatch(/await Promise\.all\(\[\s*getStoredQuestionnaire\(db\)\.catch\(\(\) => null\),\s*getTheme\(db\)\.catch\(\(\) => NORMAL_THEME\),\s*\]\)\s*showTheme\(theme, document\.documentElement\.classList\)[\s\S]*kind: 'ready', db, questionnaire/)
    expect(app.match(/showTheme\(/g)).toHaveLength(1)
  })
})

describe('choosing a colour', () => {
  it('goes through the write gate and the 5 second watch, and shows only once it is saved', () => {
    expect(choose).toContain('const saving = appWriteGate.run(() => saveTheme(db, next))\n    watch(saving)')
    expect(choose).toMatch(/saving\.then\(\s*\(\) => \{\s*show\(next\)/)
    expect(page.match(/\bshow\(/g)).toHaveLength(2) // after reading, and after a save that worked
    expect(page.match(/showTheme\(/g)).toHaveLength(1)
  })

  it('the last tap wins, and a quick second tap on the same colour does nothing', () => {
    expect(choose).toMatch(/if \(lastTapped\.current === next && !guard\.answer\(\(\) => \{\}\)\) return/)
    expect(choose).toMatch(/if \(wanted\.current === next\) return\s*wanted\.current = next/)
    expect(choose).not.toMatch(/next === theme/) // that would lose a tap made while another colour is saving
  })

  it('a failed save says so below the buttons, so none of them moves', () => {
    expect(choose).toMatch(/setNotSaved\(true\)\s*tell\(NOT_SAVED\)\s*readStored\(\)/)
    expect(page).toMatch(/<\/div>\s*\{notSaved && <p class="message message-problem">\{NOT_SAVED\}<\/p>\}\s*<nav class="nav">/)
  })

  it('screen readers hear which is chosen, and the ✓ always keeps its room', () => {
    expect(page).toContain('aria-pressed={name === theme}')
    expect(page.match(/role="status"/g)).toHaveLength(1)
    expect(css).toContain('.colour-tick { visibility: hidden;')
    // Only colours change, so nothing can move.
    expect(css).toContain(".colour[aria-pressed='true'] { border-color: var(--text); background: var(--theme-panel); }")
  })
})

describe('the picture', () => {
  it('can\'t be tapped, reached by keyboard or heard, and says it is a preview (D201)', () => {
    expect(preview).toContain('<div class="preview" aria-hidden="true">')
    expect(preview).not.toMatch(/<button|<a |<h\d|tabIndex|onClick/)
    expect(preview).toContain('<p class="preview-word">Preview</p>')
  })
})

it('no "Light or dark" yet, and new styles use relative text sizes and named colours only (D75)', () => {
  expect(page).not.toMatch(/light or dark|dark mode|text size/i)
  const part = css.slice(css.indexOf('/* ----- Look and feel'), css.indexOf('/* ----- Customise'))
  for (const size of part.match(/font-size:[^;]*/g)!) expect(size).toMatch(/^font-size:\s*[\d.]+rem$/)
  expect(part).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
})
