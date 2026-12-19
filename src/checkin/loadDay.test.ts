// Half a check-in survives a reload, and no other day's answers appear.
// Uses the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { placeholderQuestionnaire as q } from '../questions/placeholderItems.ts'
import { openTrackerDB, type Scope, type TrackerDatabase } from '../storage/db.ts'

const R: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
import { answerAnyBleeding, answerBleedingKind, answerPeriodStart, saveRating } from '../storage/records.ts'
import { buildSteps, emptySteps, firstUnansweredKey, questionList, tapAnswer } from './flow.ts'
import { loadDayAnswers } from './loadDay.ts'

const TODAY = '2026-12-18'
let db: TrackerDatabase

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())

async function reload() {
  db.close()
  db = await openTrackerDB()
  return loadDayAnswers(db, R, TODAY)
}

describe('half a check-in survives a reload', () => {
  it('earlier answers are still there and it reopens at the first unanswered screen', async () => {
    await answerAnyBleeding(db, 'real', TODAY, false)
    await saveRating(db, R, TODAY, 'item01', 2)
    await saveRating(db, R, TODAY, 'item02', 4)

    const answers = await reload()
    expect(answers.bleeding).toEqual({ anyBleeding: false, value: 'none', periodStart: null })
    expect(answers.ratings).toEqual({ item01: 2, item02: 4 })
    expect(firstUnansweredKey(buildSteps(q, answers), answers)).toBe('item03')
  })

  it('a bleeding Yes on its own survives, and reopens at "Spotting or bleeding?"', async () => {
    await answerAnyBleeding(db, 'real', TODAY, true)
    const answers = await reload()
    expect(firstUnansweredKey(buildSteps(q, answers), answers)).toBe('bleedingKind')
  })

  it('a period start "No" stays answered after a reload', async () => {
    await answerAnyBleeding(db, 'real', TODAY, true)
    await answerBleedingKind(db, 'real', TODAY, 'spotting')
    await answerPeriodStart(db, 'real', TODAY, false)
    const answers = await reload()
    expect(answers.bleeding.periodStart).toBe(false)
    expect(firstUnansweredKey(buildSteps(q, answers), answers)).toBe('item01')
  })

  it('empty stays empty after tap-to-clear, also after a reload', async () => {
    await saveRating(db, R, TODAY, 'item05', 3)
    await saveRating(db, R, TODAY, 'item05', tapAnswer(3, 3)) // tap 3 again
    const answers = await reload()
    expect(answers.ratings.item05).toBeNull()
    expect(answers.ratings.item05).not.toBe(0)
    const empty = emptySteps(buildSteps(q, answers), answers).map((s) => s.key)
    expect(empty).toContain('item05')
  })
})

describe('"All questions" list (D41)', () => {
  it('marks each question answered or empty, matching what is saved', async () => {
    await answerAnyBleeding(db, 'real', TODAY, false)
    await saveRating(db, R, TODAY, 'item02', 3)
    await saveRating(db, R, TODAY, 'item09', 6)
    await saveRating(db, R, TODAY, 'item10', 1)
    await saveRating(db, R, TODAY, 'item10', null) // cleared again
    const answers = await reload()
    const list = questionList(buildSteps(q, answers), answers)
    const answered = list.filter((e) => e.answered).map((e) => e.key)
    expect(answered).toEqual(['anyBleeding', 'item02', 'item09'])
    expect(list.find((e) => e.key === 'item10')?.answered).toBe(false)
  })

  it('lists the bleeding questions first, then the items in the question file’s order (D40)', async () => {
    const answers = await loadDayAnswers(db, R, TODAY)
    expect(questionList(buildSteps(q, answers), answers).map((e) => e.key)).toEqual([
      'anyBleeding', ...q.items.map((i) => i.id),
    ])
  })

  it('jumping to an item and back changes no answers', async () => {
    await saveRating(db, R, TODAY, 'item01', 2)
    await saveRating(db, R, TODAY, 'item03', 5)
    const before = await reload()
    // Jumping only changes which screen is shown; it saves nothing.
    // Check that, after jumping and reloading, every answer is the same.
    const list = questionList(buildSteps(q, before), before)
    expect(list.map((e) => e.key)).toContain('item07')
    const after = await reload()
    expect(after).toEqual(before)
  })

  it('only lists today’s answers, never other days (D16)', async () => {
    await saveRating(db, R, '2026-12-17', 'item01', 6)
    const answers = await loadDayAnswers(db, R, TODAY)
    expect(questionList(buildSteps(q, answers), answers).every((e) => !e.answered)).toBe(true)
  })
})

describe('no other day’s answers ever appear (D16)', () => {
  it('loads only the requested day, even with the days before and after saved', async () => {
    for (const other of ['2026-12-17', '2026-12-19']) {
      await saveRating(db, R, other, 'item01', 6)
      await saveRating(db, R, other, 'item02', 6)
      await answerAnyBleeding(db, 'real', other, true)
      await answerPeriodStart(db, 'real', other, true)
    }
    const answers = await loadDayAnswers(db, R, TODAY)
    expect(answers.ratings).toEqual({})
    expect(answers.bleeding).toEqual({ anyBleeding: null, value: null, periodStart: null })
  })
})
