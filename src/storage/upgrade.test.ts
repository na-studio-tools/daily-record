// The upgrade to version 3 (notes, D255, D256): every record that was there before is still
// there, exactly as it was, whatever goes wrong halfway.
// Uses the in-memory stand-in database (test only). All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB, type IDBPDatabase } from 'idb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDayAnswers } from '../checkin/loadDay.ts'
import { createWriteGate, giveWay, openProblem } from './connection.ts'
import { DB_NAME, openTrackerDB, TEST_SCOPE, type Scope, type TrackerDatabase } from './db.ts'
import { getNote, saveNote } from './notes.ts'
import { saveRating } from './records.ts'

const DAY = '2026-12-18'
const REAL: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const t = (n: number) => `2026-12-18T20:0${n}:00.000Z`

beforeEach(() => { globalThis.indexedDB = new IDBFactory() })
afterEach(() => { vi.restoreAllMocks() })

// Version 1, exactly as Stage 3 made it.
async function makeVersion1() {
  const db = await openDB(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('ratings', { keyPath: ['date', 'itemId'] }).createIndex('by-date', 'date')
      d.createObjectStore('bleeding', { keyPath: 'date' })
      d.createObjectStore('cycleStarts', { keyPath: 'date' })
      d.createObjectStore('history', { keyPath: 'id', autoIncrement: true }).createIndex('by-store-key', ['store', 'key'])
    },
  })
  await db.put('ratings', { date: DAY, itemId: 'item03', value: 4, firstSavedAt: t(1), lastEditedAt: t(2) })
  await db.put('ratings', { date: DAY, itemId: 'item04', value: null, firstSavedAt: t(1), lastEditedAt: t(3) })
  await db.put('bleeding', { date: DAY, anyBleeding: true, value: 'spotting', periodStart: true, firstSavedAt: t(1), lastEditedAt: t(1) })
  await db.put('cycleStarts', { date: DAY, confirmedAt: t(1), estimated: false })
  await db.add('history', { store: 'ratings', key: `${DAY}|item03`, oldValue: null, newValue: 4, at: t(1) })
  await db.add('history', { store: 'cycleStarts', key: DAY, oldValue: null, newValue: { estimated: false }, at: t(1) })
  db.close()
}

// Version 2, exactly as it was published before notes. Test and real answers, and settings.
async function makeVersion2() {
  const db = await openDB(DB_NAME, 2, {
    upgrade(d) {
      d.createObjectStore('ratings', { keyPath: ['instrumentId', 'date', 'itemId'] }).createIndex('by-instrument-date', ['instrumentId', 'date'])
      d.createObjectStore('bleeding', { keyPath: ['dataset', 'date'] })
      d.createObjectStore('cycleStarts', { keyPath: ['dataset', 'date'] }).createIndex('by-dataset', 'dataset')
      d.createObjectStore('history', { keyPath: 'id', autoIncrement: true }).createIndex('by-dataset-store-key', ['dataset', 'store', 'key'])
      d.createObjectStore('settings', { keyPath: 'key' })
    },
  })
  for (const [dataset, instrumentId] of [['test', 'placeholder'], ['real', 'instrument-a']]) {
    await db.put('ratings', { instrumentId, date: DAY, itemId: 'item01', value: 5, firstSavedAt: t(1), lastEditedAt: t(2) })
    await db.put('ratings', { instrumentId, date: DAY, itemId: 'item02', value: null, firstSavedAt: t(1), lastEditedAt: t(3) })
    await db.put('bleeding', { dataset, date: DAY, anyBleeding: true, value: 'bleeding', periodStart: true, firstSavedAt: t(4), lastEditedAt: t(5) })
    await db.put('cycleStarts', { dataset, date: DAY, confirmedAt: t(5), estimated: false })
    await db.add('history', { dataset, instrumentId, store: 'ratings', key: `${instrumentId}|${DAY}|item01`, oldValue: null, newValue: 5, at: t(1) })
    await db.add('history', { dataset, store: 'cycleStarts', key: DAY, oldValue: null, newValue: { estimated: false }, at: t(5) })
  }
  await db.put('settings', { key: 'colour', value: 'cocoa' })
  await db.put('settings', { key: 'lastBackup', value: { at: t(6), fileMadeAt: t(5) } })
  db.close()
}

// Everything in the database: every store with its shape, every record with its key.
async function everything() {
  const db: IDBPDatabase = await openDB(DB_NAME)
  const stores: Record<string, unknown> = {}
  for (const name of db.objectStoreNames) {
    const store = db.transaction(name).store
    stores[name] = {
      keyPath: store.keyPath,
      autoIncrement: store.autoIncrement,
      indexes: [...store.indexNames].map((index) => [index, store.index(index).keyPath]),
      keys: await store.getAllKeys(),
      records: await store.getAll(),
    }
  }
  const { version } = db
  db.close()
  return { version, stores }
}

// Every kind of step an upgrade is made of. Something goes wrong at step number `at`:
// - 'before': an error instead of the step
// - 'after':  the step is done, then an error
// - 'undone': the step is done, then the browser undoes the whole upgrade, as when the app
//             is closed halfway
type Trouble = 'before' | 'after' | 'undone'
function goWrongAt(at: number, trouble: Trouble): () => boolean {
  let steps = 0
  const watchStep = (owner: object, name: string, transactionOf: (self: never) => IDBTransaction | undefined) => {
    const real = Reflect.get(owner, name) as (...given: unknown[]) => unknown
    vi.spyOn(owner as Record<string, () => unknown>, name).mockImplementation(function (this: never, ...given: unknown[]) {
      const mine = ++steps === at
      if (mine && trouble === 'before') throw new Error('made-up error')
      const result = real.apply(this, given)
      if (mine && trouble === 'after') throw new Error('made-up error')
      if (mine) (transactionOf(this) ?? (result as IDBObjectStore).transaction).abort()
      return result
    } as () => unknown)
  }
  let upgrading: IDBTransaction | undefined
  const storeOf = (self: IDBObjectStore) => (upgrading = self.transaction)
  for (const name of ['getAll', 'put', 'add', 'createIndex']) watchStep(IDBObjectStore.prototype, name, storeOf as never)
  for (const name of ['deleteObjectStore', 'createObjectStore']) watchStep(IDBDatabase.prototype, name, () => upgrading)
  return () => steps >= at
}

const openAndClose = async () => {
  const db = await openTrackerDB()
  db.close()
}

describe.each([['version 1', makeVersion1], ['version 2', makeVersion2]])('from %s', (from, make) => {
  it('keeps every record, and adds one empty store', async () => {
    await make()
    const before = await everything()
    await openAndClose()
    const after = await everything()

    expect(after.version).toBe(3)
    const { notes, ...others } = after.stores
    expect(notes).toEqual({ keyPath: ['dataset', 'date'], autoIncrement: false, indexes: [], keys: [], records: [] })
    if (from === 'version 2') expect(others).toEqual(before.stores)
    else {
      // Version 1 only ever held test answers. Each record is kept, and marked as test.
      const records = (all: typeof before, name: string) => (all.stores[name] as { records: Record<string, unknown>[] }).records
      for (const name of ['ratings', 'bleeding', 'cycleStarts', 'history']) {
        expect(records(after, name), name).toHaveLength(records(before, name).length)
        records(before, name).forEach((record, i) => {
          const { key, ...rest } = record
          expect(records(after, name)[i], name).toMatchObject(rest)
          if (name === 'history') expect(records(after, name)[i].key).toBe(record.store === 'ratings' ? `placeholder|${key}` : key)
        })
      }
    }
  })

  // The heart of the safety catch: an error at EVERY step, one at a time.
  it.each<Trouble>(['before', 'after', 'undone'])('something going wrong at any step (%s) leaves every record as it was, and the next opening works', async (trouble) => {
    let step = 1
    for (; ; step++) {
      globalThis.indexedDB = new IDBFactory()
      await make()
      const before = await everything()

      const wentWrong = goWrongAt(step, trouble)
      const problem = await openTrackerDB().then((db) => { db.close(); return null }, openProblem)
      const reached = wentWrong()
      vi.restoreAllMocks()
      if (!reached) {
        expect(problem).toBeNull() // past the last step: the upgrade worked
        break
      }
      expect(problem, `step ${step}`).toBe('cannot-open')
      expect(await everything(), `step ${step}`).toEqual(before)

      // Tried again: it opens, everything is there, and answers and notes can be saved.
      const db = await openTrackerDB()
      expect(db.version).toBe(3)
      const scope = from === 'version 2' ? REAL : TEST_SCOPE
      const answers = await loadDayAnswers(db, scope, DAY)
      expect(answers.ratings).toEqual(from === 'version 2' ? { item01: 5, item02: null } : { item03: 4, item04: null })
      expect(answers.bleeding.periodStart).toBe(true)
      await saveRating(db, scope, DAY, 'item05', 2)
      await saveNote(db, scope.dataset, DAY, 'Made-up note.', new Date())
      expect((await loadDayAnswers(db, scope, DAY)).ratings.item05).toBe(2)
      expect((await getNote(db, scope.dataset, DAY))?.text).toBe('Made-up note.')
      db.close()
    }
    // Really every step: the reads, the stores taken away and made again, every record.
    expect(step - 1).toBe(from === 'version 2' ? 1 : 4 + 4 + 5 + 3 + 6 + 1)
  })
})

it('a brand new database is all or nothing too', async () => {
  const wentWrong = goWrongAt(3, 'before')
  await expect(openTrackerDB()).rejects.toBeTruthy()
  expect(wentWrong()).toBe(true)
  vi.restoreAllMocks()
  await openAndClose()
  expect(Object.keys((await everything()).stores).sort()).toEqual(['bleeding', 'cycleStarts', 'history', 'notes', 'ratings', 'settings'])
})

describe('an older copy of the app is still open', () => {
  const openOld = (blocking?: () => void) => openDB(DB_NAME, 2, { blocking }) as unknown as Promise<TrackerDatabase>

  it('it gives way, a save in progress is kept, and nothing else changes', async () => {
    await makeVersion2()
    const before = await everything()
    const gate = createWriteGate()
    let gaveWay: Promise<string> | undefined
    const old = await openOld(() => { gaveWay = giveWay(old, gate) })
    const saving = gate.run(() => saveRating(old, REAL, '2026-12-19', 'item01', 3))

    const newer = await openTrackerDB()
    await saving
    expect(await gaveWay).toBe('saved')
    expect((await loadDayAnswers(newer, REAL, '2026-12-19')).ratings).toEqual({ item01: 3 })
    newer.close()
    const after = await everything()
    for (const name of ['bleeding', 'cycleStarts', 'settings']) expect(after.stores[name], name).toEqual(before.stores[name])
  })

  it('it doesn\'t give way: this copy says so and waits, and nothing changes meanwhile', async () => {
    await makeVersion2()
    const old = await openOld()
    let opened: TrackerDatabase | undefined
    await new Promise<void>((resolve) => {
      openTrackerDB(DB_NAME, { blocked: resolve }).then((db) => { opened = db })
    })
    expect(opened).toBeUndefined()
    expect(old.version).toBe(2)
    expect(await loadDayAnswers(old, REAL, DAY)).toMatchObject({ ratings: { item01: 5 } })
    old.close()
    await vi.waitFor(() => expect(opened?.version).toBe(3))
    opened!.close()
  })

  it('an older version opened later is refused, and nothing changes', async () => {
    await makeVersion2()
    await openAndClose()
    const before = await everything()
    expect(openProblem(await openOld().catch((error: unknown) => error))).toBe('newer-version')
    expect(await everything()).toEqual(before)
  })
})
