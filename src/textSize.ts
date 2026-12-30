// How large the words are (D260, D262). Every text size in index.css is in rem, so one
// number decides them all: the page's base size, 18px at the normal size.
//
// On an iPhone or iPad it follows the size chosen in the phone's settings. Nothing is stored.
//
// Setting it moves almost everything on the page. So whoever has measured the screen
// measures it again, and the page ignores taps for a moment (see app.tsx).

import { isIPhoneOrIPad } from './dailyReminder.ts'

// THE ONE SWITCH (D260). If something goes wrong on a phone, change true to false: then
// everyone gets the normal size again. See "Text size and floating buttons" in CLAUDE.md.
export const FOLLOWS_PHONE: boolean = true

export const NORMAL_BASE = 18
export const SMALLEST_BASE = (NORMAL_BASE * 14) / 17
export const LARGEST_BASE = 36

const PHONE_NORMAL = 17 // what an iPhone says at its normal size

// The page's base for the size the phone asks for, both in px: 17 gives 18, and the others in
// step, from 14/17 of the normal size to twice. Anything that isn't a size gives the normal one.
export function baseFor(asked: number): number {
  if (!Number.isFinite(asked) || asked <= 0) return NORMAL_BASE
  return Math.min(LARGEST_BASE, Math.max(SMALLEST_BASE, (NORMAL_BASE * asked) / PHONE_NORMAL))
}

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

// Reads the phone's size now, and again whenever it may have changed: while the app is open,
// and on coming back to it. Call it before the first screen is drawn, so that no screen ever
// shows in another size first. Never on a Mac, where the same question has another answer.
export function followPhoneTextSize(device: { userAgent: string; maxTouchPoints: number }, isOn = FOLLOWS_PHONE): void {
  if (!isOn || !isIPhoneOrIPad(device)) return
  // An empty box, one letter high and wide, in the phone's own text size. It is unseen but
  // measurable, and out of the way of everything: see .phone-size in index.css.
  const box = document.createElement('div')
  box.className = 'phone-size'
  box.setAttribute('aria-hidden', 'true')
  box.style.font = '-apple-system-body'
  document.body.append(box)
  const read = () => setPageBase(baseFor(box.style.font === '' ? NaN : parseFloat(getComputedStyle(box).fontSize)))
  read()
  new ResizeObserver(read).observe(box)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && read())
  window.addEventListener('pageshow', read)
}
