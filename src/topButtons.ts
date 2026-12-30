// The menu button and "Get help now" float over the page (D261). Where they are is in
// index.css (.top). This keeps other things out from under them.

// Where they end, in px from the top of the screen, once the page is scrolled.
export function topButtonsEnd(): number {
  const row = document.querySelector<HTMLElement>('main > .top')
  return row ? parseFloat(getComputedStyle(row).top) + row.offsetHeight : 0
}

// Moving with a keyboard: if the browser left the item behind the two buttons, or behind the
// title of a list, bring it out. As for the bottom bar (see QuestionFrame.tsx).
export function keepClearOfTopButtons(): () => void {
  const onFocus = () => requestAnimationFrame(() => {
    const item = document.activeElement
    if (!item?.matches('button:focus-visible, a:focus-visible, .keyboard-in-use :is(input, textarea)')) return
    if (item.closest('.top, .list-head, .bottom-bar, dialog')) return
    const box = item.getBoundingClientRect()
    const hidden = (document.querySelector('.list-head')?.getBoundingClientRect().bottom ?? topButtonsEnd()) + 8 - box.top
    if (hidden > 0 && box.bottom > 0) window.scrollBy(0, -hidden)
  })
  document.addEventListener('focusin', onFocus)
  return () => document.removeEventListener('focusin', onFocus)
}
