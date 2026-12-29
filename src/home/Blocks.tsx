// The boxes on Home. First the two small ones (D190): "Last 7 days" and "Last backup". Side by
// side when they are next to each other; alone, each takes the full width (see
// homeRows in homeBlocks.ts). Their colour is the theme's second one (D205): it never says
// how a day felt.

import { dayHeading } from '../checkin/day.ts'
import type { NoteProblem } from '../notes/noteEditor.ts'
import { homeNoteWords } from '../notes/noteWords.ts'
import { dayNotSaved } from './greeting.ts'

// recorded: "5 of 7 days recorded"
export function LastSevenDays({ recorded }: { recorded: string }) {
  return (
    <section class="block">
      <h3>Last 7 days</h3>
      <p class="block-main">{recorded}</p>
    </section>
  )
}

export function LastBackup({ date, onBackUp }: { date: string; onBackUp: () => void }) {
  return (
    <section class="block">
      <h3>Last backup</h3>
      {/* If it needs two lines, the day and the month stay together. */}
      <p>{dayHeading(date).replace(/ (?=\S+$)/, '\u00a0')}</p>
      <button type="button" onClick={onBackUp}>Back up</button>
    </section>
  )
}

// D195: an answer for a past day wasn't saved. Straight below the greeting, whatever is
// chosen on Customise. The button is outlined: the black one is in the greeting.
export function DayNotSaved({ day, onOpen }: { day: string; onOpen: (day: string) => void }) {
  return (
    <div class="message message-problem day-not-saved" role="note">
      <p>{dayNotSaved(day)}</p>
      <button type="button" class="wide" onClick={() => onOpen(day)}>Open that day</button>
    </div>
  )
}

// D255: a note that isn't saved yet, of today or a past day. In the same place, and never
// a word of the note.
export interface UnsavedNote {
  date: string
  kind: NoteProblem['kind']
}

export function NoteNotSaved({ note, today, isToday, onOpen }: {
  note: UnsavedNote
  today: string
  isToday: boolean
  onOpen: (day: string) => void
}) {
  return (
    <div class="message message-problem day-not-saved" role="note">
      <p>{homeNoteWords(note.date, note.kind, today, isToday)}</p>
      <button type="button" class="wide" onClick={() => onOpen(note.date)}>Open the note</button>
    </div>
  )
}
