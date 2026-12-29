// Which greeting Home and "Done" show, and its words (D190, D193). Pure functions.
// How it looks is in src/Greeting.tsx.

import { dayHeading } from '../checkin/day.ts'
import type { DoneScreen } from '../checkin/flow.ts'
import type { DayStatus } from '../checkin/pastDays.ts'

export type Drawing = 'plant' | 'mug' | 'book' | 'notebook'

export interface GreetingWords {
  title: [string] | [string, string] // one line, or two
  drawing: Drawing
  handwritten: string | null
  // main: black. Otherwise outlined.
  button: { words: string; main: boolean; goesTo: 'questions' | 'list' | 'home' }
  small: string | null
  notSaved: string | null // the amber box, in place of a line that says answers are saved
}

export const HOME_NOT_SAVED = "An answer wasn't saved. Carry on to check it."
// The box below the greeting, about a past day (D195). It names the day only.
export const dayNotSaved = (date: string) => `An answer for ${dayHeading(date)} wasn't saved. Open that day to check it.`
const NOTHING_YET = "Nothing is answered yet. It's fine to leave this day empty."

export interface HomeFacts {
  status: DayStatus // today's
  afterGap: boolean // the 3 or more check-in days before today are empty (see lastDays.ts)
  saveFailed: boolean // an answer for today wasn't saved, and hasn't been looked at since
  notSavedBox: boolean // a box about a past day's failed save, or an unsaved note, shows below the greeting
  isToday: boolean // false: the check-in day isn't the phone's date, such as before 03:00
}

export function homeGreeting({ status, afterGap, saveFailed, notSavedBox, isToday }: HomeFacts): GreetingWords {
  // D254, D256: never next to that box, which says that something wasn't saved.
  const savesInGeneral = (line: string) => (notSavedBox ? null : line)
  // A failed save comes first, whatever is stored: never "All done", or "saved", then (D187).
  if (saveFailed || status === 'Partly answered') {
    return {
      title: ['Welcome', 'back'],
      drawing: 'mug',
      handwritten: 'Pick up where you left off.',
      button: { words: isToday ? 'Carry on with today' : 'Carry on with this check-in', main: true, goesTo: 'questions' },
      small: saveFailed ? null : savesInGeneral('Your answers so far are saved.'),
      notSaved: saveFailed ? HOME_NOT_SAVED : null,
    }
  }
  if (status === 'All answered') {
    return {
      title: ['All done'],
      drawing: 'book',
      handwritten: 'See you next time.',
      button: { words: 'Change an answer', main: false, goesTo: 'list' },
      small: `Your answers for ${isToday ? 'today' : 'this day'} are saved.`,
      notSaved: null,
    }
  }
  const start = { words: isToday ? "Start today's check-in" : 'Start this check-in', main: true, goesTo: 'questions' } as const
  // "Start with today." would name the wrong day before 03:00.
  if (afterGap && isToday) {
    return {
      title: ['Welcome', 'back'], drawing: 'mug', handwritten: 'Start with today.', button: start,
      small: 'The days in between can stay empty.', notSaved: null,
    }
  }
  return {
    title: ['Hello'], drawing: 'plant', handwritten: 'Ready when you are.', button: start,
    small: savesInGeneral('Stop at any time. Every answer saves.'), notSaved: null,
  }
}

export function doneGreeting(done: DoneScreen, isPast: boolean, isToday: boolean): GreetingWords {
  const day = isToday ? 'today' : 'this day'
  const button = { words: 'Back to Home', main: true, goesTo: 'home' } as const
  if (done.allDone) {
    return {
      title: ['All done'],
      drawing: 'book',
      handwritten: isPast ? null : 'See you next time.',
      button,
      small: `Your answers for ${day} are saved.`,
      notSaved: null,
    }
  }
  const saysSaved = done.notSaved.length === 0
  return {
    title: ["That's it", `for ${day}`],
    drawing: 'notebook',
    handwritten: saysSaved && !done.nothingAnswered ? 'Partial days still count.' : null,
    button,
    small: !saysSaved ? null : done.nothingAnswered ? NOTHING_YET : 'Your answers are saved.',
    notSaved: done.notSavedLine,
  }
}
