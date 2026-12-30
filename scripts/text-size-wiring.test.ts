// D260, D262, D263: the words follow the phone's text size, and nothing else does. How it
// looks was checked in a browser at every size; these tests work out every text size in
// index.css, and keep the rules in the code.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LARGEST_BASE, NORMAL_BASE, SMALLEST_BASE } from '../src/textSize.ts'
import { cssRules, FIXED_ON_PURPOSE, wrongTextSizes } from './css-rules.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const css = read('../src/index.css')
const rules = cssRules(css)
const WIDTHS = [320, 375, 390, 430, 576]

// Works out a size such as min(1rem, max(18px, var(--page) * 0.05)) in px.
function inPixels(size: string, base: number, page: number): number {
  const sum = size
    .replaceAll('var(--page)', String(page))
    .replace(/([\d.]+)rem/g, (_, n) => `(${n} * ${base})`)
    .replace(/([\d.]+)px/g, '$1')
    .replace(/\bmin\(/g, 'Math.min(').replace(/\bmax\(/g, 'Math.max(')
  if (!/^[\d.\s()+*/,-]*$/.test(sum.replace(/Math\.(min|max)|clamp/g, ''))) throw new Error(`Can't work out ${size}`)
  return new Function('clamp', `return ${sum}`)((low: number, n: number, high: number) => Math.max(low, Math.min(n, high)))
}

const sizes = rules.flatMap(([selector, body]) => [...body.matchAll(/(?:font-size|--words): ([^;]+)/g)].map((m) => ({ selector, size: m[1] })))
  .filter(({ size }) => size !== 'var(--words)')
const isHandwriting = (selector: string) => /greeting-(large|wide)|\.greeting$|handwritten|note-title/.test(selector)
const isTextBox = (selector: string) => /reminder-time input|note-box/.test(selector)

it('the page starts at 18px, and every text size follows it, except the few that are fixed on purpose', () => {
  expect(css).toMatch(/\n {2}font: 18px\/1\.45 /)
  expect(wrongTextSizes(css)).toEqual([])
  for (const selector of FIXED_ON_PURPOSE) expect(rules.map(([name]) => name), selector).toContain(selector)
  expect(sizes.length).toBeGreaterThan(50)
})

it('only words are in rem: never a margin, padding, icon or the size of a button', () => {
  const others = rules.flatMap(([selector, body]) => body.split(';').map((line) => line.trim())
    .filter((line) => /\drem\b/.test(line) && !/^(font-size|line-height|--words|--row|--if-larger):/.test(line)).map((line) => `${selector} ${line}`))
  expect(others).toEqual([])
})

describe('every text size, at every width', () => {
  const each = (check: (at: (base: number) => number, name: string, selector: string) => void) => {
    for (const { selector, size } of sizes) for (const width of WIDTHS) check((base) => inPixels(size, base, width), `${selector} at ${width}`, selector)
  }
  it('is never under 13px, and never under 16px in a box to type in', () => {
    each((at, name, selector) => expect(at(SMALLEST_BASE), name).toBeGreaterThanOrEqual(isTextBox(selector) ? 16 : 13))
    expect(sizes.filter(({ selector }) => isTextBox(selector))).toHaveLength(2)
  })
  it('never gets smaller when the phone asks for larger', () => {
    each((at, name) => {
      let before = at(SMALLEST_BASE)
      for (let base = SMALLEST_BASE; base <= LARGEST_BASE; base += 0.5) {
        expect(at(base), name).toBeGreaterThanOrEqual(before)
        before = at(base)
      }
    })
  })
  it('handwriting never goes below its normal size (D263)', () => {
    const written = new Set<string>()
    each((at, name, selector) => {
      if (!isHandwriting(selector)) return
      written.add(selector)
      expect(at(SMALLEST_BASE), name).toBeCloseTo(at(NORMAL_BASE), 1)
    })
    expect(written.size).toBeGreaterThanOrEqual(5)
  })
})

it('words to read grow all the way: questions, answers, messages and "Get help now"', () => {
  for (const selector of ['.question', '.two-answers .question', '.choice-label', '.help > p', '.saves-note', '.greeting-button', '.note-under']) {
    const found = sizes.filter((s) => s.selector === selector)
    expect(found, selector).toHaveLength(1)
    expect(inPixels(found[0].size, 36, 320) / inPixels(found[0].size, 18, 320), selector).toBeCloseTo(2, 5)
  }
  // An answer's own words, and a message, have no size of their own: they are the page's.
  for (const [selector, body] of rules) if (/^\.(choice|choice-detail|message|message-problem)$/.test(selector)) expect(body, selector).not.toContain('font-size')
})

it('the bottom bar stays in one row: its words stop growing when the width is full', () => {
  const bar = sizes.find((s) => s.selector === '.bottom-bar')!.size
  expect(inPixels(bar, 36, 390)).toBeLessThan(27)
  expect(inPixels(bar, 18, 320)).toBe(18)
})

it('the calendar has seven equal columns, however large the words', () => {
  expect(css).toContain('grid-template-columns: repeat(7, minmax(0, 1fr));')
})

describe('another text size while the app is open (D262)', () => {
  it('whatever was measured is measured again, and the page ignores taps for a moment', () => {
    expect(read('../src/app.tsx')).toContain('useLayoutEffect(() => onTextSizeChange(() => pageGuard.screenOpened()), [pageGuard])')
    expect(read('../src/Menu.tsx')).toContain('onTextSizeChange(place)')
    const frame = read('../src/checkin/QuestionFrame.tsx')
    expect(frame).toContain('onTextSizeChange(fit)')
    expect(frame).toMatch(/onTextSizeChange\(\(\) => \{\s*width = 0\s*measure\(\)\s*\}\)/)
    expect(read('../src/notes/NotePage.tsx')).toContain('onTextSizeChange(() => fitBox(page.current!, box.current!))')
  })
})

describe('the phone\'s own size (D260, D263)', () => {
  const main = read('../src/main.tsx')
  const textSize = read('../src/textSize.ts')
  it('is read before the first screen is drawn, unless a hand test pretends another one', () => {
    const order = ['const isPretend = import.meta.env.DEV && startPretendTextSize(', 'if (!isPretend) followPhoneTextSize(navigator)', 'render(<App />'].map((text) => main.indexOf(text))
    expect(order).not.toContain(-1)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })
  it('there is one switch to turn it off', () => {
    expect(textSize.match(/FOLLOWS_PHONE/g)).toHaveLength(2) // the switch, and the one place it is used
    expect(textSize).toContain('if (!isOn || !isIPhoneOrIPad(device)) return')
  })
  it('the box that reads it is measurable, but nobody meets it, and it makes the page no larger', () => {
    const box = rules.find(([selector]) => selector === '.phone-size')![1]
    expect(box.trim()).toBe('position: fixed; top: 0; left: 0; width: 1em; height: 1em; visibility: hidden; pointer-events: none;')
    expect(textSize).toContain("box.setAttribute('aria-hidden', 'true')")
    expect(textSize).not.toMatch(/tabIndex|textContent/)
  })
  it('nothing about it is stored', () => {
    expect(textSize).not.toMatch(/Storage|indexedDB|storage\//)
  })
})
