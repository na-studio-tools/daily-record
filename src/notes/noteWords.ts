// Every word the app says about notes, except the fixed ones on the page itself (D255,
// D256). Pure functions, so that they can be tested word for word.
//
// isToday: false on a past day, and before 03:00, when "today" would name the wrong day.

import { dayHeading } from '../checkin/day.ts'
import type { Note, NoteProblem } from './noteEditor.ts'
import type { HeldNote } from './rescue.ts'

const dayWord = (isToday: boolean) => (isToday ? 'today' : 'this day')

export interface NoteButton {
  words: string
  name: string | undefined // for screen readers, if it is different
  failed: boolean // amber
}

type State = Pick<Note, 'hasWords' | 'problem'>

// On a question: short, because it shares its row with "✓ Saved" (D258). The name for
// screen readers always has the button's own words in it.
export function questionButton(note: State, isToday: boolean): NoteButton {
  const problem = note.problem()
  if (problem) {
    const words = problem.kind === 'not-removed' ? 'Note not removed' : 'Note not saved'
    return { words, name: `${words}. Open it.`, failed: true }
  }
  return note.hasWords()
    ? { words: 'Note', name: `Change your note about ${dayWord(isToday)}`, failed: false }
    : { words: '+ Note', name: `Add a note about ${dayWord(isToday)}`, failed: false }
}

// On "Done".
export function doneButton(note: State, isToday: boolean): NoteButton {
  const problem = note.problem()
  if (problem) {
    return { words: `Your note isn't ${problem.kind === 'not-removed' ? 'removed' : 'saved'}. Open it.`, name: undefined, failed: true }
  }
  const day = dayWord(isToday)
  return { words: note.hasWords() ? `Change your note about ${day}` : `+ Add a note about ${day}`, name: undefined, failed: false }
}

export const noteTitle = (isToday: boolean) => `A note for ${dayWord(isToday)}`
export const noteLabel = (isToday: boolean) => `Anything that might help explain ${dayWord(isToday)}`

// In the amber box on the page.
export function problemWords(problem: NoteProblem): string {
  switch (problem.kind) {
    case 'not-saved':
      return 'Not saved. Your note is still here.'
    case 'not-removed':
      return 'Not removed. Your note is still saved.'
    case 'too-long':
      return `Too long to save. Take out ${problem.over === 1 ? '1 character' : `${problem.over} characters`}. Your words are still here.`
    case 'changed-elsewhere':
      return "This note was changed somewhere else. These words weren't saved:"
  }
}

// The box on Home. isToday: the note is for the day in the tab, and that says "Today".
// today: the check-in day.
export function homeNoteWords(date: string, kind: NoteProblem['kind'], today: string, isToday: boolean): string {
  const day = date === today ? dayWord(isToday) : dayHeading(date)
  if (kind === 'too-long') return `Your note for ${day} isn't saved yet. It's too long. Open it to make it shorter.`
  if (kind === 'changed-elsewhere') return `Part of your note for ${day} isn't saved yet. Open it to check.`
  return `Your note for ${day} isn't ${kind === 'not-removed' ? 'removed' : 'saved'} yet. Open it to try again.`
}

// On the screen that says the app needs to reload, below its button. isHeld: the words
// are kept over the reload (see rescue.ts). If not, they are shown, to be copied.
export interface ReloadNote {
  line: string
  words: { day: string | null; text: string }[]
}

export function reloadNote(unsaved: readonly HeldNote[], isHeld: boolean): ReloadNote | null {
  if (unsaved.length === 0) return null
  const written = unsaved.filter((note) => note.text !== '')
  const one = written.length === 1
  if (written.length === 0) {
    return {
      line: isHeld ? "Your note isn't removed yet. Tap Reload and the app will try again." : "Your note isn't removed. You can clear it again after the reload.",
      words: [],
    }
  }
  if (isHeld) return { line: `${one ? "Your note isn't" : "Your notes aren't"} saved yet. Tap Reload and the app will try again.`, words: [] }
  return {
    line: one
      ? "Your note isn't saved, and will be lost when you reload. Copy it first if you want to keep it:"
      : "Your notes aren't saved, and will be lost when you reload. Copy them first if you want to keep them:",
    words: written.map(({ date, text }) => ({ day: one ? null : dayHeading(date), text })),
  }
}
