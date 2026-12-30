// The words about notes, exactly as approved (D255, D256). All notes are made up.

import { describe, expect, it } from 'vitest'
import type { NoteProblem } from './noteEditor.ts'
import { doneButton, homeNoteWords, noteLabel, noteTitle, problemWords, questionButton, reloadNote } from './noteWords.ts'
import type { HeldNote } from './rescue.ts'

const note = (hasWords: boolean, problem: NoteProblem | null = null) => ({ hasWords: () => hasWords, problem: () => problem })
const NOT_SAVED: NoteProblem = { kind: 'not-saved' }
const NOT_REMOVED: NoteProblem = { kind: 'not-removed' }
const OTHERS: NoteProblem[] = [{ kind: 'too-long', over: 5 }, { kind: 'changed-elsewhere', words: 'Made-up words.' }]

describe('the button on a question', () => {
  it('with and without a note', () => {
    expect(questionButton(note(false), true)).toEqual({ words: '+ Note', name: 'Add a note about today', failed: false })
    expect(questionButton(note(true), true)).toEqual({ words: 'Note', name: 'Change your note about today', failed: false })
    expect(questionButton(note(false), false).name).toBe('Add a note about this day')
    expect(questionButton(note(true), false).name).toBe('Change your note about this day')
  })

  it('the name for screen readers has the words on the button in it (D258)', () => {
    for (const isToday of [true, false]) {
      for (const state of [note(false), note(true), note(true, NOT_SAVED), note(false, NOT_REMOVED)]) {
        const { words, name } = questionButton(state, isToday)
        expect(name!.toLowerCase()).toContain(words.replace('+ ', '').toLowerCase())
      }
    }
  })

  it('not saved', () => {
    for (const problem of [NOT_SAVED, ...OTHERS]) {
      expect(questionButton(note(true, problem), true)).toEqual({ words: 'Note not saved', name: 'Note not saved. Open it.', failed: true })
    }
    expect(questionButton(note(false, NOT_REMOVED), true)).toEqual({ words: 'Note not removed', name: 'Note not removed. Open it.', failed: true })
  })
})

it('the button on "Done"', () => {
  expect(doneButton(note(false), true).words).toBe('+ Add a note about today')
  expect(doneButton(note(true), true).words).toBe('Change your note about today')
  expect(doneButton(note(false), false).words).toBe('+ Add a note about this day')
  expect(doneButton(note(true), false).words).toBe('Change your note about this day')
  for (const problem of [NOT_SAVED, ...OTHERS]) expect(doneButton(note(true, problem), true)).toMatchObject({ words: "Your note isn't saved. Open it.", failed: true })
  expect(doneButton(note(false, NOT_REMOVED), true)).toMatchObject({ words: "Your note isn't removed. Open it.", failed: true })
})

it('the title and the label of the page', () => {
  expect([noteTitle(true), noteLabel(true)]).toEqual(['A note for today', 'Anything that might help explain today'])
  expect([noteTitle(false), noteLabel(false)]).toEqual(['A note for this day', 'Anything that might help explain this day'])
})

it('the messages on the page', () => {
  expect(problemWords(NOT_SAVED)).toBe('Not saved. Your note is still here.')
  expect(problemWords(NOT_REMOVED)).toBe('Not removed. Your note is still saved.')
  expect(problemWords({ kind: 'too-long', over: 120 })).toBe('Too long to save. Take out 120 characters. Your words are still here.')
  expect(problemWords({ kind: 'too-long', over: 1 })).toBe('Too long to save. Take out 1 character. Your words are still here.')
  expect(problemWords({ kind: 'changed-elsewhere', words: 'x' })).toBe("This note was changed somewhere else. These words weren't saved:")
})

it('the box on Home names the day, and never "today" before 03:00', () => {
  const words = (date: string, kind: NoteProblem['kind'], isToday = true) => homeNoteWords(date, kind, '2026-12-29', isToday)
  expect(words('2026-12-29', 'not-saved')).toBe("Your note for today isn't saved yet. Open it to try again.")
  expect(words('2026-12-29', 'not-saved', false)).toBe("Your note for this day isn't saved yet. Open it to try again.")
  expect(words('2026-12-27', 'not-saved')).toBe("Your note for Sunday 27 December isn't saved yet. Open it to try again.")
  expect(words('2026-12-27', 'not-removed')).toBe("Your note for Sunday 27 December isn't removed yet. Open it to try again.")
  expect(words('2026-12-29', 'too-long')).toBe("Your note for today isn't saved yet. It's too long. Open it to make it shorter.")
  expect(words('2026-12-29', 'changed-elsewhere')).toBe("Part of your note for today isn't saved yet. Open it to check.")
})

describe('on the reload screen', () => {
  const held = (date: string, text: string): HeldNote => ({ dataset: 'real', date, text, basis: null, mine: [] })

  it('nothing if every note is saved', () => {
    expect(reloadNote([], true)).toBeNull()
    expect(reloadNote([], false)).toBeNull()
  })

  it('kept over the reload: no words are shown', () => {
    expect(reloadNote([held('2026-12-29', 'Made-up words.')], true)).toEqual({ line: "Your note isn't saved yet. Tap Reload and the app will try again.", words: [] })
    expect(reloadNote([held('2026-12-29', 'One.'), held('2026-12-28', 'Two.')], true)?.line).toBe("Your notes aren't saved yet. Tap Reload and the app will try again.")
    expect(reloadNote([held('2026-12-29', '')], true)?.line).toBe("Your note isn't removed yet. Tap Reload and the app will try again.")
  })

  it('not kept: the words are shown, with their day if there are several', () => {
    expect(reloadNote([held('2026-12-29', 'Made-up words.')], false)).toEqual({
      line: "Your note isn't saved, and will be lost when you reload. Copy it first if you want to keep it:",
      words: [{ day: null, text: 'Made-up words.' }],
    })
    expect(reloadNote([held('2026-12-29', 'One.'), held('2026-12-28', 'Two.'), held('2026-12-27', '')], false)?.words).toEqual([
      { day: 'Tuesday 29 December', text: 'One.' }, { day: 'Monday 28 December', text: 'Two.' },
    ])
    expect(reloadNote([held('2026-12-29', '')], false)).toEqual({ line: "Your note isn't removed. You can clear it again after the reload.", words: [] })
  })
})
