// The frame around a question: the tab with the day, the panel with the three
// section bars, the spacing around the question, and the bar of buttons at the
// bottom. How it looks can be
// changed here and in the "Question frame" part of index.css, without touching
// what the check-in does (CheckIn.tsx).

import type { ComponentChildren, RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { onTextSizeChange } from '../textSize.ts'
import { EARLIER_NOT_SAVED, EARLIER_NOT_SAVED_NAME, NOT_SAVED, type SectionBar } from './flow.ts'
import type { FailedLine } from './saveState.ts'
import { closeUp } from './spacing.ts'

// A tab joined to the panel below it: "Today", "Check-in for" or "Past day", and the date.
// Keyboards and screen readers are moved to it when a check-in opens from Home or
// "Past days", so the "Section" line and the opening note come next (D194).
export function DayTab({ label, day, tab }: { label: string; day: string; tab?: RefObject<HTMLParagraphElement | null> }) {
  return <p class="day-tab" ref={tab} tabIndex={-1}><span class="day-word">{label}</span> {day}</p>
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

// D188: everything below the panel, with room around the question. If six answers
// don't fit above the bottom bar, that room closes up by just what is missing.
// Worked out when a question opens, on coming back from another screen, and when
// the window or the text changes size, always before the screen is drawn. Never after a tap
// or a save, so the answers can't move under a finger.
export function QuestionSheet({ screenKey, isShown, answers, children }: {
  screenKey: string
  isShown: boolean // false while help or another screen covers the check-in
  answers: number // how many answer buttons: six, or two
  children: ComponentChildren
}) {
  const sheet = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const fit = () => fitAnswers(sheet.current!, answers === 6)
    fit()
    window.addEventListener('resize', fit)
    const stopFollowing = onTextSizeChange(fit)
    return () => {
      window.removeEventListener('resize', fit)
      stopFollowing()
    }
  }, [screenKey, isShown, answers])
  return <div ref={sheet} class={answers === 6 ? 'sheet six-answers' : 'sheet two-answers'}>{children}</div>
}

function fitAnswers(sheet: HTMLElement, isSix: boolean) {
  const set = (above: number, below: number) => {
    sheet.style.setProperty('--closed-above', `${above}px`)
    sheet.style.setProperty('--closed-below', `${below}px`)
  }
  set(0, 0) // measure with the full spacing
  const answers = sheet.querySelector('.choices')
  const buttons = sheet.querySelector('.bottom-buttons')
  if (!isSix || !answers || !buttons || sheet.offsetHeight === 0) return
  // The bar is measured from its buttons, so a "not saved" line isn't counted.
  const bar = getComputedStyle(buttons.parentElement!)
  const barStart = buttons.getBoundingClientRect().top - parseFloat(bar.paddingTop) - parseFloat(bar.borderTopWidth)
  const answersEnd = answers.getBoundingClientRect().bottom + window.scrollY
  const { above, below } = closeUp(answersEnd, barStart)
  set(above, below)
}

// Fixed to the bottom of the screen. failed: a save failed, on this question or on
// another one; the line sits above the buttons, so they don't move. heard: what screen readers are told
// after a tap (a new count means "say it again").
// isShown: false while something covers the check-in. Then it leaves the page's end alone.
export function BottomBar({ screenKey, isShown, failed, onCheckEarlier, heard, children }: {
  screenKey: string
  isShown: boolean
  failed: FailedLine | null
  onCheckEarlier: () => void
  heard: { text: string; count: number }
  children: ComponentChildren
}) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => (isShown ? keepClearOfBar(bar.current!) : undefined), [screenKey, isShown])
  return (
    <div class="bottom-bar" ref={bar}>
      <p class="visually-hidden" role="status"><span key={heard.count}>{heard.text}</span></p>
      {failed?.kind === 'here' && <p class="not-saved" aria-hidden="true">{NOT_SAVED}</p>}
      {failed?.kind === 'earlier' && (
        <button type="button" class="not-saved not-saved-earlier" aria-label={EARLIER_NOT_SAVED_NAME} onClick={onCheckEarlier}>
          {EARLIER_NOT_SAVED}
        </button>
      )}
      <nav class="bottom-buttons">{children}</nav>
    </div>
  )
}

// Two check-ins can be open, today's and a past day's (D194). Only the bar on screen
// may set the room, and only that one may take it away again.
let roomFor: HTMLElement | null = null

// D187: the page leaves as much room at its end as the bar is tall (--bar-room,
// used in index.css), so everything can be scrolled into view above it. The bar
// is measured, because its height depends on the text size and on "Not saved".
// The room never shrinks while a question is open: near the end of the page,
// that would move the answers under a finger. Only another text size starts it again.
function keepClearOfBar(bar: HTMLElement): () => void {
  const page = document.documentElement
  let width = 0
  let room = 0
  roomFor = bar
  const measure = () => {
    if (roomFor !== bar || bar.offsetHeight === 0) return
    const box = bar.getBoundingClientRect()
    room = box.width === width ? Math.max(room, box.height) : box.height
    width = box.width
    page.style.setProperty('--bar-room', `${room}px`)
  }
  // Moving with a keyboard: if the browser left the item behind the bar, bring it out.
  // Not for the menu, which is over the bar: the page behind it must not move.
  const onFocus = () => requestAnimationFrame(() => {
    const item = document.activeElement
    if (!item?.matches(':focus-visible') || bar.contains(item) || item.closest('dialog') || bar.offsetHeight === 0) return
    const hidden = item.getBoundingClientRect().bottom + 8 - bar.getBoundingClientRect().top
    if (hidden > 0) window.scrollBy(0, hidden)
  })
  measure()
  const watcher = new ResizeObserver(measure)
  watcher.observe(bar)
  const stopFollowing = onTextSizeChange(() => {
    width = 0
    measure()
  })
  document.addEventListener('focusin', onFocus)
  return () => {
    watcher.disconnect()
    stopFollowing()
    document.removeEventListener('focusin', onFocus)
    if (roomFor !== bar) return
    roomFor = null
    page.style.removeProperty('--bar-room')
  }
}
