// The order of the check-in screens, and which are answered or empty.
// Pure functions: no saving, no screen code, easy to test.

import type { Question, Questionnaire } from '../questions/types.ts'
import type { BleedingAnswers, RatingValue } from '../storage/db.ts'

// One day's answers only: the day that is open. Nothing from any other day is ever put in here (D16).
export interface DayAnswers {
  ratings: Record<string, RatingValue | null> // by item id; missing = never answered
  bleeding: BleedingAnswers
}

export const EMPTY_DAY: DayAnswers = {
  ratings: {},
  bleeding: { anyBleeding: null, value: null, periodStart: null },
}

// The bleeding questions, in D14 order. This is our own wording.
export const BLEEDING_QUESTIONS = {
  anyBleeding: 'Did you have any bleeding or spotting today?',
  bleedingKind: 'Spotting or bleeding?',
  periodStart: 'Is this the start of your monthly period?',
}
export const PERIOD_START_NOTE =
  "Spotting for other reasons (for example around ovulation, or after a smear test) isn't a period start."

// Our own words that name the day (D96). A past day never says "today".
// The questionnaire's own wording is never changed.
export interface DayWording {
  anyBleeding: string
  listHeading: string
}

// pastDay: the open past day as a heading, e.g. "Tuesday 22 December". null = today.
export function dayWording(pastDay: string | null): DayWording {
  if (pastDay === null) {
    return {
      anyBleeding: BLEEDING_QUESTIONS.anyBleeding,
      listHeading: 'All questions for today',
    }
  }
  return {
    anyBleeding: 'Did you have any bleeding or spotting on this day?',
    listHeading: `All questions for ${pastDay}`,
  }
}

export type Step =
  | { kind: 'anyBleeding'; key: 'anyBleeding' }
  | { kind: 'bleedingKind'; key: 'bleedingKind' }
  | { kind: 'periodStart'; key: 'periodStart' }
  | { kind: 'item'; key: string; item: Question }

// The bleeding questions come first. To move them to the end, set this to false.
export const BLEEDING_FIRST = true

// The screens for this day. "Spotting or bleeding?" and the period start
// question only appear after a Yes to the first bleeding question.
export function buildSteps(questionnaire: Questionnaire, answers: DayAnswers): Step[] {
  const bleeding: Step[] = [{ kind: 'anyBleeding', key: 'anyBleeding' }]
  if (answers.bleeding.anyBleeding === true) {
    bleeding.push({ kind: 'bleedingKind', key: 'bleedingKind' })
    bleeding.push({ kind: 'periodStart', key: 'periodStart' })
  }
  const items: Step[] = questionnaire.items.map((item) => ({ kind: 'item', key: item.id, item }))
  return BLEEDING_FIRST ? [...bleeding, ...items] : [...items, ...bleeding]
}

export function isAnswered(step: Step, answers: DayAnswers): boolean {
  switch (step.kind) {
    case 'anyBleeding':
      return answers.bleeding.anyBleeding !== null
    case 'bleedingKind':
      return answers.bleeding.value === 'spotting' || answers.bleeding.value === 'bleeding'
    case 'periodStart':
      return answers.bleeding.periodStart !== null
    case 'item': {
      const value = answers.ratings[step.item.id]
      return value !== undefined && value !== null
    }
  }
}

// Where to open the check-in: the first unanswered screen, or 'done'.
export function firstUnansweredKey(steps: Step[], answers: DayAnswers): string {
  return steps.find((step) => !isAnswered(step, answers))?.key ?? 'done'
}

// D69: the backup reminder shows in two places only: at the bottom of the
// FIRST screen of the check-in, and on "Done for today". Never on the other
// question screens, never at the top, and never on a past day (D96). Each
// place has its own rule for when it is due (D106). null = not on this screen.
export type ReminderPlace = 'first' | 'done'

export function reminderPlace(steps: Step[], currentKey: string, onPastDay: boolean): ReminderPlace | null {
  if (onPastDay) return null
  if (!steps.some((step) => step.key === currentKey)) return 'done' // 'done' (or an unknown key) = "Done for today"
  return currentKey === steps[0]?.key ? 'first' : null
}

// D186, D187, D190: what "Done" is about. Never "all done" with anything missing, or
// when a save failed. The words of its greeting are in src/home/greeting.ts.
export interface DoneScreen {
  allDone: boolean
  nothingAnswered: boolean
  notSaved: Step[] // questions with a failed save, in the amber box
  notSavedLine: string | null
  empty: Step[] // still empty, without the ones already in the box
  emptyHeading: string | null
}

// notSavedKeys: questions with a failed save (see saveState.ts).
export function doneScreen(steps: Step[], answers: DayAnswers, notSavedKeys: string[]): DoneScreen {
  const missing = emptySteps(steps, answers)
  const notSaved = steps.filter((step) => notSavedKeys.includes(step.key))
  const empty = missing.filter((step) => !notSaved.includes(step))
  return {
    allDone: missing.length === 0 && notSaved.length === 0,
    nothingAnswered: missing.length === steps.length,
    notSaved,
    notSavedLine: notSaved.length === 0 ? null
      : notSaved.length === 1 ? "An answer wasn't saved. Tap the question to check it."
      : `${notSaved.length} answers weren't saved. Tap each question to check it.`,
    empty,
    emptyHeading: empty.length === 0 ? null
      : empty.length === 1 ? 'One question is still empty'
      : `${empty.length} questions are still empty`,
  }
}

// D190: where "Start" and "Carry on" on Home lead: a question whose save failed,
// or the question that was last on screen, or after "Done" the first empty one.
export function carryOnKey(steps: Step[], answers: DayAnswers, currentKey: string, notSavedKeys: string[]): string {
  const failed = steps.find((step) => notSavedKeys.includes(step.key))
  if (failed) return failed.key
  return steps.some((step) => step.key === currentKey) ? currentKey : firstUnansweredKey(steps, answers)
}

// D63: the three sections shown above the question. Our own names, from the
// groups the code already has. They never come from the question file.
export type Section = 'Bleeding' | 'Symptoms' | 'Impact'

export function sectionOf(step: Step): Section {
  if (step.kind !== 'item') return 'Bleeding'
  return step.item.group === 'symptom' ? 'Symptoms' : 'Impact'
}

// D94, D186: one bar for each section, in the order their screens come. Passed
// sections are full, later ones empty, and the current one fills as the person
// moves through it. fill is from 0 to 1.
//
// They are worked out from the longest possible day (a bleeding Yes, with both
// follow-up questions), and never given the answers, so no answer can ever move
// them: only going to another question does. null = no bars ("Done").
export interface SectionBar {
  name: Section
  fill: number
  isCurrent: boolean
}

const LONGEST_DAY: DayAnswers = {
  ratings: {},
  bleeding: { anyBleeding: true, value: null, periodStart: null },
}

export function sectionBars(questionnaire: Questionnaire, currentKey: string): SectionBar[] | null {
  const all = buildSteps(questionnaire, LONGEST_DAY)
  const position = all.findIndex((step) => step.key === currentKey)
  if (position === -1) return null
  const names = [...new Set(all.map(sectionOf))]
  return names.map((name) => {
    const reached = all.filter((step, i) => i <= position && sectionOf(step) === name).length
    const total = all.filter((step) => sectionOf(step) === name).length
    return { name, fill: reached / total, isCurrent: name === sectionOf(all[position]) }
  })
}

// Shown in the bottom bar, and told to screen readers, when a save fails.
export const NOT_SAVED = 'Not saved. Tap your answer again.'
// On any other question. Never "tap your answer again" there: that could clear an
// answer that is saved. The line is a button: these are its words, and its name for
// screen readers. Both lines are short, so they stay on one line and the last
// answer isn't hidden behind them.
export const EARLIER_NOT_SAVED = "An earlier answer wasn't saved"
export const EARLIER_NOT_SAVED_NAME = "An earlier answer wasn't saved. Check it."

// D63: the "you can stop at any time" note shows on the first screen only.
export const SAVES_NOTE = 'Every answer saves as soon as you tap it. You can stop at any time.'

export function showsSavesNote(steps: Step[], currentKey: string): boolean {
  return currentKey === steps[0]?.key
}

// D96: shown instead of that note when a past day with no record is opened.
export const RECALL_NOTE = "Only fill in what you remember. It's fine to leave this day empty."

// Every screen still empty, in order (for the list on "Done").
export function emptySteps(steps: Step[], answers: DayAnswers): Step[] {
  return steps.filter((step) => !isAnswered(step, answers))
}

// Tapping a button: tapping the chosen one again clears it (null = empty, never 0).
export function tapAnswer<T>(current: T | null | undefined, tapped: T): T | null {
  return current === tapped ? null : tapped
}

// The "All questions" list (D41): every screen for the open day, in order, each
// marked answered or empty. Built only from that day's answers (D16, D96).
export interface ListEntry {
  key: string
  title: string
  answered: boolean
}

export function questionList(steps: Step[], answers: DayAnswers, wording: DayWording = dayWording(null)): ListEntry[] {
  return steps.map((step) => ({ key: step.key, title: stepTitle(step, wording), answered: isAnswered(step, answers) }))
}

// Short text for a screen, used in the lists of questions.
export function stepTitle(step: Step, wording: DayWording = dayWording(null)): string {
  if (step.kind === 'item') return step.item.text
  return step.kind === 'anyBleeding' ? wording.anyBleeding : BLEEDING_QUESTIONS[step.kind]
}
