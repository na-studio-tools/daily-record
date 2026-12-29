// The reads and saves of one open check-in (D147). It ends when the check-in is
// replaced: another day, another question file, or a restored backup. From then
// on a late result does nothing on screen, so it can't change that of the new day.
//
// Two things carry on after that, because the answer was given and may be lost: a save
// still in progress is watched until it finishes, and how it ended is noted (D195).

import type { WriteGate } from '../storage/connection.ts'
import type { Watch } from '../storage/stuck.ts'
import type { DayAnswers } from './flow.ts'

// What the screen is told about a save.
export interface SaveScreen {
  ended: (worked: boolean) => void // first, and even if the check-in has been replaced
  saved: () => void
  failed: () => void
  stored: (answers: DayAnswers) => void // after a failure: what is really saved
}

export interface OpenDay {
  // Reads the day. If it can't be read, the app is told straight away.
  // Returns a function that drops the result.
  load(show: (stored: DayAnswers) => void): () => void
  // kept: gets what was really saved, for a save that can change more than the
  // one answer (D148). Left out if a newer save of that kind has begun since,
  // so an older result never replaces a newer tap.
  saveAnswer<T>(write: () => Promise<T>, screen: SaveScreen, kept?: (saved: T) => void): Promise<void>
  close(): void // the check-in has been replaced
}

export function createOpenDay(parts: {
  read: () => Promise<DayAnswers>
  gate: Pick<WriteGate, 'run'>
  watch: Watch
  cannotRead: () => void
}): OpenDay {
  const { read, gate, watch, cannotRead } = parts
  let isOpen = true
  const reads = new Set<() => void>()
  let newest = 0 // counts the saves that have a `kept`

  function load(show: (stored: DayAnswers) => void): () => void {
    if (!isOpen) return () => {}
    const reading = read()
    const stopWatching = watch(reading)
    const drop = () => {
      reads.delete(drop)
      stopWatching()
    }
    reads.add(drop)
    const finish = (then: () => void) => {
      if (!reads.has(drop)) return // dropped: nobody is waiting for it any more
      drop()
      then()
    }
    reading.then((stored) => finish(() => show(stored)), () => finish(cannotRead))
    return drop
  }

  return {
    load,
    // Every save goes through the app's write gate, so that if a newer version
    // of the app takes over, this copy waits for the save to finish (D42).
    async saveAnswer(write, screen, kept) {
      const saving = gate.run(write)
      watch(saving)
      const mine = kept ? ++newest : 0
      const result = await saving.then((saved) => ({ saved }), () => null)
      screen.ended(result !== null)
      if (!isOpen) return
      if (result) {
        if (kept && mine === newest) kept(result.saved)
        return screen.saved()
      }
      screen.failed()
      load(screen.stored)
    },
    close() {
      isOpen = false
      for (const drop of [...reads]) drop()
    },
  }
}
