// The backup file: building it and checking it. Pure functions: they only
// look at what they are given and never touch the database or the screen.
//
// A backup is the REAL record only (D6): real ratings, bleeding answers,
// period starts, notes and their history, with every save time. Test answers and
// test notes, and their history, are never in it. A note's history never holds its
// text, and a file where it does is refused (D256).
//
// Format version 2 (D255) added the notes and the two Customise choices. A version 1 file
// still restores: it has none of these, so the phone keeps its own choices.
//
// It never holds the question file's wording or scale labels (D4, D36): only
// the loaded file's instrumentId and when it was loaded. After a restore,
// the question file is loaded again on "Question file".
//
// Settings are copied from an allowlist, so a setting added later is left
// out until someone decides it belongs in a backup.
//
// Messages about a bad file never quote the file: they name records by
// position only.

import {
  DB_VERSION,
  PLACEHOLDER_INSTRUMENT_ID,
  type BleedingAnswers,
  type BleedingRecord,
  type CycleStartRecord,
  type HistoryRecord,
  type HistoryStoreName,
  type HistoryValue,
  type NoteRecord,
  type RatingRecord,
  type SettingRecord,
} from '../storage/db.ts'
import { checkInDate } from '../checkin/day.ts'
import { daysBetween } from '../cycle/cycleDay.ts'
import { wholeLayout, type HomeLayout } from '../home/homeBlocks.ts'
import { knownTheme, type Theme } from '../look/themes.ts'
import { isBlank, NOTE_LIMIT } from '../storage/notes.ts'
import { COLOUR_KEY, HOME_BLOCKS_KEY, type LastBackup, type PersistenceRecord, type PersistenceResult } from '../storage/settings.ts'
import { isBleedingValue, isRatingValue, isValidDate, isValidItemId } from '../storage/validate.ts'

export const BACKUP_FORMAT = 'daily-record-backup'
export const BACKUP_FORMAT_VERSION = 2

// A year of answers with full history is well under 5 MB. Anything far
// bigger is not a backup from this app.
export const MAX_BACKUP_BYTES = 50_000_000

// The reminder to back up comes back this many days after the last backup: on
// Home, and on "Done" for today (D106).
export const BACKUP_REMINDER_DAYS = 7
export const DONE_REMINDER_DAYS = 3

// Everything in the database, as read in one step (see readSnapshot).
export interface Snapshot {
  ratings: RatingRecord[]
  bleeding: BleedingRecord[]
  cycleStarts: CycleStartRecord[]
  history: HistoryRecord[]
  notes: NoteRecord[]
  settings: SettingRecord[]
}

// The settings a backup keeps. Never the question wording or labels.
// homeBlocks and colour: null = never chosen, damaged, or a version 1 file.
export interface BackupSettings {
  questionnaire: { instrumentId: string; loadedAt: string } | null
  lastRealInstrumentId: string | null
  persistentStorage: PersistenceRecord | null
  homeBlocks: HomeLayout | null
  colour: Theme | null
}

export interface Backup {
  format: typeof BACKUP_FORMAT
  formatVersion: number
  databaseVersion: number
  exportedAt: string
  counts: { ratings: number; bleeding: number; cycleStarts: number; history: number; notes: number }
  stores: {
    ratings: RatingRecord[]
    bleeding: BleedingRecord[]
    cycleStarts: CycleStartRecord[]
    history: HistoryRecord[] // oldest first
    notes: NoteRecord[]
    settings: BackupSettings
  }
}

// ---------- Building a backup ----------

const isRealRating = (r: RatingRecord) => r.instrumentId !== PLACEHOLDER_INSTRUMENT_ID

// Builds the backup from a snapshot: real records only, each copied field by
// field so nothing unexpected is carried along.
export function buildBackup(snapshot: Snapshot, now: Date = new Date()): Backup {
  const ratings = snapshot.ratings.filter(isRealRating).map((r) => ({
    instrumentId: r.instrumentId,
    date: r.date,
    itemId: r.itemId,
    value: r.value,
    firstSavedAt: r.firstSavedAt,
    lastEditedAt: r.lastEditedAt,
  }))
  const bleeding = snapshot.bleeding.filter((b) => b.dataset === 'real').map((b) => ({
    dataset: b.dataset,
    date: b.date,
    anyBleeding: b.anyBleeding,
    value: b.value,
    periodStart: b.periodStart,
    firstSavedAt: b.firstSavedAt,
    lastEditedAt: b.lastEditedAt,
  }))
  const cycleStarts = snapshot.cycleStarts.filter((c) => c.dataset === 'real').map((c) => ({
    dataset: c.dataset,
    date: c.date,
    confirmedAt: c.confirmedAt,
    estimated: c.estimated,
  }))
  const history = snapshot.history
    .filter((h) => h.dataset === 'real')
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    .map((h) => ({
      ...(h.id !== undefined && { id: h.id }),
      dataset: h.dataset,
      ...(h.instrumentId !== undefined && { instrumentId: h.instrumentId }),
      store: h.store,
      key: h.key,
      // Of a note only whether there was one, whatever the entry holds.
      oldValue: h.store === 'notes' ? hasNote(h.oldValue) : h.oldValue,
      newValue: h.store === 'notes' ? hasNote(h.newValue) : h.newValue,
      at: h.at,
    }))
  const notes = snapshot.notes.filter((n) => n.dataset === 'real').map((n) => ({
    dataset: n.dataset,
    date: n.date,
    text: n.text,
    firstSavedAt: n.firstSavedAt,
    lastEditedAt: n.lastEditedAt,
  }))

  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    databaseVersion: DB_VERSION,
    exportedAt: now.toISOString(),
    counts: {
      ratings: ratings.length,
      bleeding: bleeding.length,
      cycleStarts: cycleStarts.length,
      history: history.length,
      notes: notes.length,
    },
    stores: { ratings, bleeding, cycleStarts, history, notes, settings: backupSettings(snapshot.settings) },
  }
}

const hasNote = (value: HistoryValue): HistoryValue => (value === null ? null : { hasNote: true })

function settingValue(settings: SettingRecord[], key: string): unknown {
  return settings.find((s) => s.key === key)?.value
}

function backupSettings(settings: SettingRecord[]): BackupSettings {
  // Only the instrumentId and load time of the loaded question file.
  const stored = settingValue(settings, 'questionnaire')
  let questionnaire: BackupSettings['questionnaire'] = null
  if (isObject(stored) && isIsoTime(stored.loadedAt) && isObject(stored.questionnaire)) {
    const id = stored.questionnaire.instrumentId
    if (isNonEmptyString(id)) questionnaire = { instrumentId: id, loadedAt: stored.loadedAt }
  }

  const lastId = settingValue(settings, 'lastRealInstrumentId')
  const persist = settingValue(settings, 'persistentStorage')

  return {
    questionnaire,
    lastRealInstrumentId: isNonEmptyString(lastId) ? lastId : null,
    persistentStorage: isPersistenceRecord(persist) ? { result: persist.result, askedAt: persist.askedAt } : null,
    homeBlocks: wholeLayout(settingValue(settings, HOME_BLOCKS_KEY)),
    colour: knownTheme(settingValue(settings, COLOUR_KEY)),
  }
}

// The file's contents. Indented a little so it stays readable if opened.
export function backupText(backup: Backup): string {
  return JSON.stringify(backup, null, 1)
}

// e.g. "daily-record-backup-2026-12-20.json", using the phone's own date.
// The safety backup made before "Replace everything" gets its own name, so
// it can't be mistaken for the backup being restored.
export function backupFileName(now: Date, kind: 'backup' | 'safety' = 'backup'): string {
  return `daily-record-backup-${localDateText(now)}${kind === 'safety' ? '-before-restore' : ''}.json`
}

// The phone's own calendar date as "YYYY-MM-DD", for file names.
export function localDateText(now: Date): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// ---------- What a backup holds ----------

export interface BackupSummary {
  exportedAt: string
  dayCount: number // days with any saved rating or bleeding answer
  firstDate: string | null
  lastDate: string | null
  noteCount: number // a note is not an answer, so it never makes a day count
  instrumentIds: string[] // the question files the ratings were answered under
}

export function summarizeBackup(backup: Backup): BackupSummary {
  const dates = new Set<string>()
  for (const r of backup.stores.ratings) dates.add(r.date)
  for (const b of backup.stores.bleeding) dates.add(b.date)
  const sorted = [...dates].sort()
  return {
    exportedAt: backup.exportedAt,
    dayCount: sorted.length,
    firstDate: sorted[0] ?? null,
    lastDate: sorted[sorted.length - 1] ?? null,
    noteCount: backup.stores.notes.length,
    instrumentIds: [...new Set(backup.stores.ratings.map((r) => r.instrumentId))].sort(),
  }
}

// What the rule below needs to know. Never what the answers or notes are, only
// whether there are any and when one last changed (D106, D255).
export interface ReminderFacts {
  hasSomething: boolean // a real answer or note
  lastBackup: LastBackup | null
  lastChangeAt: string | null // when one was last added, changed or cleared
}

// D69, D190: the reminder shows in two places only, each with its own rule: on Home, and
// on "Done" for today. Never on a question, and never on a past day (D96).
export type ReminderPlace = 'home' | 'done'

// True if the reminder to back up should show on this screen:
// - never without a real answer or note; always if there has never been a backup;
// - Home: 7 or more days after the last backup;
// - "Done for today" (D106): from the third check-in day after it, and only if
//   a real answer or note has changed since the backup FILE WAS MADE.
// A backup dated in the future, or a time that can't be read, counts as due:
// the phone's clock was wrong, so nobody knows how old the backup is.
export function shouldPromptBackup(
  place: ReminderPlace,
  { hasSomething, lastBackup, lastChangeAt }: ReminderFacts,
  now: Date = new Date(),
): boolean {
  if (!hasSomething) return false
  if (lastBackup === null) return true
  const saved = Date.parse(lastBackup.savedAt)
  const made = Date.parse(lastBackup.fileMadeAt)
  if (Number.isNaN(saved) || Number.isNaN(made)) return true
  const daysSince = (time: number) => daysBetween(checkInDate(new Date(time)), checkInDate(now))
  if (daysSince(saved) < 0 || daysSince(made) < 0) return true

  if (place === 'home') return now.getTime() - saved >= BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000
  return daysSince(saved) >= DONE_REMINDER_DAYS && lastChangeAt !== null && Date.parse(lastChangeAt) >= made
}

// ---------- Checking a backup file ----------

export type ParseResult = { ok: true; backup: Backup } | { ok: false; errors: string[] }

const MAX_ERRORS = 10

// Checks a backup file's text completely before anything is restored.
// Returns a clean copy, or every problem found (up to MAX_ERRORS).
export function parseBackup(text: string, sizeInBytes: number = text.length): ParseResult {
  if (sizeInBytes > MAX_BACKUP_BYTES) return fail('This file is too big to be a backup from this app.')
  if (text.trim() === '') return fail('This file is empty.')

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail('This file could not be read as a backup. It may be damaged, or not a backup from this app.')
  }

  if (!isObject(raw) || raw.format !== BACKUP_FORMAT) {
    return fail("This file isn't a backup from this app.")
  }
  if (typeof raw.formatVersion !== 'number' || !Number.isInteger(raw.formatVersion) || raw.formatVersion < 1) {
    return fail("This backup isn't in a format this app can read.")
  }
  if (raw.formatVersion > BACKUP_FORMAT_VERSION) {
    return fail(
      'This backup was made by a newer version of this app. Close the app, open it again to get the newest version, then try again.',
    )
  }

  const errors: string[] = []
  const add = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push(message)
  }

  if (typeof raw.databaseVersion !== 'number' || !Number.isInteger(raw.databaseVersion) || raw.databaseVersion < 1) {
    add('The backup is missing its database version.')
  }
  if (!isIsoTime(raw.exportedAt)) add('The backup is missing the time it was made.')

  const stores = isObject(raw.stores) ? raw.stores : null
  if (!stores) return fail('The backup is missing its answers.')

  const ratings = checkList(stores.ratings, 'Rating', checkRating, ratingId, add)
  const bleeding = checkList(stores.bleeding, 'Bleeding answer', checkBleeding, (b) => b.date, add)
  const cycleStarts = checkList(stores.cycleStarts, 'Period start', checkCycleStart, (c) => c.date, add)
  const mayHaveNotes = raw.formatVersion >= 2
  const history = checkList(stores.history, 'History entry', (h) => checkHistory(h, mayHaveNotes), null, add)
  const notes = checkList(stores.notes, 'Note', (n) => (mayHaveNotes ? checkNote(n) : null), (n) => n.date, add)

  const settings = checkSettings(stores.settings, raw.formatVersion)
  if (!settings) add("The backup's settings are not in the expected format.")

  const counts = isObject(raw.counts) ? raw.counts : null
  const expectCount = (name: string, list: unknown[] | null) => {
    if (list && (!counts || counts[name] !== list.length)) add(`The number of ${name} in the backup doesn't match its count, so it may be incomplete.`)
  }
  expectCount('ratings', ratings)
  expectCount('bleeding', bleeding)
  expectCount('cycleStarts', cycleStarts)
  expectCount('history', history)
  expectCount('notes', notes)

  if (errors.length > 0 || !ratings || !bleeding || !cycleStarts || !history || !notes || !settings) {
    return { ok: false, errors: errors.length > 0 ? errors : ['The backup is not in the expected format.'] }
  }

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      formatVersion: raw.formatVersion,
      databaseVersion: raw.databaseVersion as number,
      exportedAt: raw.exportedAt as string,
      counts: {
        ratings: ratings.length, bleeding: bleeding.length, cycleStarts: cycleStarts.length, history: history.length, notes: notes.length,
      },
      stores: { ratings, bleeding, cycleStarts, history, notes, settings },
    },
  }
}

function fail(message: string): ParseResult {
  return { ok: false, errors: [message] }
}

// Checks every record in one list. Returns the clean records, or null if the
// list itself is missing or any record is wrong. uniqueKey (if given) refuses
// two records for the same thing, which a restore would otherwise merge.
function checkList<T>(
  list: unknown,
  name: string,
  check: (record: unknown) => T | null,
  uniqueKey: ((record: T) => string) | null,
  add: (message: string) => void,
): T[] | null {
  if (!Array.isArray(list)) {
    add(`The backup is missing its list of ${name.toLowerCase()}s.`)
    return null
  }
  const clean: T[] = []
  const seen = new Set<string>()
  let ok = true
  list.forEach((record, index) => {
    const checked = check(record)
    if (!checked) {
      add(`${name} ${index + 1} is not valid.`)
      ok = false
      return
    }
    if (uniqueKey) {
      const key = uniqueKey(checked)
      if (seen.has(key)) {
        add(`${name} ${index + 1} is a second copy of an earlier one.`)
        ok = false
        return
      }
      seen.add(key)
    }
    clean.push(checked)
  })
  return ok ? clean : null
}

const ratingId = (r: RatingRecord) => `${r.instrumentId}|${r.date}|${r.itemId}`

function isRealInstrumentId(value: unknown): value is string {
  return isNonEmptyString(value) && value.trim().toLowerCase() !== PLACEHOLDER_INSTRUMENT_ID
}

function checkRating(r: unknown): RatingRecord | null {
  if (!isObject(r)) return null
  const { instrumentId, date, itemId, value, firstSavedAt, lastEditedAt } = r
  if (!isRealInstrumentId(instrumentId) || !isValidDate(date) || !isValidItemId(itemId)) return null
  if (value !== null && !isRatingValue(value)) return null // never 0
  if (!isIsoTime(firstSavedAt) || !isIsoTime(lastEditedAt)) return null
  return { instrumentId, date, itemId, value, firstSavedAt, lastEditedAt }
}

function isBleedingAnswers(b: unknown): b is BleedingAnswers {
  return (
    isObject(b) &&
    (b.anyBleeding === null || typeof b.anyBleeding === 'boolean') &&
    (b.value === null || isBleedingValue(b.value)) &&
    (b.periodStart === null || typeof b.periodStart === 'boolean')
  )
}

function checkBleeding(b: unknown): BleedingRecord | null {
  if (!isObject(b) || b.dataset !== 'real' || !isValidDate(b.date) || !isBleedingAnswers(b)) return null
  if (!isIsoTime(b.firstSavedAt) || !isIsoTime(b.lastEditedAt)) return null
  return {
    dataset: 'real',
    date: b.date,
    anyBleeding: b.anyBleeding,
    value: b.value,
    periodStart: b.periodStart,
    firstSavedAt: b.firstSavedAt,
    lastEditedAt: b.lastEditedAt,
  }
}

function checkCycleStart(c: unknown): CycleStartRecord | null {
  if (!isObject(c) || c.dataset !== 'real' || !isValidDate(c.date)) return null
  if (!isIsoTime(c.confirmedAt) || typeof c.estimated !== 'boolean') return null
  return { dataset: 'real', date: c.date, confirmedAt: c.confirmedAt, estimated: c.estimated }
}

function checkNote(n: unknown): NoteRecord | null {
  if (!isObject(n) || n.dataset !== 'real' || !isValidDate(n.date)) return null
  if (typeof n.text !== 'string' || isBlank(n.text) || n.text.length > NOTE_LIMIT) return null
  if (!isIsoTime(n.firstSavedAt) || !isIsoTime(n.lastEditedAt)) return null
  return { dataset: 'real', date: n.date, text: n.text, firstSavedAt: n.firstSavedAt, lastEditedAt: n.lastEditedAt }
}

function isHistoryValue(store: HistoryStoreName, v: unknown): v is HistoryValue {
  if (v === null) return true
  if (store === 'ratings') return isRatingValue(v)
  if (store === 'bleeding') return isBleedingAnswers(v)
  if (store === 'notes') return isObject(v) && v.hasNote === true && Object.keys(v).length === 1 // never any text
  return isObject(v) && typeof v.estimated === 'boolean' && Object.keys(v).length === 1
}

// The parts of a note's history entry. One with anything else could hold note text.
const NOTE_HISTORY_PARTS = ['id', 'dataset', 'store', 'key', 'oldValue', 'newValue', 'at']

function checkHistory(h: unknown, mayHaveNotes: boolean): HistoryRecord | null {
  if (!isObject(h) || h.dataset !== 'real' || !isIsoTime(h.at)) return null
  const store = h.store
  if (store !== 'ratings' && store !== 'bleeding' && store !== 'cycleStarts' && store !== 'notes') return null
  if (store === 'notes' && !(mayHaveNotes && Object.keys(h).every((part) => NOTE_HISTORY_PARTS.includes(part)))) return null
  if (h.id !== undefined && !(typeof h.id === 'number' && Number.isInteger(h.id) && h.id > 0)) return null
  if (!isNonEmptyString(h.key)) return null
  if (!isHistoryValue(store, h.oldValue) || !isHistoryValue(store, h.newValue)) return null

  if (store === 'ratings') {
    // key is "instrumentId|date|itemId", and instrumentId must match it.
    if (!isRealInstrumentId(h.instrumentId)) return null
    const prefix = `${h.instrumentId}|`
    if (!h.key.startsWith(prefix)) return null
    const [date, itemId, extra] = h.key.slice(prefix.length).split('|')
    if (!isValidDate(date) || !isValidItemId(itemId) || extra !== undefined) return null
  } else {
    if (h.instrumentId !== undefined || !isValidDate(h.key)) return null
  }

  return {
    ...(h.id !== undefined && { id: h.id as number }),
    dataset: 'real',
    ...(store === 'ratings' && { instrumentId: h.instrumentId as string }),
    store,
    key: h.key,
    oldValue: h.oldValue as HistoryValue,
    newValue: h.newValue as HistoryValue,
    at: h.at,
  }
}

// A damaged or unknown Customise choice is left out. It must never be the reason that
// answers can't be restored (D255).
function checkSettings(s: unknown, formatVersion: number): BackupSettings | null {
  if (!isObject(s)) return null
  const q = s.questionnaire
  let questionnaire: BackupSettings['questionnaire'] = null
  if (q !== null) {
    if (!isObject(q) || !isNonEmptyString(q.instrumentId) || !isIsoTime(q.loadedAt)) return null
    questionnaire = { instrumentId: q.instrumentId, loadedAt: q.loadedAt } // nothing else is taken
  }
  const lastId = s.lastRealInstrumentId
  if (lastId !== null && !isNonEmptyString(lastId)) return null
  const persist = s.persistentStorage
  if (persist !== null && !isPersistenceRecord(persist)) return null
  return {
    questionnaire,
    lastRealInstrumentId: lastId,
    persistentStorage: persist === null ? null : { result: persist.result, askedAt: persist.askedAt },
    homeBlocks: formatVersion >= 2 ? wholeLayout(s.homeBlocks) : null,
    colour: formatVersion >= 2 ? knownTheme(s.colour) : null,
  }
}

// ---------- Small checks ----------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

// A time exactly as the app saves it: "2026-12-18T21:30:00.000Z".
export function isIsoTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false
  const time = new Date(value)
  return !Number.isNaN(time.getTime()) && time.toISOString() === value
}

const PERSISTENCE_RESULTS: PersistenceResult[] = ['granted', 'not granted', 'unavailable']

function isPersistenceRecord(value: unknown): value is PersistenceRecord {
  return isObject(value) && PERSISTENCE_RESULTS.includes(value.result as PersistenceResult) && isIsoTime(value.askedAt)
}
