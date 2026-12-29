// D147: the reads and saves of one open check-in, and that late results of a
// replaced one do nothing. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it, vi } from 'vitest'
import { createWriteGate } from '../storage/connection.ts'
import { openTrackerDB, TEST_SCOPE, type RatingValue } from '../storage/db.ts'
import { saveRating } from '../storage/records.ts'
import type { DayAnswers } from './flow.ts'
import { loadDayAnswers } from './loadDay.ts'
import { createOpenDay } from './openDay.ts'

const DAY = '2026-12-18'
const stored: DayAnswers = { ratings: { item01: 3 }, bleeding: { anyBleeding: null, value: null, periodStart: null } }

// A promise that the test finishes by hand.
function later<T>() {
  let finish: (value: T) => void = () => {}
  let fail = () => {}
  const promise = new Promise<T>((resolve, reject) => {
    finish = resolve
    fail = () => reject(new Error('made-up failure'))
  })
  return { promise, finish, fail }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function set(read: () => Promise<DayAnswers> = async () => stored) {
  const stop = vi.fn()
  const watch = vi.fn((_: Promise<unknown>) => stop)
  const cannotRead = vi.fn()
  const screen = { ended: vi.fn(), saved: vi.fn(), failed: vi.fn(), stored: vi.fn() }
  const day = createOpenDay({ read, gate: createWriteGate(), watch, cannotRead })
  return { day, stop, watch, cannotRead, screen }
}
const nothingOn = ({ saved, failed, stored }: ReturnType<typeof set>['screen']) => {
  for (const told of [saved, failed, stored]) expect(told).not.toHaveBeenCalled()
}

describe('reading the day', () => {
  it('shows what is stored, and is watched', async () => {
    const { day, watch, cannotRead } = set()
    const show = vi.fn()
    day.load(show)
    expect(watch).toHaveBeenCalledTimes(1)
    await settle()
    expect(show).toHaveBeenCalledExactlyOnceWith(stored)
    expect(cannotRead).not.toHaveBeenCalled()
  })

  it('tells the app straight away if the day cannot be read', async () => {
    const { day, cannotRead } = set(() => Promise.reject(new Error('made-up failure')))
    const show = vi.fn()
    day.load(show)
    await settle()
    expect(cannotRead).toHaveBeenCalledTimes(1)
    expect(show).not.toHaveBeenCalled()
  })

  it('a result that was dropped does nothing, even if it is a failure', async () => {
    for (const end of ['finish', 'fail'] as const) {
      const reading = later<DayAnswers>()
      const { day, stop, cannotRead } = set(() => reading.promise)
      const show = vi.fn()
      day.load(show)()
      expect(stop).toHaveBeenCalled()
      reading[end](stored)
      await settle()
      expect(show).not.toHaveBeenCalled()
      expect(cannotRead).not.toHaveBeenCalled()
    }
  })
})

describe('saving an answer', () => {
  it('says saved only once it is, and is watched', async () => {
    const { day, watch, screen } = set()
    const saving = later<void>()
    const done = day.saveAnswer(() => saving.promise, screen)
    expect(watch).toHaveBeenCalledTimes(1)
    await settle()
    nothingOn(screen)
    saving.finish()
    await done
    expect(screen.saved).toHaveBeenCalledTimes(1)
    expect(screen.failed).not.toHaveBeenCalled()
  })

  it('a failed save with a readable day says so and shows what is stored', async () => {
    const { day, screen, cannotRead } = set()
    await day.saveAnswer(() => Promise.reject(new Error('made-up failure')), screen)
    await settle()
    expect(screen.failed).toHaveBeenCalledTimes(1)
    expect(screen.stored).toHaveBeenCalledExactlyOnceWith(stored)
    expect(screen.saved).not.toHaveBeenCalled()
    expect(cannotRead).not.toHaveBeenCalled()
  })

  it('a failed save with an unreadable day tells the app straight away', async () => {
    const { day, screen, cannotRead } = set(() => Promise.reject(new Error('made-up failure')))
    await day.saveAnswer(() => Promise.reject(new Error('made-up failure')), screen)
    await settle()
    expect(cannotRead).toHaveBeenCalledTimes(1)
  })
})

describe('what was really saved (D148)', () => {
  it('is shown, before "Saved"', async () => {
    const { day, screen } = set()
    const told: string[] = []
    screen.saved.mockImplementation(() => told.push('saved'))
    await day.saveAnswer(async () => 'all three answers', screen, (saved) => told.push(saved))
    expect(told).toEqual(['all three answers', 'saved'])
  })

  it('an older result never replaces a newer tap: Yes, then a quick No', async () => {
    const yes = later<string>()
    const no = later<string>()
    const { day, screen } = set()
    const kept = vi.fn()
    const first = day.saveAnswer(() => yes.promise, screen, kept)
    const second = day.saveAnswer(() => no.promise, screen, kept)
    yes.finish('Yes, with follow-ups')
    await first
    expect(kept).not.toHaveBeenCalled()
    no.finish('No')
    await second
    expect(kept).toHaveBeenCalledExactlyOnceWith('No')
  })

  it('a rating saved since does not count as newer: it says nothing about bleeding', async () => {
    const yes = later<string>()
    const { day, screen } = set()
    const kept = vi.fn()
    const first = day.saveAnswer(() => yes.promise, screen, kept)
    await day.saveAnswer(async () => 'a rating', screen)
    yes.finish('Yes, with follow-ups')
    await first
    expect(kept).toHaveBeenCalledExactlyOnceWith('Yes, with follow-ups')
  })

  it('a failed save keeps nothing: "Not saved", and the stored day', async () => {
    const { day, screen } = set()
    const kept = vi.fn()
    await day.saveAnswer(() => Promise.reject(new Error('made-up failure')), screen, kept)
    await settle()
    expect(kept).not.toHaveBeenCalled()
    expect(screen.failed).toHaveBeenCalledTimes(1)
    expect(screen.stored).toHaveBeenCalledExactlyOnceWith(stored)
  })

  it('nor does one that ends after the check-in was replaced', async () => {
    const yes = later<string>()
    const { day, screen } = set()
    const kept = vi.fn()
    const saving = day.saveAnswer(() => yes.promise, screen, kept)
    day.close()
    yes.finish('Yes, with follow-ups')
    await saving
    expect(kept).not.toHaveBeenCalled()
  })
})

describe('once the check-in has been replaced', () => {
  it('a day that finishes loading late does nothing', async () => {
    const reading = later<DayAnswers>()
    const { day, stop, cannotRead } = set(() => reading.promise)
    const show = vi.fn() // sets answers, and may open "All questions"
    day.load(show)
    day.close()
    expect(stop).toHaveBeenCalled() // so it can't set off the 5 second alarm
    reading.finish(stored)
    await settle()
    expect(show).not.toHaveBeenCalled()
    expect(cannotRead).not.toHaveBeenCalled()
  })

  it('nor does one that fails late: no reload screen', async () => {
    const reading = later<DayAnswers>()
    const { day, cannotRead } = set(() => reading.promise)
    day.load(vi.fn())
    day.close()
    reading.fail()
    await settle()
    expect(cannotRead).not.toHaveBeenCalled()
  })

  it('a save that ends late never says "Saved" or "Not saved", but stays watched', async () => {
    for (const end of ['finish', 'fail'] as const) {
      const saving = later<void>()
      const { day, screen, stop, watch, cannotRead } = set()
      const done = day.saveAnswer(() => saving.promise, screen)
      day.close()
      expect(watch).toHaveBeenCalledTimes(1)
      expect(stop).not.toHaveBeenCalled()
      saving[end]()
      await done
      await settle()
      nothingOn(screen)
      expect(screen.ended).toHaveBeenCalledExactlyOnceWith(end === 'finish') // but it is noted (D195)
      expect(cannotRead).not.toHaveBeenCalled()
    }
  })

  it('a failed save whose reading back is still going shows nothing either', async () => {
    const reading = later<DayAnswers>()
    const { day, screen } = set(() => reading.promise)
    await day.saveAnswer(() => Promise.reject(new Error('made-up failure')), screen)
    day.close()
    reading.finish(stored)
    await settle()
    expect(screen.stored).not.toHaveBeenCalled()
  })

  it('and it reads nothing more', () => {
    const read = vi.fn(async () => stored)
    const { day } = set(read)
    day.close()
    day.load(vi.fn())
    expect(read).not.toHaveBeenCalled()
  })
})

it('"Done" is told what is really saved, saves still in progress included, not what the screen showed', async () => {
  globalThis.indexedDB = new IDBFactory()
  const db = await openTrackerDB()
  const { day, screen } = set(() => loadDayAnswers(db, TEST_SCOPE, DAY))
  // Next is tapped straight after the last two answers. The second can't be saved: 7 isn't a rating.
  void day.saveAnswer(() => saveRating(db, TEST_SCOPE, DAY, 'item13', 2), screen)
  void day.saveAnswer(() => saveRating(db, TEST_SCOPE, DAY, 'item14', 7 as RatingValue), screen)
  const onDone = await new Promise<DayAnswers>((resolve) => day.load(resolve))
  expect(onDone.ratings).toEqual({ item13: 2 })
  day.close()
  db.close()
})

describe("today's check-in stays open underneath a past day (D194)", () => {
  it('each answer goes to the day it was given on, in the right set, and neither reads the other', async () => {
    globalThis.indexedDB = new IDBFactory()
    const db = await openTrackerDB()
    const REAL = { dataset: 'real', instrumentId: 'instrument-a' } as const
    const PAST = '2026-12-15'
    const gate = createWriteGate()
    const open = (date: string) => createOpenDay({ read: () => loadDayAnswers(db, REAL, date), gate, watch: () => () => {}, cannotRead: () => {} })
    const screen = { ended: () => {}, saved: () => {}, failed: () => {}, stored: () => {} }
    const today = open(DAY)
    const past = open(PAST)
    // Today's answer is still being saved while the past day is answered.
    const first = today.saveAnswer(() => saveRating(db, REAL, DAY, 'item01', 5), screen)
    const second = past.saveAnswer(() => saveRating(db, REAL, PAST, 'item01', 2), screen)
    await Promise.all([first, second])

    const read = (day: ReturnType<typeof open>) => new Promise<DayAnswers>((resolve) => day.load(resolve))
    expect((await read(today)).ratings).toEqual({ item01: 5 })
    expect((await read(past)).ratings).toEqual({ item01: 2 })
    expect((await loadDayAnswers(db, TEST_SCOPE, DAY)).ratings).toEqual({})

    // Closing the past day leaves today's open.
    past.close()
    expect((await read(today)).ratings).toEqual({ item01: 5 })
    db.close()
  })
})
