// D199: the four colours in src/theme.css. A colour may change four values and nothing
// else, and everything written on or drawn in them must stay easy to see (WCAG 2.2 AA:
// 4.5:1 for text, 3:1 for outlines).

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { markOf, THEMES, type Theme } from '../src/look/themes.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const css = read('../src/theme.css').replace(/\/\*[\s\S]*?\*\//g, '')
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  values: Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]])),
}))
const ruleFor = (selector: string) => {
  const found = rules.filter((rule) => rule.selector === selector)
  expect(found, selector).toHaveLength(1)
  return found[0].values
}
const themeRule = (theme: Theme) => ruleFor(theme === 'lavender' ? ':root, .theme-lavender' : `.${markOf(theme)}`)

// Every named colour, as the browser works it out with this theme.
function colours(theme: Theme, isPastDay = false): Record<string, string> {
  const all = { ...ruleFor(':root'), ...themeRule(theme), ...(isPastDay ? ruleFor('.past-day') : {}) }
  const value = (text: string): string => text.replace(/var\((--[\w-]+)\)/g, (_, name) => value(all[name]))
  return Object.fromEntries(Object.entries(all).map(([name, text]) => [name, value(text)]))
}

function contrast(one: string, other: string): number {
  const light = (colour: string) => {
    expect(colour).toMatch(/^#[0-9a-f]{6}$/)
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b)
  return (bright + 0.05) / (dark + 0.05)
}

const FOUR = ['--theme-band', '--theme-panel', '--theme-solid', '--theme-tint']
// What is made from the four: today's colours, the "Home" tab and the calendar.
const FOLLOW = ['--accent', '--cycle-band', '--day-all', '--day-part', '--panel', '--tab-home', '--today-accent', '--today-panel']

describe('what a colour changes', () => {
  it('has the values that were agreed', () => {
    const agreed = {
      lavender: ['#ece4f5', '#e6dff2', '#5d4a8c', '#cfc2e6'],
      matcha: ['#eaefdb', '#e3e9cf', '#4a6644', '#c9d4ae'],
      rose: ['#f9e7ec', '#f7dfe5', '#8c3f5f', '#ecc3cf'],
      stone: ['#f0e9dd', '#ebe2d3', '#4f4a45', '#d6cdbf'],
    }
    for (const theme of THEMES) expect(FOUR.map((name) => themeRule(theme)[name]), theme).toEqual(agreed[theme])
  })

  it('is exactly these four values, and what is made from them', () => {
    for (const theme of THEMES) {
      expect(Object.keys(themeRule(theme)).sort(), theme).toEqual(FOUR)
      if (theme === 'lavender') continue
      const [normal, other] = [colours('lavender'), colours(theme)]
      expect(Object.keys(normal).filter((name) => normal[name] !== other[name]).sort(), theme).toEqual([...FOLLOW, ...FOUR].sort())
    }
    expect(rules.map((rule) => rule.selector)).toEqual([':root, .theme-lavender', '.theme-matcha', '.theme-rose', '.theme-stone', ':root', '.past-day'])
  })

  it('never a past day, a problem, or "looked after"', () => {
    const fixed = (theme: Theme) => {
      const past = colours(theme, true)
      return [past['--panel'], past['--accent'], past['--good'], past['--good-text'], past['--warn-bg'], past['--warn-text'], past['--warn-border'], past['--main-bg']]
    }
    for (const theme of THEMES) expect(fixed(theme), theme).toEqual(['#dbe8f6', '#3f5f86', '#dce9dd', '#2f5f4f', '#fbdf9b', '#1d1b20', '#8a6100', '#1d1b20'])
  })

  it('no other style knows which colour is chosen', () => {
    // The colour buttons and discs on "Look and feel" and Customise show all four at once.
    const uses = read('../src/index.css').split('\n').filter((line) => /--theme-|\.theme-/.test(line)).map((line) => line.trim().split(' {')[0])
    expect(uses).toEqual(['.colour[aria-pressed=\'true\']', '.colour-discs i', '.colour-discs i + i', '.look-discs i'])
  })
})

describe.each(THEMES)('%s is easy to see', (theme) => {
  const c = colours(theme)
  const at = (one: string, other: string) => contrast(c[one], c[other])

  it('text: 4.5 to 1', () => {
    for (const under of ['--theme-panel', '--theme-band', '--theme-tint']) expect(at('--text', under), under).toBeGreaterThanOrEqual(4.5)
    for (const under of ['--theme-panel', '--theme-band']) expect(at('--muted', under), under).toBeGreaterThanOrEqual(4.5)
    // Links, "✓ chosen", "answered", on everything they can be on.
    for (const under of ['--bg', '--card', '--panel', '--good']) expect(at('--accent', under), under).toBeGreaterThanOrEqual(4.5)
    expect(at('--day-all-text', '--day-all')).toBeGreaterThanOrEqual(4.5)
    expect(at('--main-text', '--accent')).toBeGreaterThanOrEqual(4.5) // "Shown"
  })

  it('the calendar\'s outlines: 3 to 1', () => {
    for (const under of ['--card', '--day-part', '--cycle-band']) expect(at('--day-all', under), under).toBeGreaterThanOrEqual(3)
    // "Not recorded": against the inside of its own disc. On Lavender's band the grey ring
    // is 2.95, as it always was (accepted, D201). It must not get any fainter.
    expect(at('--border', '--card')).toBeGreaterThanOrEqual(3)
    expect(at('--border', '--cycle-band')).toBeGreaterThanOrEqual(2.94)
  })
})
