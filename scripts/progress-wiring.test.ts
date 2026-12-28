// D63, D94: the section names and progress bar on the question screen. The
// rules themselves are tested in src/checkin/flow.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like the other wiring tests.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const checkIn = read('../src/checkin/CheckIn.tsx')
const css = read('../src/index.css')

// The question screen: the last thing CheckIn draws.
const screen = checkIn.slice(checkIn.lastIndexOf('return (\n    <section class="screen lined">'))
// The part screen readers skip: from the progress block to the "Section" line.
const hiddenPart = screen.slice(screen.indexOf('<div class="progress"'), screen.indexOf('<p class="visually-hidden">'))

describe('progress on the question screen (D63, D94)', () => {
  it('the "N of M" counter is gone', () => {
    expect(checkIn).not.toMatch(/index \+ 1\}/)
    expect(checkIn).not.toMatch(/of \{steps\.length\}/)
  })

  it('the bar is worked out from the question on screen, never from the answers', () => {
    expect(checkIn.match(/barFill\(/g)).toHaveLength(1)
    expect(checkIn).toContain('barFill(questionnaire, currentKey)')
    expect(hiddenPart).not.toContain('answers')
  })

  it('screen readers skip the section row and the bar', () => {
    expect(hiddenPart).toMatch(/^<div class="progress" aria-hidden="true">/)
    expect(hiddenPart).toContain('class="section-row"')
    expect(hiddenPart).toContain('class="progress-bar"')
  })

  it('screen readers get one plain "Section" line, before the question', () => {
    const line = '<p class="visually-hidden">Section: {section}</p>'
    expect(screen.split(line)).toHaveLength(2)
    expect(screen.indexOf(line)).toBeLessThan(screen.indexOf('<h2 class="question">'))
  })

  it('nothing above the question announces itself after a tap', () => {
    const above = screen.slice(0, screen.indexOf('<h2 class="question">'))
    expect(above).not.toMatch(/aria-live|role=|statusCount/)
  })

  it('shows no numbers or ticks in the progress area', () => {
    expect(hiddenPart).not.toMatch(/\.length|index|✓|✔/)
    expect(hiddenPart.match(/\{[^}]*fill[^}]*\}/g)).toHaveLength(1) // only the bar's width
  })

  it('the bar is on the question screen only, not on "Done for today" or the list', () => {
    expect(checkIn.match(/class="progress-bar"/g)).toHaveLength(1)
    expect(screen).toContain('class="progress-bar"')
  })

  it('the note is drawn once, through its rule, above everything but the past-day bar', () => {
    expect(checkIn.match(/\{openingNote\}/g)).toHaveLength(1)
    expect(screen).toMatch(/^return \(\n\s*<section class="screen lined">\n\s*\{pastBar\}\n\s*\{showsSavesNote\(steps, currentKey\) && /)
  })

  it('the current section is bold, and names can wrap', () => {
    expect(css).toMatch(/\.section-current \{[^}]*font-weight: 700/)
    expect(css).toMatch(/\.section-row \{[^}]*flex-wrap: wrap/)
  })

  it('new styles use relative text sizes and colour variables only (D75)', () => {
    const names = ['saves-note', 'progress', 'section-row', 'section-name', 'section-current', 'progress-bar', 'progress-fill', 'answer-state']
    for (const name of names) {
      const body = css.match(new RegExp(`\\n\\.${name} \\{([^}]*)\\}`))?.[1]
      expect(body, name).toBeDefined()
      for (const size of body!.match(/font-size:[^;]*/g) ?? []) expect(size, name).toMatch(/^font-size:\s*[\d.]+r?em$/)
      expect(body, name).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
    }
  })
})
