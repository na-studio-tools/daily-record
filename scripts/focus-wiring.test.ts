// D212: no box around titles, or around the three lines, when using touch. What a real
// browser draws was checked in Chrome; these tests keep the rules in the code.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const src = fileURLToPath(new URL('../src', import.meta.url))
const read = (path: string) => readFileSync(join(src, path), 'utf8')
const css = read('index.css').replace(/\/\*[\s\S]*?\*\//g, '')
const screens = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.tsx'))

it('what gets the focus but can\'t be pressed never has an outline', () => {
  expect(css).toContain("[tabindex='-1']:focus { outline: none; }")
  // Everything the app moves the focus to is one of these, or a button.
  const focusable = screens.flatMap((path) => [...read(path).matchAll(/<(\w+)[^>]*tabIndex=\{([^}]*)\}/g)].map((m) => `${m[1]} ${m[2]}`))
  expect(new Set(focusable)).toEqual(new Set(['h2 -1', 'p -1', 'dialog -1']))
})

it('buttons and links have one only while a keyboard is in use, and a field gets the same one then', () => {
  expect(css).toContain('button:focus, a:focus { outline: none; }')
  expect(css).toContain('.keyboard-in-use :is(button, a, input):focus { outline: 3px solid var(--accent); outline-offset: 2px; }')
  // Nothing else draws one, and the browser's own answer isn't used for drawing.
  expect(css.match(/outline:(?! none)/g)).toHaveLength(1)
  expect(css).not.toContain(':focus-visible')
})

it('the page is watched from the start, before the first screen', () => {
  expect(read('main.tsx')).toMatch(/watchForKeyboard\(window, document\.documentElement\.classList\)\s*(\/\/[^\n]*\n)?(if \(import\.meta\.env\.DEV\) startPretendTextSize\([^\n]*\n)?render\(/)
})

it('"not a keyboard" comes from the finger, pen or mouse going down, never from a click', () => {
  const heard = [...read('keyboard.ts').matchAll(/addEventListener\('(\w+)'/g)].map((m) => m[1])
  expect(heard).toEqual(['keydown', 'pointerdown'])
})

it('only the drawing changed: these two still ask the browser before they scroll (D232)', () => {
  for (const path of ['CustomisePage.tsx', 'checkin/QuestionFrame.tsx']) {
    expect(read(path)).toContain("matches(':focus-visible')")
    expect(read(path)).not.toContain('keyboard.ts')
  }
})
