// "Back" returns to the same place on the page (D263): after "Get help now", and after the
// pages opened from the menu. Not from one question to the next, and not "Back to Home".
//
// The page underneath is drawn again, and Home reads the record first. So this remembers how
// far down the page was and what was on it, and goes back there once the same things are on it
// again. If anything has changed meanwhile, such as a block that has gone, the page starts at
// the top. The browser itself never goes past the end of a page that has become shorter.

export type Kept = 'help' | 'underneath' // where "Get help now", or a page from the menu, was opened

interface Spot { down: number; page: string }

// What is on the page, without what may change while nothing moves: the space under the
// calendar, the line above a question, a note's "Saved", and what only screen readers hear.
const MAY_CHANGE = '.calendar-foot, .answer-state, .note-state, .visually-hidden'
// Not part of the page underneath: they are the same everywhere, or over it.
const AROUND = 'header, dialog, .bottom-bar, .test-banner, .dev-note'

export function whatIsOnIt(item: Element): string {
  if (item.hasAttribute('hidden') || item.matches(`${MAY_CHANGE}, ${AROUND}`)) return ''
  const inside = [...item.childNodes].map((node) => (node.nodeType === 1 ? whatIsOnIt(node as Element) : node.nodeType === 3 ? node.textContent : ''))
  return `<${inside.join('')}>`
}

const WAIT_MS = 1000

// went: called after going back to the place, because everything has moved.
export function createSamePlace(went: () => void) {
  const kept: Record<Kept, Spot | null> = { help: null, underneath: null }
  let stop = () => {}
  const page = () => document.querySelector('main')!

  return {
    here: (): Spot => ({ down: window.scrollY, page: whatIsOnIt(page()) }),
    keep(place: Kept, spot: Spot) { kept[place] = spot },
    forget(place: Kept) { kept[place] = null },
    // The answers or the day have changed, or something else has been opened.
    forgetAll() {
      kept.help = kept.underneath = null
      stop()
    },
    stopWaiting: () => stop(),

    // Before the screen is drawn, each time something on it changes. It gives up after a
    // second, or as soon as the person does anything.
    goBackTo(place: Kept) {
      stop()
      const spot = kept[place]
      kept[place] = null
      if (!spot || spot.down === 0) return
      const watcher = new MutationObserver(() => {
        if (whatIsOnIt(page()) !== spot.page) return
        stop()
        window.scrollTo(0, spot.down)
        went()
      })
      const signs = ['pointerdown', 'wheel', 'keydown'] as const
      const timer = window.setTimeout(() => stop(), WAIT_MS)
      stop = () => {
        watcher.disconnect()
        window.clearTimeout(timer)
        for (const sign of signs) window.removeEventListener(sign, stop)
        stop = () => {}
      }
      for (const sign of signs) window.addEventListener(sign, stop, { passive: true })
      watcher.observe(page(), { childList: true, subtree: true, characterData: true, attributes: true })
    },
  }
}
