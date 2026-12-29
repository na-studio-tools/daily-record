// The greeting at the top of Home and "Done" (D186, D190): the tab with the day, and
// the panel with the handwritten words, a drawing, one button and a small line.
// Nothing else in the app uses the handwriting font, except the small picture of this
// panel on "Look and feel" (look/LookPage.tsx) and the title of the day's note
// (notes/NotePage.tsx, D255).
//
// To change how it looks, edit this file and the "Greeting" part of index.css.
// Which greeting shows, and its words, are in src/home/greeting.ts.

import type { ComponentChildren, RefObject } from 'preact'
import { DayTab } from './checkin/QuestionFrame.tsx'
import type { Drawing, GreetingWords } from './home/greeting.ts'

export function GreetingPanel({ label, day, words, heading, tab, onButton, children }: {
  label: string // "Today", "Check-in for" or "Past day"
  day: string
  words: GreetingWords
  heading?: RefObject<HTMLHeadingElement | null> // keyboards and screen readers are moved here
  tab?: RefObject<HTMLParagraphElement | null>
  onButton: () => void
  children?: ComponentChildren // on "Done", the questions whose save failed
}) {
  const [first, second] = words.title
  const size = second === undefined ? 'greeting-large' : second === 'for this day' ? 'greeting-wide' : ''
  const notSaved = words.notSaved && <p class="message message-problem">{words.notSaved}</p>
  return (
    <>
      <DayTab label={label} day={day} tab={tab} />
      <div class="panel greeting-panel">
        <div class={`greeting-row row-${words.drawing}`}>
          <h2 class={`greeting ${size}`} ref={heading} tabIndex={-1}>{first}{second && <>{' '}<br />{second}</>}</h2>
          <Picture of={words.drawing} />
        </div>
        {words.handwritten && <p class="handwritten">{words.handwritten}</p>}
        {children && <>{notSaved}{children}</>}
        <button type="button" class={words.button.main ? 'greeting-button main-button' : 'greeting-button'} onClick={onButton}>
          {words.button.words}
        </button>
        {words.small && <p class="greeting-small">{words.small}</p>}
        {!children && notSaved}
      </div>
    </>
  )
}

// The drawings. Only decoration, so screen readers skip them. Fills first, lines after.
function Picture({ of }: { of: Drawing }) {
  return <svg class="drawing" viewBox="0 0 80 80" aria-hidden="true">{DRAWINGS[of]}</svg>
}

const DRAWINGS: Record<Drawing, ComponentChildren> = {
  plant: (
    <>
      <path class="fill-pot" d="M29 48C29 58 30 66 32 73C39 75 48 75 55 72C57 65 58 56 57 47C48 50 37 50 29 48Z" />
      <path class="fill-leaf" d="M41 33C33 33 27 28 26 20C35 20 41 25 41 33Z" />
      <path class="fill-leaf" d="M43 41C52 41 58 35 59 27C50 27 44 33 43 41Z" />
      <path class="fill-flower" d="M41 4C46 4 47 9 45 11C50 10 52 15 49 18C46 20 43 18 42 17C42 21 38 23 35 21C32 18 34 14 37 14C33 13 32 8 36 6C38 5 40 6 41 8Z" />
      <path class="line" d="M27 46C26 56 27 65 29 71C36 74 46 74 53 71C55 64 56 55 55 45" />
      <path class="line" d="M25 46C34 43 48 42 57 45C48 49 34 49 25 46Z" />
      <path class="line" d="M40 45C39 37 41 29 40 20" />
      <path class="line" d="M40 31C32 31 26 26 25 18C34 18 40 23 40 31Z" />
      <path class="line" d="M41 39C50 39 56 33 57 25C48 25 42 31 41 39Z" />
      <path class="line" d="M39 11C36 8 38 3 41 4C44 5 43 9 41 11C45 8 50 10 48 14C46 17 42 15 41 13C43 17 40 21 37 19C34 17 36 13 39 12C35 13 31 11 33 8C35 5 38 8 39 11Z" />
      <path class="line" d="M34 55L35 66M41 56L41 63" />
    </>
  ),
  mug: (
    <>
      <path class="fill-mug" d="M19 38C19 53 21 65 27 73C35 75 45 75 52 72C58 65 60 53 59 38C46 42 32 42 19 38Z" />
      <path class="line" d="M16 35C16 50 18 62 24 70C32 72 43 72 50 70C56 62 58 50 57 35" />
      <path class="line fill-card" d="M16 35C27 31 46 31 57 35C46 39 27 39 16 35Z" />
      <path class="line" d="M57 42C68 39 71 56 54 59" />
      <path class="line" d="M30 24C26 18 34 14 30 7M43 24C39 18 47 14 43 7" />
      <path class="line" d="M25 48L27 58M32 50L33 56" />
    </>
  ),
  book: (
    <>
      <path class="fill-cover" d="M17 17C29 15 42 14 53 15C55 31 55 49 54 65C42 67 29 68 18 67C16 51 16 33 17 17Z" />
      <path class="fill-label" d="M32 28L47 27L47 38L32 39Z" />
      <path class="fill-ribbon" d="M40 66L40 77L44 73L48 77L48 65Z" />
      <path class="line" d="M15 14C27 12 40 11 51 12C53 28 53 46 52 62C40 64 27 65 16 64C14 48 14 30 15 14Z" />
      <path class="line" d="M22 14C21 30 21 48 23 64" />
      <path class="line" d="M30 25C35 24 40 24 45 24C46 28 46 32 45 36C40 36 35 37 30 37C29 33 29 29 30 25Z" />
      <path class="line" d="M39 64L39 75L43 71L47 75L47 63" />
      <path class="line fill-card" d="M63 18C65 17 68 18 69 20C68 34 65 48 62 60L59 67L57 60C58 46 60 32 63 18Z" />
      <path class="line" d="M57 59C59 60 61 60 62 60M62 25C64 26 66 26 68 26" />
    </>
  ),
  notebook: (
    <>
      <path class="fill-cover" d="M8 27C8 41 8 54 10 67C21 63 32 64 41 71C50 64 61 63 73 66C74 53 74 40 74 27Z" />
      <path class="fill-ribbon" d="M51 58L51 77L55 73L59 76L59 57Z" />
      <path class="line fill-card" d="M39 25C30 18 18 17 7 20C6 34 6 47 8 61C19 57 30 58 39 65C40 52 40 38 39 25Z" />
      <path class="line fill-card" d="M39 25C48 18 60 17 71 19C73 33 73 47 71 60C60 57 48 58 39 65C40 52 40 38 39 25Z" />
      <path class="line" d="M50 60L50 75L54 71L58 74L58 58" />
      <path class="line" d="M15 30C21 28 27 29 32 32M15 39C21 37 27 38 32 41M15 48C20 46 24 47 28 49" />
    </>
  ),
}
