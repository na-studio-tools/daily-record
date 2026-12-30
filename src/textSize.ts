// How large the words are (D260, D262). Every text size in index.css is in rem, so one
// number decides them all: the page's base size, 18px at the normal size.
//
// Setting it moves almost everything on the page. So whoever has measured the screen
// measures it again, and the page ignores taps for a moment (see app.tsx).

export const NORMAL_BASE = 18
export const SMALLEST_BASE = (NORMAL_BASE * 14) / 17
export const LARGEST_BASE = 36

type Listener = () => void
const listeners = new Set<Listener>()

// run: called after each change, before the screen is drawn. Returns the way to stop it.
export function onTextSizeChange(run: Listener): () => void {
  listeners.add(run)
  return () => void listeners.delete(run)
}

let base = NORMAL_BASE

export function setPageBase(px: number, page: { style: Pick<CSSStyleDeclaration, 'fontSize'> } = document.documentElement): void {
  if (px === base) return
  base = px
  page.style.fontSize = `${px}px`
  for (const run of [...listeners]) run()
}
