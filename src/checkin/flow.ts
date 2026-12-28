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
  doneHeading: string
  allAnswered: string
}

// pastDay: the open past day as a heading, e.g. "Tuesday 22 December". null = today.
export function dayWording(pastDay: string | null): DayWording {
  if (pastDay === null) {
    return {
      anyBleeding: BLEEDING_QUESTIONS.anyBleeding,
      listHeading: 'All questions for today',
      doneHeading: 'Done for today',
      allAnswered: 'Every question for today has an answer.',
    }
  }
  return {
    anyBleeding: 'Did you have any bleeding or spotting on this day?',
    listHeading: `All questions for ${pastDay}`,
    doneHeading: `Done for ${pastDay}`,
    allAnswered: 'Every question for this day has an answer.',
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

// D63: the three sections shown above the question. Our own names, from the
// groups the code already has. They never come from the question file.
export type Section = 'Bleeding' | 'Symptoms' | 'Impact'

export function sectionOf(step: Step): Section {
  if (step.kind !== 'item') return 'Bleeding'
  return step.item.group === 'symptom' ? 'Symptoms' : 'Impact'
}

// Each section once, in the order its screens come today.
export function sectionNames(steps: Step[]): Section[] {
  return [...new Set(steps.map(sectionOf))]
}

// D63, D94: how full the progress bar is, from 0 to 1. It is worked out from
// the longest possible day (a bleeding Yes, with both follow-up questions),
// and is never given the answers, so no answer can ever move it: only going
// to another question does. null = no bar ("Done for today").
const LONGEST_DAY: DayAnswers = {
  ratings: {},
  bleeding: { anyBleeding: true, value: null, periodStart: null },
}

export function barFill(questionnaire: Questionnaire, currentKey: string): number | null {
  const all = buildSteps(questionnaire, LONGEST_DAY)
  const position = all.findIndex((step) => step.key === currentKey)
  return position === -1 ? null : (position + 1) / all.length
}

// D63: the "you can stop at any time" note shows on the first screen only.
export const SAVES_NOTE = 'Every answer saves as soon as you tap it. You can stop at any time.'

export function showsSavesNote(steps: Step[], currentKey: string): boolean {
  return currentKey === steps[0]?.key
}

// D96: shown instead of that note when a past day with no record is opened.
export const RECALL_NOTE = "Only fill in what you remember. It's fine to leave this day empty."

// D96: the "Past days" link is on today's first screen, and on "Done for
// today" and "Done for <date>".
export function showsPastDaysLink(steps: Step[], currentKey: string, onPastDay: boolean): boolean {
  const onDone = !steps.some((step) => step.key === currentKey)
  return onDone || (!onPastDay && currentKey === steps[0]?.key)
}

// Every screen still empty, in order (for the "Done for today" list).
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
