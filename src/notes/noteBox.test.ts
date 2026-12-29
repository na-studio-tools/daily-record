// The size of the box for the note, and keeping it above the phone's keyboard (D255).

import { expect, it } from 'vitest'
import { linesThatFit, scrollToShow } from './noteBox.ts'

it('5 to 7 lines, as many as let "Done" fit on the screen', () => {
  expect(linesThatFit(640, 647, 32)).toBe(7)
  expect(linesThatFit(647, 647, 32)).toBe(7)
  expect(linesThatFit(648, 647, 32)).toBe(6)
  expect(linesThatFit(679, 647, 32)).toBe(6)
  expect(linesThatFit(709, 647, 32)).toBe(5)
  expect(linesThatFit(1200, 568, 32)).toBe(5) // never fewer: then the page scrolls
  expect(linesThatFit(400, 932, 32)).toBe(7) // never more
})

it('scrolls just enough to bring the whole box above the keyboard', () => {
  const visible = { top: 0, bottom: 380 }
  expect(scrollToShow({ top: 100, bottom: 300 }, visible)).toBe(0)
  expect(scrollToShow({ top: 266, bottom: 441 }, visible)).toBe(61)
  expect(scrollToShow({ top: -40, bottom: 135 }, visible)).toBe(-40)
  // Too tall for what is left, such as a phone on its side: the browser follows the typed line.
  expect(scrollToShow({ top: 266, bottom: 441 }, { top: 0, bottom: 150 })).toBe(0)
})
