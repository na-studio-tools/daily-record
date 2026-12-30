// D63, D94, D186: the three section bars, the line above the question and the
// bottom bar. The rules themselves are tested in src/checkin/flow.test.ts and
// saveState.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like the other wiring tests.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { EARLIER_NOT_SAVED, EARLIER_NOT_SAVED_NAME, NOT_SAVED } from '../src/checkin/flow.ts'
import { wrongTextSizes } from './css-rules.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const checkIn = read('../src/checkin/CheckIn.tsx')
const frame = read('../src/checkin/QuestionFrame.tsx')
const css = read('../src/index.css')

// The question screen: the last thing CheckIn draws.
const screen = checkIn.slice(checkIn.lastIndexOf('return (\n    <section class="screen">'))
// The panel, and the part of it that screen readers skip.
const panel = frame.slice(frame.indexOf('export function SectionPanel'), frame.indexOf('// D188: everything below the panel'))
const hiddenPart = panel.slice(panel.indexOf('<div class="sections"'), panel.indexOf('<p class="visually-hidden">'))

describe('progress on the question screen (D63, D94, D186)', () => {
  it('there is no "N of M" counter', () => {
    expect(checkIn + frame).not.toMatch(/index \+ 1\}/)
    expect(checkIn + frame).not.toMatch(/of \{steps\.length\}/)
  })

  it('the bars are worked out from the question on screen, never from the answers', () => {
    expect(checkIn.match(/sectionBars\(/g)).toHaveLength(1)
    expect(checkIn).toContain('<SectionPanel bars={sectionBars(questionnaire, currentKey) ?? []} />')
    expect(panel).not.toMatch(/answer(s|ed)\b(?!\.)/i)
  })

  it('screen readers skip the bars and their names', () => {
    expect(hiddenPart).toMatch(/^<div class="sections" aria-hidden="true">/)
    expect(hiddenPart).toContain('class="section-bar"')
    expect(hiddenPart).toContain("'section-name'")
  })

  it('screen readers get one plain "Section" line, before the question', () => {
    expect(panel.match(/<p class="visually-hidden">Section: \{bars\.find\(\(bar\) => bar\.isCurrent\)\?\.name\}<\/p>/g)).toHaveLength(1)
    expect(screen.indexOf('<SectionPanel ')).toBeGreaterThan(-1)
    expect(screen.indexOf('<SectionPanel ')).toBeLessThan(screen.indexOf('<h2 class="question">'))
  })

  it('nothing above the question announces itself after a tap', () => {
    const above = screen.slice(0, screen.indexOf('<h2 class="question">'))
    expect(above + panel).not.toMatch(/aria-live|role=|heard/)
  })

  it('shows no numbers or ticks in the progress area', () => {
    expect(hiddenPart).not.toMatch(/\.length|index|✓|✔/)
    expect(hiddenPart.match(/bar\.fill/g)).toHaveLength(1) // only the bar's width
  })

  it('the bars are on the question screen only, not on "Done" or the list', () => {
    expect(checkIn.match(/<SectionPanel /g)).toHaveLength(1)
    expect(screen).toContain('<SectionPanel ')
  })

  it('the note is drawn once, through its rule, first below the panel', () => {
    expect(checkIn.match(/\{openingNote\}/g)).toHaveLength(1)
    expect(screen).toMatch(/^return \(\n\s*<section class="screen">\n\s*<DayTab [^\n]*\n\s*<SectionPanel [^\n]*\n\s*<QuestionSheet [^\n]*\n\s*<div class="above-question">\n\s*\{showsSavesNote\(steps, currentKey\) && /)
  })

  it('the current section is bold, not colour alone', () => {
    expect(css).toMatch(/\.section-current \{[^}]*font-weight: 700/)
  })
})

describe('the line above the question (D186)', () => {
  it('says only what the tested rule allows, for the question on screen', () => {
    expect(checkIn).toContain('const statusLine = saves.statusLine(step.key, isAnswered(step, answers))')
    expect(checkIn.match(/✓ Saved'/g)).toHaveLength(1)
    expect(screen).toContain("{statusLine === 'not-answered' && 'Not answered yet'}")
    expect(screen).toContain("{statusLine === 'saved' && '✓ Saved'}")
  })

  it('has a fixed height, so the answers never move', () => {
    const rule = css.match(/\n\.answer-state \{([^}]*)\}/)![1]
    expect(rule).toMatch(/[^-]height: max\(66\.99px - var\(--closed-above, 0px\), 2\.3em\);[^\n]*\n\s*margin: 0;/) // 67px, less what is closed up
  })
})

describe('the spacing around the question (D188)', () => {
  const sheet = frame.slice(frame.indexOf('export function QuestionSheet'), frame.indexOf('// Fixed to the bottom of the screen.'))

  it('is worked out when a question opens, on coming back to it and when the window changes size, never after a tap or a save', () => {
    expect(sheet).toMatch(/useLayoutEffect\(\(\) => \{[\s\S]*\}, \[screenKey, isShown, answers\]\)/) // before the screen is drawn
    expect(sheet).toContain("window.addEventListener('resize', fit)")
    expect(sheet).not.toMatch(/ResizeObserver|failed|heard/)
    expect(checkIn).toContain('<QuestionSheet screenKey={currentKey} isShown={onScreen} answers={choices.length}>')
    expect(checkIn).not.toMatch(/closeUp|--closed/)
  })

  it('uses the tested sum, for six answers only, and does not count a "not saved" line', () => {
    expect(sheet.match(/closeUp\(/g)).toHaveLength(1)
    expect(sheet).toMatch(/if \(!isSix \|\|/)
    expect(sheet).toContain("sheet.querySelector('.bottom-buttons')")
  })

  it('a long answer label has the same room before and after it is chosen, so nothing moves', () => {
    expect(css).toMatch(/\n\.choice::after \{ content: '✓ chosen'; visibility: hidden; flex-shrink: 0;/)
    expect(css).toContain(".choice[aria-pressed='true']::after { visibility: visible; }")
  })
})

describe('the bottom bar (D186, D187)', () => {
  it('holds Back, All questions and Next, in that order, on the question screen only', () => {
    const bar = screen.slice(screen.indexOf('<BottomBar'), screen.indexOf('</BottomBar>'))
    expect([...bar.matchAll(/onClick=\{(\w+)\}/g)].map((m) => m[1])).toEqual(['back', 'openList', 'next'])
    expect(checkIn.match(/<BottomBar\b/g)).toHaveLength(1)
  })

  it('is fixed, solid, and as wide as the page column', () => {
    const rule = css.match(/\n\.bottom-bar \{([^}]*)\}/)![1]
    expect(rule).toMatch(/position: fixed;/)
    expect(rule).toMatch(/background: var\(--bg\);/)
    const width = (text: string) => text.match(/max-width: ([^;]*);\s*margin: 0 auto;/)?.[1]
    expect(width(rule)).toBe(width(css.match(/\nmain \{([^}]*)\}/)![1]))
  })

  it('both "not saved" lines sit above the buttons, so they do not move', () => {
    for (const line of ['class="not-saved"', 'class="not-saved not-saved-earlier"']) {
      expect(frame.split(line), line).toHaveLength(2)
      expect(frame.indexOf(line)).toBeLessThan(frame.indexOf('<nav class="bottom-buttons">'))
    }
  })

  it('"tap your answer again" is only ever on the question it belongs to', () => {
    expect(frame).toContain(`{failed?.kind === 'here' && <p class="not-saved" aria-hidden="true">{NOT_SAVED}</p>}`)
    expect(frame.match(/\{NOT_SAVED\}/g)).toHaveLength(1)
    expect(checkIn).toContain('if (saves.isNewest(mine) && shownKey.current === key) tell(NOT_SAVED)')
    expect(checkIn).toContain('saves.failedLine(currentKey, buildSteps(questionnaire, answers).map((s) => s.key))')
    expect(NOT_SAVED).toBe('Not saved. Tap your answer again.')
    expect(EARLIER_NOT_SAVED).toBe("An earlier answer wasn't saved")
    expect(EARLIER_NOT_SAVED_NAME).toBe("An earlier answer wasn't saved. Check it.")
    expect(frame).toMatch(/aria-label=\{EARLIER_NOT_SAVED_NAME\} onClick=\{onCheckEarlier\}>\s*\{EARLIER_NOT_SAVED\}\s*<\/button>/)
  })

  it('the page leaves room for it, measured, and never scrolls by itself after a save', () => {
    expect(frame).toContain("page.style.setProperty('--bar-room', `${room}px`)")
    expect(frame).toContain('new ResizeObserver(measure)')
    expect(css.match(/var\(--bar-room, 0px\)/g)).toHaveLength(3) // the page's end, keyboard scrolling, and the two floating buttons (D261)
    // The one scroll here is for a keyboard moving to something behind the bar.
    expect(frame.match(/scrollBy|scrollTo|scrollIntoView/g)).toEqual(['scrollBy'])
    expect(frame).toMatch(/if \(!item\?\.matches\(':focus-visible'\)[^\n]*\) return/)
    const save = checkIn.slice(checkIn.indexOf('function save<T>'), checkIn.indexOf('function keepBleeding'))
    expect(save).not.toMatch(/scroll/)
  })

  it('screen readers are told once after a tap, and nothing when only the question changes', () => {
    expect(frame).toContain('<p class="visually-hidden" role="status"><span key={heard.count}>{heard.text}</span></p>')
    expect((checkIn + frame).match(/role="status"/g)).toHaveLength(1)
    expect([...checkIn.matchAll(/(?<!function )\btell\(([^)]*)\)/g)].map((m) => m[1]).sort()).toEqual(["''", "''", "''", "'Saved'", 'EARLIER_NOT_SAVED_NAME', 'NOT_SAVED', 'text'])
    // The line about an earlier answer: once for each failed answer, only while a question shows.
    expect(checkIn).toContain('if (earlier === null || showList || !onScreen) return')
    expect(checkIn).toContain('if (others.every((key) => toldEarlier.current.includes(key))) return')
    expect(checkIn).toMatch(/function goTo\(key: string\) \{\s*setCurrentKey\(key\)\s*saves\.opened\(key\)\s*tell\(''\)/)
  })
})

it('new styles use relative text sizes and colour variables only (D75)', () => {
  const names = ['saves-note', 'above-question', 'words', 'panel', 'sections', 'section', 'section-bar', 'section-fill', 'section-name', 'section-current',
    'answer-state', 'answer-saved', 'question', 'bottom-bar', 'bottom-buttons', 'bottom-side', 'not-saved', 'not-saved-earlier', 'greeting', 'greeting-large', 'handwritten', 'greeting-button', 'greeting-small']
  for (const name of names) {
    const body = css.match(new RegExp(`\\n\\.${name} \\{([^}]*)\\}`))?.[1]
    expect(body, name).toBeDefined()
    expect(wrongTextSizes(`.${name} {${body}}`)).toEqual([])
    expect(body, name).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
  }
})
