// D199, D203 to D208: the four themes in src/theme.css. A theme may change three values and
// nothing else, and everything written on or drawn in them must stay easy to see (WCAG 2.2 AA:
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

// How far apart two colours look, from 0 to about 100 (CIE76). Below about 2 they can't be told apart.
const apart = (one: string, other: string) => {
  const lab = (colour: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089]
      .map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116))
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  const [a, b] = [lab(one), lab(other)]
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

const THREE = ['--theme-second', '--theme-soft', '--theme-strong']
// What is made from the three, and from which one.
const FOLLOW: Record<string, string> = {
  '--accent': '--theme-strong', '--today-accent': '--theme-strong', '--day-all': '--theme-strong', '--drawing-main': '--theme-strong',
  '--panel': '--theme-soft', '--today-panel': '--theme-soft', '--day-part': '--theme-soft',
  '--box': '--theme-second', '--drawing-second': '--theme-second',
}

describe('what a theme changes', () => {
  it('has the values that were agreed', () => {
    const agreed = {
      lavender: ['#ccd7c7', '#d6d4fc', '#5d4a8c'],
      matcha: ['#f4c7d0', '#dcdeba', '#4a6644'],
      cocoa: ['#d6cedb', '#f7ddd5', '#6b403b'],
      blueberry: ['#f8d3ca', '#d4ebfa', '#334460'],
    }
    for (const theme of THEMES) expect(THREE.map((name) => themeRule(theme)[name]), theme).toEqual(agreed[theme])
  })

  it('is exactly these three values, and what is made from them', () => {
    for (const theme of THEMES) {
      expect(Object.keys(themeRule(theme)).sort(), theme).toEqual(THREE)
      if (theme === 'lavender') continue
      const [normal, other] = [colours('lavender'), colours(theme)]
      expect(Object.keys(normal).filter((name) => normal[name] !== other[name]).sort(), theme).toEqual([...Object.keys(FOLLOW), ...THREE].sort())
    }
    expect(rules.map((rule) => rule.selector)).toEqual([':root, .theme-lavender', '.theme-matcha', '.theme-cocoa', '.theme-blueberry', ':root', '.past-day'])
  })

  it('each part follows the right one of the three', () => {
    for (const theme of THEMES) {
      const c = colours(theme)
      for (const [part, from] of Object.entries(FOLLOW)) expect(c[part], `${theme} ${part}`).toBe(c[from])
    }
  })

  it('never a past day, the current cycle, a problem, or "it worked"', () => {
    const fixed = (theme: Theme) => {
      const past = colours(theme, true)
      return [
        past['--panel'], past['--accent'], past['--cycle-band'],
        past['--good'], past['--good-text'], past['--warn-bg'], past['--warn-text'], past['--warn-border'], past['--main-bg'],
      ]
    }
    for (const theme of THEMES) {
      expect(fixed(theme), theme).toEqual([
        '#e1e0de', '#55535a', '#f4ead6', '#dce9dd', '#2f5f4f', '#fbdf9b', '#1d1b20', '#8a6100', '#1d1b20',
      ])
    }
  })

  it('never looks the same as a past day, or a second colour as a problem', () => {
    for (const theme of THEMES) {
      const c = colours(theme)
      expect(apart(c['--theme-soft'], c['--past-panel']), `${theme} soft`).toBeGreaterThan(5)
      expect(apart(c['--theme-second'], c['--past-panel']), `${theme} second`).toBeGreaterThan(5)
      expect(apart(c['--theme-second'], c['--warn-bg']), `${theme} second, amber`).toBeGreaterThan(5)
    }
  })

  it('no other style knows which theme is chosen', () => {
    // The buttons and discs on "Look and feel" and Customise show all four at once.
    const uses = read('../src/index.css').split('\n').filter((line) => /--theme-|\.theme-/.test(line)).map((line) => line.trim().split(' {')[0])
    expect(uses).toEqual(['.colour[aria-pressed=\'true\']', '.disc-strong.disc-strong', '.disc-soft', '.disc-second', '.look-discs i'])
  })
})

describe('the menu\'s tabs (D235)', () => {
  // From top to bottom, as in the menu.
  const TABS = {
    'Home': ['tab-home', '#cfc2e6'],
    'Past days': ['tab-past-days', '#b7cfe9'],
    'Back up and export': ['tab-backup', '#b3d0ba'],
    'Daily reminder': ['tab-daily-reminder', '#ebe0a9'],
    'Customise': ['tab-customise', '#f3cfae'],
    'Question file': ['tab-question-file', '#f2bdb9'],
    'About this app': ['tab-about', '#e8bfd6'],
  }
  const names = Object.values(TABS).map(([name]) => name)
  const values = Object.values(TABS).map(([, value]) => value)
  const index = read('../src/index.css')

  it('every menu item has its own', () => {
    const items = [...read('../src/Menu.tsx').matchAll(/\{ goesTo: '\w+', title: '([^']*)',.*?(?: tab: '([^']*)')? \},/g)].map((m) => [m[1], m[2]])
    expect(items).toEqual(Object.entries(TABS).map(([title, [name]]) => [title, name]))
    expect(new Set(names).size).toBe(items.length)
    expect(new Set(values).size).toBe(items.length)
    for (const name of names) expect(index).toContain(`.${name} { background: var(--${name}); }`)
  })

  it('they have the agreed values, the same in every theme and on a past day', () => {
    for (const theme of THEMES) {
      for (const isPastDay of [false, true]) {
        const c = colours(theme, isPastDay)
        expect(Object.keys(c).filter((name) => name.startsWith('--tab-')), theme).toEqual(names.map((name) => `--${name}`))
        expect(names.map((name) => c[`--${name}`]), theme).toEqual(values)
      }
    }
  })

  it('no two neighbours look alike', () => {
    for (let i = 1; i < values.length; i += 1) expect(apart(values[i - 1], values[i]), names[i]).toBeGreaterThanOrEqual(10)
  })

  it('are decoration only: hidden from screen readers, and used for nothing else', () => {
    expect(read('../src/Menu.tsx')).toContain('<span class={`menu-tab ${item.tab}`} aria-hidden="true" />')
    expect(index.match(/var\(--tab-/g)).toHaveLength(names.length)
    expect(css).not.toContain('var(--tab-')
  })
})

describe.each(THEMES)('%s is easy to see', (theme) => {
  const c = colours(theme)
  const at = (one: string, other: string) => contrast(c[one], c[other])

  it('text: 4.5 to 1', () => {
    for (const under of ['--theme-soft', '--theme-second', '--cycle-band', '--past-panel']) {
      expect(at('--text', under), under).toBeGreaterThanOrEqual(4.5)
      expect(at('--muted', under), under).toBeGreaterThanOrEqual(4.5)
    }
    // Links, "✓ chosen", "answered", on everything they can be on.
    for (const under of ['--bg', '--card', '--panel', '--good']) expect(at('--accent', under), under).toBeGreaterThanOrEqual(4.5)
    expect(at('--theme-strong', '--theme-soft')).toBeGreaterThanOrEqual(4.5)
    expect(at('--day-all-text', '--day-all')).toBeGreaterThanOrEqual(4.5)
    expect(at('--main-text', '--accent')).toBeGreaterThanOrEqual(4.5) // "Shown"
  })

  it('the two floating buttons, over anything the page can show (D261)', () => {
    const [r, g, b, share] = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(c['--floating'])!.slice(1).map(Number)
    expect(share).toBe(0.72)
    const over = (behind: string) => `#${[r, g, b].map((v, i) => Math.round(v * share + parseInt(behind.slice(1 + 2 * i, 3 + 2 * i), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`
    expect(over('#fffdf7')).toBe(c['--card']) // the colour of a card
    // The black button included, and black and white, for whatever the blur mixes.
    const behind = [...Object.values(c), ...Object.values(colours(theme, true))].filter((value) => /^#/.test(value))
    expect(behind).toContain(c['--main-bg'])
    for (const colour of [...behind, '#000000', '#ffffff']) expect(contrast(c['--text'], over(colour)), colour).toBeGreaterThanOrEqual(4.5)
  })

  it('the same on a past day', () => {
    const past = colours(theme, true)
    for (const under of ['--bg', '--card', '--panel']) expect(contrast(past['--accent'], past[under]), under).toBeGreaterThanOrEqual(4.5)
  })

  it('the calendar\'s outlines: 3 to 1', () => {
    for (const under of ['--card', '--day-part', '--cycle-band']) expect(at('--day-all', under), under).toBeGreaterThanOrEqual(3)
    // "Not recorded": against the inside of its disc, and against the band.
    for (const under of ['--card', '--cycle-band']) expect(at('--border', under), under).toBeGreaterThanOrEqual(3)
  })
})
