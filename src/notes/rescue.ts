// The temporary copy of unsaved words (D256). A named exception to keeping everything in
// the database: it is there for the one case where the database can't take a note and the
// app has to reload, which would lose the words.
//
// - It is written only then, never at any other time (see app.tsx).
// - It is in the browser's storage for this one tab ("session storage"), which survives a
//   reload and should go when the app is closed.
// - Each note in it has its day and its set, test or real, and its name has the name of
//   the database, so it can't end up in another day, set or hand test.
// - After the reload the app tries to save it, and it is deleted once the note is saved, if
//   the person clears the note, and after a restore (see noteEditor.ts).
// - It is never in a backup, the spreadsheet or the history.
// "Delete all data" must remove it too.

import type { Dataset } from '../storage/db.ts'
import { isValidDate } from '../storage/validate.ts'

export interface HeldNote {
  dataset: Dataset
  date: string
  text: string // '' = the person cleared the note, but it wasn't removed yet
  // To notice that the stored note has changed since: when it was last edited, as far as
  // this copy of the app knew (null = there was none), and the times of this copy's own
  // saves that hadn't ended, because one of them may still have worked.
  basis: string | null
  mine: string[]
}

export interface Rescue {
  hold(notes: HeldNote[]): boolean // false: it couldn't be written
  held(): HeldNote[]
  release(dataset: Dataset, date: string): void // this day's note is safe, or was cleared
  drop(): void
}

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const heldKey = (dbName: string) => `${dbName}-unsaved-notes`

// storage: asked for each time, because some browsers refuse it with an error.
export function createRescue(storage: () => TabStorage, dbName: string): Rescue {
  const key = heldKey(dbName)
  const held = (): HeldNote[] => {
    try {
      const stored: unknown = JSON.parse(storage().getItem(key) ?? '[]')
      return Array.isArray(stored) ? stored.filter(isHeldNote) : []
    } catch {
      return []
    }
  }
  const drop = () => {
    try {
      storage().removeItem(key)
    } catch {
      // Nothing can be kept there, so there is nothing to remove.
    }
  }
  const hold = (notes: HeldNote[]): boolean => {
    drop()
    if (notes.length === 0) return true
    const text = JSON.stringify(notes)
    try {
      storage().setItem(key, text)
      return storage().getItem(key) === text // really there
    } catch {
      return false
    }
  }
  return {
    hold,
    held,
    release(dataset, date) {
      const all = held()
      const rest = all.filter((note) => note.dataset !== dataset || note.date !== date)
      if (rest.length < all.length) hold(rest)
    },
    drop,
  }
}

function isHeldNote(value: unknown): value is HeldNote {
  const { dataset, date, text, basis, mine } = (value ?? {}) as Partial<Record<keyof HeldNote, unknown>>
  return (dataset === 'test' || dataset === 'real') && isValidDate(date) && typeof text === 'string' &&
    (basis === null || typeof basis === 'string') && Array.isArray(mine) && mine.every((at) => typeof at === 'string')
}
