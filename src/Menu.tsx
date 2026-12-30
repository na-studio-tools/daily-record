// The menu (D160, D189): slides in from the left, over any page except "Get help
// now". How it looks can be changed here and in the "Menu" part of index.css.
//
// It is the browser's own modal dialog, so while it is open nothing behind it
// can be tapped, or reached by keyboard or screen reader, and Escape closes it.
// The page behind stays as it is, so closing the menu leads back to the same place.

import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { createTapGuard } from './checkin/tapGuard.ts'
import { onTextSizeChange } from './textSize.ts'

export type MenuItem = 'home' | 'pastdays' | 'backup' | 'dailyreminder' | 'customise' | 'setup' | 'about'

const ITEMS: { goesTo: MenuItem; title: string; line: string; tab: string }[] = [
  { goesTo: 'home', title: 'Home', line: 'Today and your calendar', tab: 'tab-home' },
  { goesTo: 'pastdays', title: 'Past days', line: 'Every day as a list', tab: 'tab-past-days' },
  { goesTo: 'backup', title: 'Back up and export', line: 'Save, restore or make a spreadsheet', tab: 'tab-backup' },
  { goesTo: 'dailyreminder', title: 'Daily reminder', line: "Add it to your phone's calendar", tab: 'tab-daily-reminder' },
  { goesTo: 'customise', title: 'Customise', line: "Look and feel, and what's on Home", tab: 'tab-customise' },
  { goesTo: 'setup', title: 'Question file', line: 'Load the questionnaire', tab: 'tab-question-file' },
  { goesTo: 'about', title: 'About this app', line: 'Why it was made, and the version', tab: 'tab-about' },
]

// The three lines, at the left of the top row.
export function MenuButton({ button, onOpen }: { button: RefObject<HTMLButtonElement | null>; onOpen: () => void }) {
  return (
    <button type="button" class="menu-button" ref={button} aria-label="Menu" aria-haspopup="dialog" onClick={onOpen}>
      <svg class="menu-lines" viewBox="0 0 26 18.5" aria-hidden="true">
        <rect width="26" height="2.5" rx="1.25" />
        <rect y="8" width="26" height="2.5" rx="1.25" />
        <rect y="16" width="26" height="2.5" rx="1.25" />
      </svg>
    </button>
  )
}

export function Menu({ topRow, onClose, onChoose, onHelp }: {
  topRow: RefObject<HTMLElement | null> // the page's top row: the menu's own is exactly over it
  onClose: () => void
  onChoose: (item: MenuItem) => void
  onHelp: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // D52: ×, the area beside the menu and the items ignore taps for a moment
  // after it opens. "Get help now" never does, once it is in its place: while the
  // menu slides in, it passes under the finger that has just tapped the three lines.
  const [guard] = useState(() => createTapGuard())
  const isSliding = () => panel.current!.getAnimations().length > 0

  // Before the screen is drawn. Closing is done here too, so the page is never
  // left blocked, however the menu goes away.
  useLayoutEffect(() => {
    const menu = dialog.current!
    const place = () => {
      const row = topRow.current?.getBoundingClientRect()
      menu.style.setProperty('--menu-left', `${row?.left ?? 0}px`)
      menu.style.setProperty('--menu-top', `${row?.top ?? 0}px`)
    }
    menu.showModal()
    menu.focus({ preventScroll: true })
    place()
    guard.screenOpened()
    window.addEventListener('resize', place)
    const stopFollowing = onTextSizeChange(place)
    return () => {
      window.removeEventListener('resize', place)
      stopFollowing()
      menu.close()
    }
  }, [])

  return (
    <dialog class="menu" ref={dialog} aria-label="Menu" tabIndex={-1} onClose={onClose}>
      {/* Screen readers and keyboards close it with × or Escape instead. */}
      <div class="menu-beside" aria-hidden="true" onClick={() => guard.answer(onClose)} />
      <div class="menu-panel" ref={panel}>
        {/* Not inside the part that scrolls, so these two stay in their place (D261). */}
        <div class="top menu-top">
          <button type="button" class="menu-button menu-close" aria-label="Close menu" onClick={() => guard.answer(onClose)}>
            <span aria-hidden="true">×</span>
          </button>
          <button type="button" class="top-button help-button" onClick={() => isSliding() || onHelp()}>Get help now</button>
        </div>
        <div class="menu-scroll">
          <ul class="menu-items">
            {ITEMS.map((item) => (
              <li key={item.goesTo}>
                <button type="button" class="menu-item" onClick={() => guard.answer(() => onChoose(item.goesTo))}>
                  <span class="menu-title">{item.title}</span>
                  <span class="menu-line">{item.line}</span>
                </button>
                <span class={`menu-tab ${item.tab}`} aria-hidden="true" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </dialog>
  )
}
