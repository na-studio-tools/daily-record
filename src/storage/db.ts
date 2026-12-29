// Opens the app's database on the device (the browser's IndexedDB) and
// describes what each store holds. Nothing here leaves the device.
//
// Stores (CLAUDE.md, Data model):
// - ratings:     one record per instrumentId + date + item. value is 1–6, or
//                null if a rating was cleared. No record = never answered.
// - bleeding:    one record per dataset + date, holding the day's three
//                bleeding answers as given. No record = not recorded.
// - cycleStarts: one record per dataset + period start date.
// - notes:       one optional note per dataset + date (D161, D255). No record = no note.
// - history:     one entry for every change to the stores above, with the old
//                and new value, written in the same step. For a note it only says
//                whether there was one, never its text (see notes.ts).
// - settings:    app settings, e.g. the loaded question file (Stage 4).
//
// Test answers are kept apart (D6): ratings carry the instrumentId they were
// answered under ('placeholder' for the TEST items), and everything else
// carries a dataset: 'test' or 'real'.
//
// Times are saved as ISO text in UTC, e.g. "2026-12-18T21:30:00.000Z".
// Dates are "YYYY-MM-DD" text. Derived values (cycle days, late flags)
// are never stored; they are worked out when needed.

import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb'

export const DB_NAME = 'pmdd-tracker'
export const DB_VERSION = 3

// The instrumentId used by the placeholder TEST items. A real question file
// may not use it (the loader refuses it).
export const PLACEHOLDER_INSTRUMENT_ID = 'placeholder'

export type Dataset = 'test' | 'real'

// Which set of answers is being read or written.
// 'test' always goes with instrumentId 'placeholder'; 'real' never does.
export interface Scope {
  dataset: Dataset
  instrumentId: string
}

export const TEST_SCOPE: Scope = { dataset: 'test', instrumentId: PLACEHOLDER_INSTRUMENT_ID }

export type RatingValue = 1 | 2 | 3 | 4 | 5 | 6

export interface RatingRecord {
  instrumentId: string // the questionnaire this was answered under (D6)
  date: string
  itemId: string
  value: RatingValue | null // null = cleared (empty). Never 0.
  firstSavedAt: string // set once, never changed (D10)
  lastEditedAt: string
}

export type BleedingValue = 'none' | 'spotting' | 'bleeding'

// The day's bleeding answers, exactly as given (D14 order):
// 1. anyBleeding: "Did you have any bleeding or spotting today?"
// 2. value: "Spotting or bleeding?" ('none' when question 1 was No)
// 3. periodStart: "Is this the start of your monthly period?"
// null = not answered (empty). Questions 2 and 3 are only asked after a Yes,
// so after a No they are 'none' and null.
export interface BleedingAnswers {
  anyBleeding: boolean | null
  value: BleedingValue | null
  periodStart: boolean | null
}

export interface BleedingRecord extends BleedingAnswers {
  dataset: Dataset
  date: string
  firstSavedAt: string
  lastEditedAt: string
}

export interface CycleStartRecord {
  dataset: Dataset
  date: string
  confirmedAt: string
  estimated: boolean // true = not confirmed (no cycle day is shown, D23)
}

// A note is not an answer: it never changes how much of a day is answered.
export interface NoteRecord {
  dataset: Dataset
  date: string
  text: string // exactly as typed. Never empty: clearing a note removes its record.
  firstSavedAt: string
  lastEditedAt: string
}

export type HistoryStoreName = 'ratings' | 'bleeding' | 'cycleStarts' | 'notes'

// What a history entry holds as its old and new value:
// - ratings:     a number 1–6, or null (empty or not yet saved)
// - bleeding:    all three answers { anyBleeding, value, periodStart }, or null
// - cycleStarts: { estimated: true/false }, or null (no period start that day)
// - notes:       { hasNote: true }, or null (no note that day). Never the text.
export type HistoryValue = RatingValue | BleedingAnswers | { estimated: boolean } | { hasNote: true } | null

export interface HistoryRecord {
  id?: number // given by the database
  dataset: Dataset
  instrumentId?: string // ratings only
  store: HistoryStoreName
  key: string // ratings: "instrumentId|date|itemId"; the others: the date
  oldValue: HistoryValue
  newValue: HistoryValue
  at: string // when the change was saved
}

export interface SettingRecord {
  key: string
  value: unknown
}

export interface TrackerDB extends DBSchema {
  ratings: {
    key: [string, string, string] // [instrumentId, date, itemId]
    value: RatingRecord
    indexes: { 'by-instrument-date': [string, string] }
  }
  bleeding: {
    key: [string, string] // [dataset, date]
    value: BleedingRecord
  }
  cycleStarts: {
    key: [string, string] // [dataset, date]
    value: CycleStartRecord
    indexes: { 'by-dataset': string }
  }
  history: {
    key: number
    value: HistoryRecord
    indexes: { 'by-dataset-store-key': [string, string, string] }
  }
  settings: {
    key: string
    value: SettingRecord
  }
  notes: {
    key: [string, string] // [dataset, date]
    value: NoteRecord
  }
}

export type TrackerDatabase = IDBPDatabase<TrackerDB>

type UpgradeTx = IDBPTransaction<TrackerDB, StoreNames<TrackerDB>[], 'versionchange'>

// The stores as they were in version 2. Notes came with version 3: see openTrackerDB.
function createStores(db: IDBPDatabase<TrackerDB>) {
  const ratings = db.createObjectStore('ratings', { keyPath: ['instrumentId', 'date', 'itemId'] })
  ratings.createIndex('by-instrument-date', ['instrumentId', 'date'])
  db.createObjectStore('bleeding', { keyPath: ['dataset', 'date'] })
  const starts = db.createObjectStore('cycleStarts', { keyPath: ['dataset', 'date'] })
  starts.createIndex('by-dataset', 'dataset')
  const history = db.createObjectStore('history', { keyPath: 'id', autoIncrement: true })
  history.createIndex('by-dataset-store-key', ['dataset', 'store', 'key'])
  db.createObjectStore('settings', { keyPath: 'key' })
}

// Version 1 (Stage 2–3) had no instrumentId or dataset. Only the placeholder
// TEST items existed then, so every version 1 answer is a test answer.
// Nothing is deleted: every record is copied across and marked as test.
async function upgradeFromVersion1(db: IDBPDatabase<TrackerDB>, tx: UpgradeTx) {
  // The old stores have the old shape, so they are read without types here.
  const read = (name: string) =>
    (tx.objectStore(name as 'ratings') as unknown as { getAll(): Promise<Record<string, unknown>[]> }).getAll()
  const ratings = await read('ratings')
  const bleeding = await read('bleeding')
  const starts = await read('cycleStarts')
  const history = await read('history')
  for (const name of ['ratings', 'bleeding', 'cycleStarts', 'history'] as const) db.deleteObjectStore(name)
  createStores(db)

  for (const r of ratings) {
    await tx.objectStore('ratings').put({ ...(r as unknown as RatingRecord), instrumentId: PLACEHOLDER_INSTRUMENT_ID })
  }
  for (const b of bleeding) {
    const value = (b.value ?? null) as BleedingValue | null
    await tx.objectStore('bleeding').put({
      date: b.date as string,
      anyBleeding: (b.anyBleeding as boolean | null | undefined) ?? (value === null ? null : value !== 'none'),
      value,
      periodStart: (b.periodStart as boolean | null | undefined) ?? null,
      firstSavedAt: b.firstSavedAt as string,
      lastEditedAt: b.lastEditedAt as string,
      dataset: 'test',
    })
  }
  for (const c of starts) {
    await tx.objectStore('cycleStarts').put({ ...(c as unknown as CycleStartRecord), dataset: 'test' })
  }
  for (const h of history) {
    const entry = { ...(h as unknown as HistoryRecord), dataset: 'test' as const }
    if (entry.store === 'ratings') {
      entry.instrumentId = PLACEHOLDER_INSTRUMENT_ID
      entry.key = `${PLACEHOLDER_INSTRUMENT_ID}|${entry.key}`
    }
    await tx.objectStore('history').put(entry) // keeps its original id and time
  }
}

// What the app wants to hear about while its database is open (D42).
export interface OpenOptions {
  // Which version to open. Normally DB_VERSION. Tests and the dev-only hand
  // test use DB_VERSION + 1 to act as a newer version of the app.
  version?: number
  // This copy wants to upgrade the database, but an older copy (another tab,
  // or the app in the background) still has it open.
  blocked?: () => void
  // A newer version of the app wants to upgrade the database, and this copy
  // is in the way. It should give way (see giveWay in connection.ts).
  blocking?: () => void
  // The browser closed the database unexpectedly.
  terminated?: () => void
}

// Opens (and on first use, creates or upgrades) the database.
export function openTrackerDB(name: string = DB_NAME, options: OpenOptions = {}): Promise<TrackerDatabase> {
  return openDB<TrackerDB>(name, options.version ?? DB_VERSION, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      // THE SAFETY CATCH (D256). An upgrade is all or nothing, but only if the browser is
      // told that it went wrong. An error here would otherwise go unnoticed, and a
      // half-finished upgrade, with answers missing, would be kept. So any error undoes
      // the whole upgrade: the database stays as it was, the app says it can't open, and
      // the next opening tries again.
      tx.done.catch(() => {}) // opening the database reports a failure itself
      try {
        if (oldVersion === 0) createStores(db)
        else if (oldVersion === 1) await upgradeFromVersion1(db, tx)
        // Version 3 (D255): one new, empty store. Nothing else is touched.
        if (oldVersion < 3) db.createObjectStore('notes', { keyPath: ['dataset', 'date'] })
        // (Versions above 3 are only used by tests and the hand test, to act as a newer version.)
      } catch {
        try {
          tx.abort()
        } catch {
          // The browser had already undone it.
        }
      }
    },
    blocked() {
      options.blocked?.()
    },
    blocking() {
      options.blocking?.()
    },
    terminated() {
      options.terminated?.()
    },
  })
}

// True if this scope is consistent: test answers always use the placeholder
// instrumentId, and real answers never do.
export function isValidScope(scope: Scope): boolean {
  if (scope.dataset === 'test') return scope.instrumentId === PLACEHOLDER_INSTRUMENT_ID
  if (scope.dataset === 'real') {
    return typeof scope.instrumentId === 'string' && scope.instrumentId.trim() !== '' &&
      scope.instrumentId !== PLACEHOLDER_INSTRUMENT_ID
  }
  return false
}
