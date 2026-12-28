// When "✓ Saved" may show, and which questions go in the "not saved" box on
// "Done" (D186, D187). All data is made up.

import { describe, expect, it } from 'vitest'
import { EMPTY_DAY, type DayAnswers } from './flow.ts'
import { createSaveState, takeStored } from './saveState.ts'

const Q = 'item01'
const day = (ratings: DayAnswers['ratings'], bleeding = EMPTY_DAY.bleeding): DayAnswers => ({ ratings, bleeding })

describe('the line above the question', () => {
  it('follows storage when nothing is being saved: also on coming back to an earlier answer', () => {
    const saves = createSaveState()
    expect(saves.statusLine(Q, false)).toBe('not-answered')
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('is empty while the save runs, then "Saved"', () => {
    const saves = createSaveState()
    const save = saves.begin(Q)
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.worked(save)
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('a slow save: Next, then Back, is still empty until it is stored', () => {
    const saves = createSaveState()
    const slow = saves.begin(Q)
    saves.opened('item02')
    expect(saves.statusLine('item02', false)).toBe('not-answered')
    saves.opened(Q)
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.worked(slow)
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('another question being saved meanwhile changes nothing', () => {
    const saves = createSaveState()
    const slow = saves.begin(Q)
    saves.worked(saves.begin('item02'))
    expect(saves.statusLine('item02', true)).toBe('saved')
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.worked(slow)
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('two quick answers to one question: only the newest save counts', () => {
    const saves = createSaveState()
    const first = saves.begin(Q)
    const second = saves.begin(Q)
    saves.worked(first)
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.worked(second)
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('clearing: empty while it is stored, then "Not answered yet"', () => {
    const saves = createSaveState()
    saves.worked(saves.begin(Q))
    const clearing = saves.begin(Q)
    expect(saves.statusLine(Q, false)).toBe('empty')
    saves.worked(clearing)
    expect(saves.statusLine(Q, false)).toBe('not-answered')
  })

  it('a failed save: stays empty on that screen, even once the stored answer is back', () => {
    const saves = createSaveState()
    saves.failed(saves.begin(Q))
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.readAgain(saves.savesBegun())
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.opened(Q)
    expect(saves.statusLine(Q, true)).toBe('saved') // what is on screen now is what is stored
  })

  it('opened again before the day has been read again: still empty, because the answer shown may not be stored', () => {
    const saves = createSaveState()
    saves.failed(saves.begin(Q))
    saves.opened('item02')
    saves.opened(Q)
    expect(saves.statusLine(Q, true)).toBe('empty')
    saves.readAgain(saves.savesBegun())
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('tapping again after a failure works as usual', () => {
    const saves = createSaveState()
    saves.failed(saves.begin(Q))
    saves.worked(saves.begin(Q))
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('the three bleeding questions count as one, because one answer can change all three (D148)', () => {
    const saves = createSaveState()
    const yes = saves.begin('anyBleeding')
    for (const key of ['anyBleeding', 'bleedingKind', 'periodStart']) expect(saves.statusLine(key, true), key).toBe('empty')
    expect(saves.statusLine(Q, true)).toBe('saved')
    saves.worked(yes)
    for (const key of ['anyBleeding', 'bleedingKind', 'periodStart']) expect(saves.statusLine(key, true), key).toBe('saved')
  })
})

describe('reading the day again after a failure', () => {
  it('never takes away a newer answer that is still being saved, or was saved since', () => {
    const saves = createSaveState()
    saves.failed(saves.begin('item01'))
    const readFrom = saves.savesBegun()
    saves.begin('item02') // running
    saves.worked(saves.begin('item03')) // saved since
    const keep = saves.readAgain(readFrom)
    const shown = day({ item01: 5, item02: 4, item03: 3, item04: 2 })
    const stored = day({ item01: 1, item04: 2 })
    expect(takeStored(shown, stored, keep).ratings).toEqual({ item01: 1, item02: 4, item03: 3, item04: 2 })
  })

  it('takes everything stored when there is nothing newer, bleeding included', () => {
    const saves = createSaveState()
    saves.failed(saves.begin('anyBleeding'))
    const stored = day({ item01: 1 }, { anyBleeding: false, value: 'none', periodStart: null })
    const shown = day({ item01: 1, item02: 6 }, { anyBleeding: true, value: null, periodStart: null })
    expect(takeStored(shown, stored, saves.readAgain(saves.savesBegun()))).toEqual(stored)
  })

  it('keeps the bleeding answers together if one of them has a newer save', () => {
    const saves = createSaveState()
    saves.failed(saves.begin('anyBleeding'))
    const readFrom = saves.savesBegun()
    saves.begin('anyBleeding')
    const shown = day({}, { anyBleeding: false, value: 'none', periodStart: null })
    expect(takeStored(shown, day({}), saves.readAgain(readFrom)).bleeding).toEqual(shown.bleeding)
  })
})

describe('the "not saved" box on "Done" (D187)', () => {
  it('holds a question whose save failed, until it is opened again', () => {
    const saves = createSaveState()
    saves.failed(saves.begin(Q))
    saves.opened('done')
    saves.opened('item02')
    expect(saves.notSaved()).toEqual([Q])
    saves.opened(Q)
    expect(saves.notSaved()).toEqual([])
  })

  it('or until a newer save for it has worked, not just started', () => {
    const saves = createSaveState()
    saves.failed(saves.begin(Q))
    const again = saves.begin(Q)
    expect(saves.notSaved()).toEqual([Q])
    saves.worked(again)
    expect(saves.notSaved()).toEqual([])
  })

  it('an older save that works late does not take a newer failure out', () => {
    const saves = createSaveState()
    const older = saves.begin(Q)
    const newer = saves.begin(Q)
    saves.failed(newer)
    saves.worked(older)
    expect(saves.notSaved()).toEqual([Q])
  })

  it('an older failure that arrives after a newer save worked is not put in', () => {
    const saves = createSaveState()
    const older = saves.begin(Q)
    saves.worked(saves.begin(Q))
    saves.failed(older)
    expect(saves.notSaved()).toEqual([])
    expect(saves.statusLine(Q, true)).toBe('saved')
  })

  it('"Done" waits for any save that is still running', () => {
    const saves = createSaveState()
    expect(saves.isRunning()).toBe(false)
    const one = saves.begin('item01')
    const two = saves.begin('item02')
    saves.worked(one)
    expect(saves.isRunning()).toBe(true)
    saves.failed(two)
    expect(saves.isRunning()).toBe(false)
  })
})

describe('the line in the bottom bar after a failed save', () => {
  const ORDER = ['anyBleeding', 'item01', 'item02', 'item03']
  const here = { kind: 'here' }
  const earlier = (key: string) => ({ kind: 'earlier', key })

  it('on the question that is still showing: "tap your answer again"', () => {
    const saves = createSaveState()
    expect(saves.failedLine(Q, ORDER)).toBeNull()
    const save = saves.begin(Q)
    expect(saves.failedLine(Q, ORDER)).toBeNull()
    saves.failed(save)
    expect(saves.failedLine(Q, ORDER)).toEqual(here)
    // Tapped again: hidden while that runs, and gone once it worked.
    const again = saves.begin(Q)
    expect(saves.failedLine(Q, ORDER)).toBeNull()
    saves.worked(again)
    expect(saves.failedLine(Q, ORDER)).toBeNull()
  })

  it('fails after Next, then the next question is answered: the line stays, and leads to the failed question only', () => {
    const saves = createSaveState()
    const slow = saves.begin('item01')
    saves.opened('item02')
    saves.failed(slow)
    expect(saves.failedLine('item02', ORDER)).toEqual(earlier('item01')) // never "here": item02 has nothing to tap again
    const next = saves.begin('item02')
    expect(saves.failedLine('item02', ORDER)).toEqual(earlier('item01'))
    saves.worked(next)
    expect(saves.failedLine('item02', ORDER)).toEqual(earlier('item01'))
    expect(saves.statusLine('item02', true)).toBe('saved')
    // Following it: item02 is left saved, and item01 shows what is stored.
    saves.readAgain(1)
    saves.opened('item01')
    expect(saves.failedLine('item01', ORDER)).toBeNull()
    expect(saves.statusLine('item01', false)).toBe('not-answered')
    expect(saves.statusLine('item02', true)).toBe('saved')
    expect(saves.notSaved()).toEqual([]) // the same rule as the box on "Done"
  })

  it('two failures: the first in question order, then the other one', () => {
    const saves = createSaveState()
    saves.failed(saves.begin('item02'))
    saves.failed(saves.begin('item01'))
    expect(saves.failedLine('item03', ORDER)).toEqual(earlier('item01'))
    expect(saves.failedLine('item01', ORDER)).toEqual(here)
    saves.opened('item01')
    expect(saves.failedLine('item01', ORDER)).toEqual(earlier('item02'))
    saves.opened('item02')
    expect(saves.failedLine('item02', ORDER)).toBeNull()
  })

  it('goes when a newer save for that question has worked', () => {
    const saves = createSaveState()
    const first = saves.begin('item01')
    const second = saves.begin('item01')
    saves.failed(first)
    expect(saves.failedLine('item02', ORDER)).toEqual(earlier('item01'))
    saves.worked(second)
    expect(saves.failedLine('item02', ORDER)).toBeNull()
  })

  it('never leads to a question that is not asked any more', () => {
    const saves = createSaveState()
    saves.failed(saves.begin('periodStart'))
    expect(saves.failedLine('item01', ORDER)).toBeNull()
  })
})
