// The frame around a question: the tab with the day, the panel with the three
// section bars, and the bar of buttons at the bottom. How it looks can be
// changed here and in the "Question frame" part of index.css, without touching
// what the check-in does (CheckIn.tsx).

import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { NOT_SAVED, type SectionBar } from './flow.ts'

// Today: a tab joined to the panel below it.
export function DayTab({ label, day }: { label: string; day: string }) {
  return <p class="day-tab"><span class="day-word">{label}</span> {day}</p>
}

// D96: a past day. Always in view, in place of the tab. The button is on the
// left, so its own second tap can't land on "Get help now".
export function PastBar({ day, onBackToToday }: { day: string; onBackToToday: () => void }) {
  return (
    <div class="past-bar">
      <button type="button" class="past-bar-button" onClick={onBackToToday}>Back to today</button>
      <p><span class="day-word">Past day:</span> <strong>{day}</strong></p>
    </div>
  )
}

// Symptoms has the most questions, so its bar is twice as wide.
const PARTS = { Bleeding: 1, Symptoms: 2, Impact: 1 }

// D63, D94: which section this is and how far along, never how much is answered.
// Screen readers skip the bars, and get one "Section" line, read in its place
// before the question. It isn't announced after a tap.
export function SectionPanel({ bars }: { bars: SectionBar[] }) {
  return (
    <div class="panel">
      <div class="sections" aria-hidden="true">
        {bars.map((bar) => (
          <div key={bar.name} class="section" style={{ flexGrow: PARTS[bar.name] }}>
            <div class="section-bar"><div class="section-fill" style={{ width: `${bar.fill * 100}%` }} /></div>
            <span class={bar.isCurrent ? 'section-name section-current' : 'section-name'}>{bar.name}</span>
          </div>
        ))}
      </div>
      <p class="visually-hidden">Section: {bars.find((bar) => bar.isCurrent)?.name}</p>
    </div>
  )
}

// Fixed to the bottom of the screen. notSaved: the last save failed; its line sits
// above the buttons, so they don't move. heard: what screen readers are told
// after a tap (a new count means "say it again").
export function BottomBar({ screenKey, notSaved, heard, children }: {
  screenKey: string
  notSaved: boolean
  heard: { text: string; count: number }
  children: ComponentChildren
}) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => keepClearOfBar(bar.current!), [screenKey])
  return (
    <div class="bottom-bar" ref={bar}>
      <p class="visually-hidden" role="status"><span key={heard.count}>{heard.text}</span></p>
      {notSaved && <p class="not-saved" aria-hidden="true">{NOT_SAVED}</p>}
      <nav class="bottom-buttons">{children}</nav>
    </div>
  )
}

// D187: the page leaves as much room at its end as the bar is tall (--bar-room,
// used in index.css), so everything can be scrolled into view above it. The bar
// is measured, because its height depends on the text size and on "Not saved".
// The room never shrinks while a question is open: near the end of the page,
// that would move the answers under a finger.
function keepClearOfBar(bar: HTMLElement): () => void {
  const page = document.documentElement
  let width = 0
  let room = 0
  const measure = () => {
    const box = bar.getBoundingClientRect()
    room = box.width === width ? Math.max(room, box.height) : box.height
    width = box.width
    page.style.setProperty('--bar-room', `${room}px`)
  }
  // Moving with a keyboard: if the browser left the item behind the bar, bring it out.
  const onFocus = () => requestAnimationFrame(() => {
    const item = document.activeElement
    if (!item?.matches(':focus-visible') || bar.contains(item) || bar.offsetHeight === 0) return
    const hidden = item.getBoundingClientRect().bottom + 8 - bar.getBoundingClientRect().top
    if (hidden > 0) window.scrollBy(0, hidden)
  })
  measure()
  const watcher = new ResizeObserver(measure)
  watcher.observe(bar)
  document.addEventListener('focusin', onFocus)
  return () => {
    watcher.disconnect()
    document.removeEventListener('focusin', onFocus)
    page.style.removeProperty('--bar-room')
  }
}
