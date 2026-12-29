// The greetings on Home and "Done", word for word (D190, D193). All data is made up.

import { describe, expect, it } from 'vitest'
import { buildSteps, doneScreen, EMPTY_DAY, type DayAnswers } from '../checkin/flow.ts'
import type { DayStatus } from '../checkin/pastDays.ts'
import { placeholderQuestionnaire as q } from '../questions/placeholderItems.ts'
import { dayNotSaved, doneGreeting, HOME_NOT_SAVED, homeGreeting, type HomeFacts } from './greeting.ts'

const facts = (changes: Partial<HomeFacts> = {}): HomeFacts => ({
  status: 'Not recorded', afterGap: false, saveFailed: false, notSavedBox: false, isToday: true, ...changes,
})

it('the box about a past day names only the day (D195)', () => {
  expect(dayNotSaved('2026-12-27')).toBe("An answer for Sunday 27 December wasn't saved. Open that day to check it.")
})

const STATUSES: DayStatus[] = ['Not recorded', 'Partly answered', 'All answered']

describe('Home', () => {
  it('today not started', () => {
    expect(homeGreeting(facts())).toEqual({
      title: ['Hello'], drawing: 'plant', handwritten: 'Ready when you are.',
      button: { words: "Start today's check-in", main: true, goesTo: 'questions' },
      small: 'Stop at any time. Every answer saves.', notSaved: null,
    })
  })

  it('not started, after 3 or more missed days', () => {
    expect(homeGreeting(facts({ afterGap: true }))).toEqual({
      title: ['Welcome', 'back'], drawing: 'mug', handwritten: 'Start with today.',
      button: { words: "Start today's check-in", main: true, goesTo: 'questions' },
      small: 'The days in between can stay empty.', notSaved: null,
    })
  })

  it('partly answered, with or without missed days before it', () => {
    for (const afterGap of [false, true]) {
      expect(homeGreeting(facts({ status: 'Partly answered', afterGap }))).toEqual({
        title: ['Welcome', 'back'], drawing: 'mug', handwritten: 'Pick up where you left off.',
        button: { words: 'Carry on with today', main: true, goesTo: 'questions' },
        small: 'Your answers so far are saved.', notSaved: null,
      })
    }
  })

  it('all answered: the button is outlined, and opens "All questions"', () => {
    expect(homeGreeting(facts({ status: 'All answered', afterGap: true }))).toEqual({
      title: ['All done'], drawing: 'book', handwritten: 'See you next time.',
      button: { words: 'Change an answer', main: false, goesTo: 'list' },
      small: 'Your answers for today are saved.', notSaved: null,
    })
  })

  it('a failed save: the "partly answered" version with the amber box, whatever is stored, and nothing says "saved" (D187)', () => {
    for (const status of STATUSES) {
      for (const isToday of [true, false]) {
        const words = homeGreeting(facts({ status, saveFailed: true, afterGap: true, isToday }))
        expect(words).toMatchObject({ title: ['Welcome', 'back'], handwritten: 'Pick up where you left off.', small: null, notSaved: HOME_NOT_SAVED })
        expect(words.button.goesTo).toBe('questions')
        expect(JSON.stringify({ ...words, notSaved: '' })).not.toMatch(/saved\./)
      }
    }
    expect(HOME_NOT_SAVED).toBe("An answer wasn't saved. Carry on to check it.")
  })

  it('before 03:00 it never says "today", and "Hello" takes the place of the welcome after missed days', () => {
    const night = (status: DayStatus) => homeGreeting(facts({ status, isToday: false, afterGap: true }))
    expect(night('Not recorded')).toMatchObject({ title: ['Hello'], button: { words: 'Start this check-in' } })
    expect(night('Partly answered').button.words).toBe('Carry on with this check-in')
    expect(night('All answered').small).toBe('Your answers for this day are saved.')
    for (const status of STATUSES) expect(JSON.stringify(night(status))).not.toMatch(/today/i)
  })

  // Every greeting: today's status, after missed days or not, before 03:00 or not, and
  // whether a save for today failed. Then the small line without the box, and with it.
  const SO_FAR = 'Your answers so far are saved.'
  const EVERY = 'Stop at any time. Every answer saves.'
  const GAP = 'The days in between can stay empty.'
  it.each<[DayStatus, boolean, boolean, boolean, string | null, string | null]>([
    ['Not recorded', false, true, false, EVERY, null],
    ['Not recorded', true, true, false, GAP, GAP],
    ['Not recorded', false, false, false, EVERY, null],
    ['Not recorded', true, false, false, EVERY, null],
    ['Partly answered', false, true, false, SO_FAR, null],
    ['Partly answered', true, true, false, SO_FAR, null],
    ['Partly answered', false, false, false, SO_FAR, null],
    ['Partly answered', true, false, false, SO_FAR, null],
    ['All answered', false, true, false, 'Your answers for today are saved.', 'Your answers for today are saved.'],
    ['All answered', true, true, false, 'Your answers for today are saved.', 'Your answers for today are saved.'],
    ['All answered', false, false, false, 'Your answers for this day are saved.', 'Your answers for this day are saved.'],
    ['All answered', true, false, false, 'Your answers for this day are saved.', 'Your answers for this day are saved.'],
    ...STATUSES.flatMap((status) => [true, false].flatMap((afterGap) => [true, false].map((isToday) =>
      [status, afterGap, isToday, true, null, null] as [DayStatus, boolean, boolean, boolean, null, null]))),
  ])('%s, after missed days: %s, today: %s, save failed: %s. The small line, without and with the box about a past day (D254)',
    (status, afterGap, isToday, saveFailed, without, withBox) => {
      const plain = homeGreeting(facts({ status, afterGap, isToday, saveFailed }))
      const boxed = homeGreeting(facts({ status, afterGap, isToday, saveFailed, notSavedBox: true }))
      expect(plain.small).toBe(without)
      expect(boxed).toEqual({ ...plain, small: withBox }) // nothing else changes
    })
})

describe('"Done"', () => {
  const none: DayAnswers = EMPTY_DAY
  const full: DayAnswers = {
    ratings: Object.fromEntries(q.items.map((item) => [item.id, 1 as const])),
    bleeding: { anyBleeding: false, value: 'none', periodStart: null },
  }
  const some: DayAnswers = { ...full, ratings: { item05: 1 } }
  const words = (answers: DayAnswers, { failed, past, isToday }: { failed?: string[]; past?: boolean; isToday?: boolean } = {}) =>
    doneGreeting(doneScreen(buildSteps(q, answers), answers, failed ?? []), past ?? false, isToday ?? !past)
  const BACK = { words: 'Back to Home', main: true, goesTo: 'home' }

  it('all answered', () => {
    expect(words(full)).toEqual({
      title: ['All done'], drawing: 'book', handwritten: 'See you next time.', button: BACK,
      small: 'Your answers for today are saved.', notSaved: null,
    })
    // A past day: "this day", and no handwritten line.
    expect(words(full, { past: true })).toMatchObject({ handwritten: null, button: BACK, small: 'Your answers for this day are saved.' })
  })

  it('some empty', () => {
    expect(words(some)).toEqual({
      title: ["That's it", 'for today'], drawing: 'notebook', handwritten: 'Partial days still count.', button: BACK,
      small: 'Your answers are saved.', notSaved: null,
    })
    expect(words(some, { past: true })).toMatchObject({ title: ["That's it", 'for this day'], handwritten: 'Partial days still count.' })
  })

  it('nothing answered: never says that answers are saved, or that partial days count', () => {
    for (const past of [false, true]) {
      expect(words(none, { past })).toMatchObject({ handwritten: null, small: "Nothing is answered yet. It's fine to leave this day empty." })
    }
    // One answer is enough to be something, bleeding included.
    expect(words({ ...none, bleeding: full.bleeding }).small).toBe('Your answers are saved.')
  })

  it('a failed save: the amber box takes the place of both lines, and never "All done" (D187)', () => {
    for (const answers of [none, some, full]) {
      for (const past of [false, true]) {
        const failed = words(answers, { failed: ['item14'], past })
        expect(failed).toMatchObject({
          title: ["That's it", past ? 'for this day' : 'for today'], handwritten: null, small: null,
          notSaved: "An answer wasn't saved. Tap the question to check it.", button: BACK,
        })
      }
    }
  })

  it('today before 03:00 says "this day"', () => {
    expect(words(some, { isToday: false }).title).toEqual(["That's it", 'for this day'])
    expect(words(full, { isToday: false })).toMatchObject({ handwritten: 'See you next time.', small: 'Your answers for this day are saved.' })
  })
})
