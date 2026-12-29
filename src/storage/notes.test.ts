// Notes in the database (D255, D256). In-memory stand-in database; all data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openTrackerDB, type Scope, type TrackerDatabase } from './db.ts'
import { getNote, isBlank, NOTE_LIMIT, saveNote } from './notes.ts'
import { answerAnyBleeding, getHistory, saveRating } from './records.ts'

const DAY = '2026-12-18'
const REAL: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const t = (n: number) => new Date(Date.UTC(2026, 11, 18, 20, n)) // 20:00 + n minutes
const MARKER = 'MADE-UP-WORDS-ZEBRA'
let db: TrackerDatabase

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => {
  vi.restoreAllMocks()
  db.close()
})

const history = async () => (await getHistory(db, 'real', 'notes', DAY)).map(({ oldValue, newValue, at }) => [oldValue !== null, newValue !== null, at])
const at = (n: number) => t(n).toISOString()
const everything = async () =>
  JSON.stringify(await Promise.all([...db.objectStoreNames].map(async (name) => [await db.getAllKeys(name), await db.getAll(name)])))

describe('one note a day', () => {
  it('keeps the words exactly as typed, with when it was first saved and last changed', async () => {
    const words = '  Slept badly.\n\n🙂 "quoted", and a tab\t \n'
    await saveNote(db, 'real', DAY, words, t(1), t(1))
    await saveNote(db, 'real', DAY, `${words}More.`, t(5), t(5))
    expect(await getNote(db, 'real', DAY)).toEqual({ dataset: 'real', date: DAY, text: `${words}More.`, firstSavedAt: at(1), lastEditedAt: at(5) })
    expect(await db.count('notes')).toBe(1)
  })

  it('test and real notes, and different days, never mix (D6)', async () => {
    await saveNote(db, 'real', DAY, 'real', t(1), t(1))
    await saveNote(db, 'test', DAY, 'test', t(1), t(1))
    await saveNote(db, 'real', '2026-12-19', 'next day', t(1), t(1))
    expect((await getNote(db, 'real', DAY))?.text).toBe('real')
    expect((await getNote(db, 'test', DAY))?.text).toBe('test')
    await saveNote(db, 'test', DAY, '', t(2), t(2))
    expect((await getNote(db, 'real', DAY))?.text).toBe('real')
    expect(await getHistory(db, 'test', 'notes', DAY)).toHaveLength(2)
    expect(await getHistory(db, 'real', 'notes', DAY)).toHaveLength(1)
  })

  it('refuses a wrong day or set, and a note over the limit, without cutting it', async () => {
    await expect(saveNote(db, 'real', '18-12-2026', 'x', t(1))).rejects.toThrow()
    await expect(saveNote(db, 'other' as 'real', DAY, 'x', t(1))).rejects.toThrow()
    await saveNote(db, 'real', DAY, 'a'.repeat(NOTE_LIMIT), t(1), t(1))
    await expect(saveNote(db, 'real', DAY, 'a'.repeat(NOTE_LIMIT + 1), t(2), t(2))).rejects.toThrow()
    expect((await getNote(db, 'real', DAY))?.text).toHaveLength(NOTE_LIMIT)
  })
})

describe('clearing it', () => {
  it.each(['', '   ', ' \n\n '])('removes it completely (%j): no word of it is left anywhere in the database', async (blank) => {
    expect(isBlank(blank)).toBe(true)
    await saveNote(db, 'real', DAY, `${MARKER} one`, t(1), t(1))
    await saveNote(db, 'real', DAY, `${MARKER} two`, t(5), t(5))
    expect(await everything()).toContain(`${MARKER} two`)
    expect(await everything()).not.toContain(`${MARKER} one`)
    expect(await saveNote(db, 'real', DAY, blank, t(9), t(9))).toBeUndefined()
    expect(await getNote(db, 'real', DAY)).toBeUndefined()
    expect(await everything()).not.toContain(MARKER)
  })

  it('a new note afterwards starts afresh', async () => {
    await saveNote(db, 'real', DAY, 'one', t(1), t(1))
    await saveNote(db, 'real', DAY, '', t(2), t(2))
    await saveNote(db, 'real', DAY, 'two', t(3), t(3))
    expect((await getNote(db, 'real', DAY))?.firstSavedAt).toBe(at(3))
  })

  it('a day that never had one: nothing is written', async () => {
    await saveNote(db, 'real', DAY, '  ', t(1), t(1))
    expect(await db.count('notes') + await db.count('history')).toBe(0)
  })
})

describe('its history: whether there was a note, and when. Never a word of it.', () => {
  it('added, changed and cleared, in three visits', async () => {
    await saveNote(db, 'real', DAY, 'one', t(1), t(1))
    await saveNote(db, 'real', DAY, 'two', t(5), t(5))
    await saveNote(db, 'real', DAY, '', t(9), t(9))
    expect(await history()).toEqual([[false, true, at(1)], [true, true, at(5)], [true, false, at(9)]])
    expect(await getHistory(db, 'real', 'notes', DAY)).toEqual([
      { id: 1, dataset: 'real', store: 'notes', key: DAY, oldValue: null, newValue: { hasNote: true }, at: at(1) },
      { id: 2, dataset: 'real', store: 'notes', key: DAY, oldValue: { hasNote: true }, newValue: { hasNote: true }, at: at(5) },
      { id: 3, dataset: 'real', store: 'notes', key: DAY, oldValue: { hasNote: true }, newValue: null, at: at(9) },
    ])
  })

  it('one entry for one visit, however often it saves', async () => {
    const visit = t(1)
    for (let n = 1; n <= 8; n++) await saveNote(db, 'real', DAY, 'word '.repeat(n), visit, t(n))
    expect(await history()).toEqual([[false, true, at(8)]])
    // Cleared in the same visit: as if it was never written.
    await saveNote(db, 'real', DAY, '', visit, t(9))
    expect(await db.count('history')).toBe(0)
  })

  it('an older note cleared, then written again, in one visit: changed', async () => {
    await saveNote(db, 'real', DAY, 'one', t(1), t(1))
    await saveNote(db, 'real', DAY, '', t(5), t(5))
    await saveNote(db, 'real', DAY, 'two', t(5), t(6))
    expect(await history()).toEqual([[false, true, at(1)], [true, true, at(6)]])
  })

  it('saving the same words again adds nothing', async () => {
    await saveNote(db, 'real', DAY, 'one', t(1), t(1))
    const before = await everything()
    await saveNote(db, 'real', DAY, 'one', t(5), t(5))
    expect(await everything()).toBe(before)
  })

  it('only a note\'s own entry is ever changed: the answers\' history stays as it was', async () => {
    await saveRating(db, REAL, DAY, 'item01', 3, t(20))
    await answerAnyBleeding(db, 'real', DAY, true, t(21))
    const before = await db.getAll('history')
    for (let n = 1; n <= 3; n++) await saveNote(db, 'real', DAY, `${n}`, t(1), t(n))
    await saveNote(db, 'real', DAY, '', t(1), t(9))
    expect(await db.getAll('history')).toEqual(before)
  })
})

describe('the answers can\'t be touched', () => {
  it('saving a note can only reach notes and history', async () => {
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction')
    await saveNote(db, 'real', DAY, 'one', t(1), t(1))
    expect(transaction.mock.calls.map(([stores, mode]) => [stores, mode])).toEqual([[['notes', 'history'], 'readwrite']])
  })

  it.each(['put', 'add'] as const)('if writing fails halfway (%s), nothing at all is saved', async (name) => {
    await saveNote(db, 'real', DAY, 'one', t(1), t(1))
    const before = await everything()
    const real = IDBObjectStore.prototype[name]
    vi.spyOn(IDBObjectStore.prototype, name).mockImplementation(function (this: IDBObjectStore, ...given) {
      if (this.name === 'history') throw new Error('made-up error')
      return real.apply(this, given as [unknown])
    })
    const visit = name === 'put' ? t(1) : t(5) // the same visit changes its entry, a new one adds one
    await expect(saveNote(db, 'real', DAY, 'two', visit, t(5))).rejects.toThrow('made-up error')
    vi.restoreAllMocks()
    expect(await everything()).toBe(before)
  })
})
