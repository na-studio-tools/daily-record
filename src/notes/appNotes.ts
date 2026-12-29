// Connects the notes (noteEditor.ts) to the app: the database, the write gate, and the
// watch that notices a save or a read that never finishes (D42, D147). A note is protected
// in the same way as an answer.

import type { WriteGate } from '../storage/connection.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { getNote, saveNote } from '../storage/notes.ts'
import type { Watch } from '../storage/stuck.ts'
import { createNotes, type Notes } from './noteEditor.ts'
import type { Rescue } from './rescue.ts'

export interface AppNotesParts {
  db: () => TrackerDatabase | null // null until it has opened
  gate: Pick<WriteGate, 'run'>
  watch: Watch
  cannotRead: () => void
  changed: () => void
  rescue: Rescue
}

export function createAppNotes({ db, gate, watch, cannotRead, changed, rescue }: AppNotesParts): Notes {
  const opened = () => {
    const found = db()
    if (!found) throw new Error('The database is not open yet.')
    return found
  }
  const watched = <T>(work: Promise<T>): Promise<T> => {
    watch(work)
    return work
  }
  const notes = createNotes({
    read: (dataset, date) => watched((async () => getNote(opened(), dataset, date))()),
    save: (dataset, date, text, visitStartedAt, now) =>
      watched(gate.run(() => saveNote(opened(), dataset, date, text, visitStartedAt, now))),
    cannotRead,
    changed,
    rescue,
  })
  let hasTaken = false
  return {
    ...notes,
    takeHeld() {
      hasTaken = true
      notes.takeHeld()
    },
    // If the app has to reload again before it could take the words from the last time,
    // they are left as they are. (Nothing can have been typed yet.)
    hold: () => !hasTaken || notes.hold(),
  }
}
