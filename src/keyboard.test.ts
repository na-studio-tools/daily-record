// D212: when buttons and links may show an outline.

import { beforeEach, describe, expect, it } from 'vitest'
import { KEYBOARD_MARK, watchForKeyboard } from './keyboard.ts'

let page: EventTarget
let marks: Set<string>
const showsOutline = () => marks.has(KEYBOARD_MARK)
const press = (key: string) => page.dispatchEvent(Object.assign(new Event('keydown'), { key }))
const happens = (type: string) => page.dispatchEvent(new Event(type))
// What a browser sends for a tap or a mouse click.
const tap = () => ['pointerdown', 'pointerup', 'click'].forEach(happens)

beforeEach(() => {
  page = new EventTarget()
  marks = new Set()
  watchForKeyboard(page, { add: (mark) => marks.add(mark), remove: (mark) => marks.delete(mark) })
})

describe('watchForKeyboard', () => {
  it('no outline when the app opens, or after a tap', () => {
    expect(showsOutline()).toBe(false)
    tap()
    expect(showsOutline()).toBe(false)
  })

  it.each(['Tab', 'Enter', ' ', 'Escape', 'ArrowDown'])('an outline after the key "%s"', (key) => {
    tap()
    press(key)
    expect(showsOutline()).toBe(true)
  })

  // Enter and Space make a click as well, which must not count as a tap.
  it.each(['Enter', ' '])('Tab to a button, press "%s": still an outline on the button that gets the focus next', (key) => {
    press('Tab')
    press(key)
    happens('click')
    expect(showsOutline()).toBe(true)
  })

  it('the next finger, pen or mouse going down takes it away', () => {
    press('Tab')
    happens('pointerdown')
    expect(showsOutline()).toBe(false)
  })

  it.each(['Shift', 'Control', 'Alt', 'Meta'])('%s on its own changes nothing', (key) => {
    press(key)
    expect(showsOutline()).toBe(false)
    press('Tab')
    press(key)
    expect(showsOutline()).toBe(true)
  })
})
