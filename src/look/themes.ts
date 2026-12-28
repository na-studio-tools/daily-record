// The colour of the app (D199): four to choose from, on the "Look and feel" page.
// Their values are in theme.css, one block for each. This file only knows their
// names, reads the stored one safely, and switches the app over.
//
// A colour is only how the app looks. It never says anything about an answer.

export type Theme = 'lavender' | 'matcha' | 'rose' | 'stone'

// In the order they are shown. The first is used until someone chooses.
export const THEMES: readonly Theme[] = ['lavender', 'matcha', 'rose', 'stone']
export const NORMAL_THEME: Theme = 'lavender'
export const THEME_NAMES: Record<Theme, string> = { lavender: 'Lavender', matcha: 'Matcha', rose: 'Rose', stone: 'Stone' }

// The mark on <html> that theme.css goes by.
export const markOf = (theme: Theme) => `theme-${theme}`

// The stored entry, whatever it holds. Never fails: anything unknown is Lavender.
export function readTheme(stored: unknown): Theme {
  return THEMES.find((theme) => theme === stored) ?? NORMAL_THEME
}

// Changes the whole app at once. marks: the class list of <html>.
export function showTheme(theme: Theme, marks: Pick<DOMTokenList, 'add' | 'remove'>): void {
  marks.remove(...THEMES.filter((other) => other !== theme).map(markOf))
  marks.add(markOf(theme))
}
