// Saving and reading notes: one optional note per day (D161, D255). A note is not an
// answer, and the app never searches, scores or looks at what is in it.
//
// Clearing a note removes its record, so it is the same as never having written one.
//
// History only says that a note was added, changed or cleared, and when: never a word of
// it, old or new. One visit to the note page makes one entry, however often it saves:
// the entry is brought up to date instead. (Only a note's own entry is ever changed. All
// other history is only ever added to.)
//
// The record and its history entry are written in one step: both, or neither. That step
// can only reach `notes` and `history`, never an answer.

import type { Dataset, HistoryRecord, HistoryValue, NoteRecord, TrackerDatabase } from './db.ts'
import { isValidDate } from './validate.ts'

// Counted as the browser counts them. A limit is needed because one huge paste could make
// a backup too big to restore (MAX_BACKUP_BYTES). Nothing is ever cut off to fit.
export const NOTE_LIMIT = 10_000

// Only spaces and empty lines are the same as no note.
export const isBlank = (text: string) => text.trim() === ''

function check(dataset: Dataset, date: string): void {
  if (dataset !== 'test' && dataset !== 'real') throw new Error('Not a valid set of answers (test or real).')
  if (!isValidDate(date)) throw new Error('Not a valid date (expected YYYY-MM-DD).')
}

export async function getNote(db: TrackerDatabase, dataset: Dataset, date: string): Promise<NoteRecord | undefined> {
  check(dataset, date)
  return db.get('notes', [dataset, date])
}

// Saves the day's note, or removes it if the text is blank. visitStartedAt: when this
// visit to the note page began. Returns the note as it is stored now.
export async function saveNote(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
  text: string,
  visitStartedAt: Date,
  now: Date = new Date(),
): Promise<NoteRecord | undefined> {
  check(dataset, date)
  if (typeof text !== 'string' || text.length > NOTE_LIMIT) throw new Error('This note is too long to save.')

  const at = now.toISOString()
  const tx = db.transaction(['notes', 'history'], 'readwrite')
  const write = async () => {
    const notes = tx.objectStore('notes')
    const old = await notes.get([dataset, date])
    if (isBlank(text) ? !old : old?.text === text) return old // unchanged

    let next: NoteRecord | undefined
    if (isBlank(text)) await notes.delete([dataset, date])
    else {
      next = { dataset, date, text, firstSavedAt: old?.firstSavedAt ?? at, lastEditedAt: at }
      await notes.put(next)
    }

    const history = tx.objectStore('history')
    const newValue = has(next)
    const last = (await history.index('by-dataset-store-key').getAll([dataset, 'notes', date])).at(-1)
    if (!last || last.at < visitStartedAt.toISOString()) {
      const entry: HistoryRecord = { dataset, store: 'notes', key: date, oldValue: has(old), newValue, at }
      await history.add(entry)
    } else if (last.oldValue === null && newValue === null) {
      await history.delete(last.id!) // written and cleared in one visit: as if never written
    } else {
      await history.put({ ...last, newValue, at })
    }
    return next
  }
  try {
    const [saved] = await Promise.all([write(), tx.done])
    return saved
  } catch (error) {
    try {
      tx.abort() // never half of it
    } catch {
      // The browser had already undone it.
    }
    throw error
  }
}

const has = (note: NoteRecord | undefined): HistoryValue => (note ? { hasNote: true } : null)
