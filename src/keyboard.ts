// Is a keyboard in use? (D212) Only then do buttons and links show an outline when they
// have the focus. index.css draws it, from the mark set here on the page.
//
// The browser's own answer, :focus-visible, isn't used for this: on some iPhones it
// also says yes after a tap (WebKit bug 278019).
//
// A key going down means a keyboard. A finger, pen or mouse going down means not.
// Never a click: Enter and Space make one too, so the outline would go just when
// someone using a keyboard needs it.

export const KEYBOARD_MARK = 'keyboard-in-use'

// Held together with something else, such as a click. On their own they say nothing.
const HELD_KEYS = ['Shift', 'Control', 'Alt', 'Meta']

export function watchForKeyboard(page: Pick<EventTarget, 'addEventListener'>, marks: Pick<DOMTokenList, 'add' | 'remove'>): void {
  // First in line ("capture"), so the mark is right before anything moves the focus.
  page.addEventListener('keydown', (event) => {
    if (!HELD_KEYS.includes((event as KeyboardEvent).key)) marks.add(KEYBOARD_MARK)
  }, { capture: true })
  page.addEventListener('pointerdown', () => marks.remove(KEYBOARD_MARK), { capture: true })
}
