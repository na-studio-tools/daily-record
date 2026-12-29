// The colours of the app (D199, D203 to D208): four themes to choose from, on the "Look and feel" page.
// Their values are in theme.css, one block for each. This file only knows their
// names, reads the stored one safely, and switches the app over.
//
// A theme is only how the app looks. No colour or name ever says anything about an
// answer or a mood.

// These IDs are what is stored on the phone. Once this is published, a name below can
// change, but an ID never does: a phone with the old one would go back to Lavender.
export type Theme = 'lavender' | 'matcha' | 'cocoa' | 'blueberry'

// In the order they are shown. The first is used until someone chooses.
export const THEMES: readonly Theme[] = ['lavender', 'matcha', 'cocoa', 'blueberry']
export const NORMAL_THEME: Theme = 'lavender'
export const THEME_NAMES: Record<Theme, string> = { lavender: 'Lavender', matcha: 'Matcha', cocoa: 'Cocoa', blueberry: 'Blueberry' }

// Its three colours in words, for screen readers.
export const THEME_COLOURS: Record<Theme, string> = {
  lavender: 'purple, lilac and sage',
  matcha: 'dark green, pale green and pink',
  cocoa: 'brown, pale pink and pale lavender',
  blueberry: 'navy, sky blue and pale pink',
}

// The mark on <html> that theme.css goes by.
export const markOf = (theme: Theme) => `theme-${theme}`

// The stored entry, whatever it holds. Never fails: anything unknown is Lavender.
export function readTheme(stored: unknown): Theme {
  return knownTheme(stored) ?? NORMAL_THEME
}

// The same for a backup (D255): null if it is missing or unknown.
export function knownTheme(stored: unknown): Theme | null {
  return THEMES.find((theme) => theme === stored) ?? null
}

// Changes the whole app at once. marks: the class list of <html>.
export function showTheme(theme: Theme, marks: Pick<DOMTokenList, 'add' | 'remove'>): void {
  marks.remove(...THEMES.filter((other) => other !== theme).map(markOf))
  marks.add(markOf(theme))
}
