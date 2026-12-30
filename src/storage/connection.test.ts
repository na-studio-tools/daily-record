// D42/D47: the app never hangs on an old open copy, and saved answers
// survive when an old copy gives way to a newer version.
// Uses the in-memory stand-in database (test only). All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSteps, firstUnansweredKey } from '../checkin/flow.ts'
import { loadDayAnswers } from '../checkin/loadDay.ts'
import { readHandTestOptions } from '../devHandTest.ts'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import {
  createWriteGate, giveWay, isCalmMessage, offersReload, openProblem, reloadDelay, statusMessage, type GiveWayOutcome,
} from './connection.ts'
import { DB_NAME, DB_VERSION, openTrackerDB, TEST_SCOPE, type RatingValue, type TrackerDatabase } from './db.ts'
import { answerAnyBleeding, answerBleedingKind, answerPeriodStart, saveRating } from './records.ts'

const TODAY = '2026-12-19'
const NEWER = DB_VERSION + 1 // acts as a newer version of the app

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

describe('a blocked upgrade (recreated)', () => {
  it('says it is blocked, then carries on once the old copy closes', async () => {
    // An old copy that never gives way (like one from before D42).
    const old = await openTrackerDB()

    let opened = false
    const blockedSeen = new Promise<void>((resolve) => {
      openTrackerDB(DB_NAME, { version: NEWER, blocked: resolve }).then((newer) => {
        opened = true
        newer.close()
      })
    })
    await blockedSeen
    expect(opened).toBe(false) // still waiting, not hanging silently

    old.close()
    await vi.waitFor(() => expect(opened).toBe(true))
  })
})

describe('an old copy gives way to a newer version', () => {
  it('closes its connection so the newer version opens', async () => {
    const gate = createWriteGate()
    let gaveWay: Promise<GiveWayOutcome> | undefined
    const old = await openTrackerDB(DB_NAME, { blocking: () => { gaveWay = giveWay(old, gate) } })

    const newer = await openTrackerDB(DB_NAME, { version: NEWER })
    expect(newer.version).toBe(NEWER)
    expect(await gaveWay).toBe('saved')
    newer.close()
  })

  it('a half-done check-in is still there after the switch, including a save in progress', async () => {
    const gate = createWriteGate()
    let gaveWay: Promise<GiveWayOutcome> | undefined
    // Notes the order of events. In a real browser, reloading can cancel a
    // save that is halfway through, so the save must finish BEFORE closing.
    const order: string[] = []
    const watched = { close: () => { order.push('connection closed'); old.close() } } as TrackerDatabase
    const old = await openTrackerDB(DB_NAME, { blocking: () => { gaveWay = giveWay(watched, gate) } })

    // Half a check-in in test mode: the bleeding questions and two items...
    await gate.run(() => answerAnyBleeding(old, 'test', TODAY, true))
    await gate.run(() => answerBleedingKind(old, 'test', TODAY, 'spotting'))
    await gate.run(() => answerPeriodStart(old, 'test', TODAY, false))
    await gate.run(() => saveRating(old, TEST_SCOPE, TODAY, 'item01', 2))
    await gate.run(() => saveRating(old, TEST_SCOPE, TODAY, 'item02', 5))
    // ...and a third tap whose save is still in progress when the newer version arrives.
    const inProgress = gate.run(() => saveRating(old, TEST_SCOPE, TODAY, 'item03', 3))
    inProgress.then(() => order.push('item03 saved'))

    const newer = await openTrackerDB(DB_NAME, { version: NEWER })
    await inProgress
    expect(await gaveWay).toBe('saved')
    expect(order).toEqual(['item03 saved', 'connection closed'])

    // What the reloaded page reads back.
    const answers = await loadDayAnswers(newer, TEST_SCOPE, TODAY)
    expect(answers.bleeding).toEqual({ anyBleeding: true, value: 'spotting', periodStart: false })
    expect(answers.ratings).toEqual({ item01: 2, item02: 5, item03: 3 })
    // It reopens at the first empty question; item04 onwards are still empty.
    expect(firstUnansweredKey(buildSteps(placeholderQuestionnaire, answers), answers)).toBe('item04')
    // Every change is still in history: 3 bleeding answers + 3 ratings.
    expect(await newer.count('history')).toBe(6)
    newer.close()
  })

  it('if a save in progress failed, it says to check the last answer (D47)', async () => {
    const gate = createWriteGate()
    const old = await openTrackerDB()

    // A save that fails: 7 is not a valid rating.
    const failing = gate.run(() => saveRating(old, TEST_SCOPE, TODAY, 'item01', 7 as RatingValue))
    const outcome = giveWay(old, gate)
    await expect(failing).rejects.toThrow()

    expect(await outcome).toBe('check')
    expect(statusMessage('updating', 'check')).toBe(
      'A newer version of this app has opened. Reloading… Please check your last answer after the page opens.',
    )
  })

  it('"Your answers are saved" is only shown when every save in progress succeeded', () => {
    expect(statusMessage('updating', 'saved')).toBe(
      'A newer version of this app has opened. Your answers are saved. Reloading…',
    )
    expect(statusMessage('updating', 'check')).not.toContain('saved')
    expect(statusMessage('updating', null)).not.toContain('saved')
  })
})

describe('the write gate', () => {
  it('starts no new save once giving way has begun', async () => {
    const gate = createWriteGate()
    void gate.close()
    const write = vi.fn(async () => 'written')
    await expect(gate.run(write)).rejects.toThrow()
    expect(write).not.toHaveBeenCalled()
  })

  it('passes a save result straight through while open', async () => {
    const gate = createWriteGate()
    await expect(gate.run(async () => 42)).resolves.toBe(42)
    expect(await gate.close()).toBe(true) // nothing in progress
  })
})

describe('when the database cannot be opened', () => {
  it('recognises a database that belongs to a newer version of the app', async () => {
    const newer = await openTrackerDB(DB_NAME, { version: NEWER })
    newer.close()
    const error = await openTrackerDB().catch((e: unknown) => e)
    expect(openProblem(error)).toBe('newer-version')
  })

  it('treats any other failure as "cannot open"', () => {
    expect(openProblem(new Error('made-up failure'))).toBe('cannot-open')
    expect(openProblem(undefined)).toBe('cannot-open')
  })
})

describe('status wording (D42/D47)', () => {
  it('uses the approved wording', () => {
    expect(statusMessage('blocked')).toBe(
      'This app is open in another tab or window. Close it and this page will carry on.',
    )
    expect(statusMessage('newer-version')).toBe(
      'A newer version of this app is open on this device. Reload this page to carry on.',
    )
    expect(statusMessage('cannot-open')).toBe(
      "This app can't open its saved answers on this device, so nothing can be saved right now. Try closing the app and opening it again.",
    )
    expect(statusMessage('lost')).toBe(
      'The app needs to reload before it can save again. Answers you saved earlier are not affected. After it opens, please check your last answers.',
    )
  })

  it('"Update now" never says a newer version has opened, because it has not yet (D118)', () => {
    expect(statusMessage('update-now', null)).toBe('Updating…')
    expect(statusMessage('update-now', 'saved')).toBe('Updating… Your answers are saved.')
    expect(statusMessage('update-now', 'check')).toBe('Updating… Please check your last answer after the page opens.')
    expect(offersReload('update-now')).toBe(false)
  })

  it('only "Updating…" with nothing wrong is in the calm green box (D119)', () => {
    expect(isCalmMessage('update-now', null)).toBe(true)
    expect(isCalmMessage('update-now', 'saved')).toBe(true)
    expect(isCalmMessage('update-now', 'check')).toBe(false)
    for (const kind of ['blocked', 'updating', 'newer-version', 'cannot-open', 'lost'] as const) {
      expect(isCalmMessage(kind, null)).toBe(false)
    }
  })

  it('"check your last answer" stays up for 5 seconds, everything else for 1.5 (D119)', () => {
    expect(reloadDelay('check')).toBe(5000)
    expect(reloadDelay('saved')).toBe(1500)
  })

  it('offers a Reload button only where the person has to reload', () => {
    expect(offersReload('newer-version')).toBe(true)
    expect(offersReload('lost')).toBe(true)
    expect(offersReload('blocked')).toBe(false) // carries on by itself
    expect(offersReload('updating')).toBe(false) // reloads by itself
    expect(offersReload('cannot-open')).toBe(false)
  })
})

describe('dev-only hand-test switches', () => {
  it('are off unless "handtest" is in the address', () => {
    expect(readHandTestOptions('')).toBeNull()
    expect(readHandTestOptions('?newer')).toBeNull()
  })

  it('always use a separate made-up database, never the normal one', () => {
    const plain = readHandTestOptions('?handtest')
    expect(plain).toEqual({ dbName: `${DB_NAME}-handtest-1`, newer: false, stubborn: false, pastDays: false, recordDays: 0, gapDays: 0, clock: null, awayHours: 0, trouble: null, backedUpDaysAgo: 0, noteTrouble: null, noCopy: false, textSizes: [] })
    expect(readHandTestOptions('?handtest=2&newer')).toEqual({ dbName: `${DB_NAME}-handtest-2`, newer: true, stubborn: false, pastDays: false, recordDays: 0, gapDays: 0, clock: null, awayHours: 0, trouble: null, backedUpDaysAgo: 0, noteTrouble: null, noCopy: false, textSizes: [] })
    expect(readHandTestOptions('?handtest=1&stubborn')?.stubborn).toBe(true)
    expect(readHandTestOptions('?handtest=../x')).toBeNull()
  })
})
