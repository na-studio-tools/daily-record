// The colour of the app (D199): the stored entry, and switching over.

import { describe, expect, it } from 'vitest'
import { NORMAL_THEME, readTheme, showTheme, THEME_COLOURS, THEME_NAMES, THEMES } from './themes.ts'

describe('reading the stored colour', () => {
  it('each of the four comes back as it is', () => {
    expect(THEMES.map(readTheme)).toEqual(['lavender', 'matcha', 'cocoa', 'blueberry'])
    expect(THEMES.map((theme) => THEME_NAMES[theme])).toEqual(['Lavender', 'Matcha', 'Cocoa', 'Blueberry'])
    expect(THEMES.map((theme) => THEME_COLOURS[theme])).toEqual([
      'purple, lilac and sage', 'dark green, pale green and pink', 'brown, pale pink and pale lavender', 'navy, sky blue and pale pink',
    ])
  })

  it.each([
    ['missing', undefined], ['null', null], ['a colour it doesn\'t know', 'teal'], ['the name with a capital', 'Cocoa'],
    ['an ID from before it was published', 'rose'], ['the other one', 'stone'],
    ['a number', 2], ['an object', { theme: 'cocoa' }], ['a list', ['cocoa']], ['a word every object has', 'constructor'],
  ])('%s: Lavender', (_, stored) => {
    expect(readTheme(stored)).toBe('lavender')
    expect(NORMAL_THEME).toBe('lavender')
  })
})

it('the page has exactly one colour\'s mark at a time, and its other marks are left alone', () => {
  const marks = new Set(['has-literata'])
  const list = {
    add: (...names: string[]) => names.forEach((name) => marks.add(name)),
    remove: (...names: string[]) => names.forEach((name) => marks.delete(name)),
  }
  for (const theme of [...THEMES, 'cocoa', 'cocoa', 'lavender'] as const) {
    showTheme(theme, list)
    expect([...marks].sort()).toEqual(['has-literata', `theme-${theme}`])
  }
})
