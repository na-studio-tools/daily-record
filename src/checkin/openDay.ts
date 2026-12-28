// The reads and saves of one open check-in (D147). It ends when the check-in is
// replaced: another day, another question file, or a restored backup. From then
// on a late result does nothing, so it can't change the screen of the new day.
//
// One thing carries on after that: a save still in progress is watched until
// it finishes, because the answer was given and may be lost.

import type { WriteGate } from '../storage/connection.ts'
import type { Watch } from '../storage/stuck.ts'
import type { DayAnswers } from './flow.ts'

// What the screen is told about a save.
export interface SaveScreen {
  saved: () => void
  failed: () => void
  stored: (answers: DayAnswers) => void // after a failure: what is really saved
}

export interface OpenDay {
  // Reads the day. If it can't be read, the app is told straight away.
  // Returns a function that drops the result.
  load(show: (stored: DayAnswers) => void): () => void
  saveAnswer(write: () => Promise<unknown>, screen: SaveScreen): Promise<void>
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
    async saveAnswer(write, screen) {
      const saving = gate.run(write)
      watch(saving)
      const isSaved = await saving.then(() => true, () => false)
      if (!isOpen) return
      if (isSaved) return screen.saved()
      screen.failed()
      load(screen.stored)
    },
    close() {
      isOpen = false
      for (const drop of [...reads]) drop()
    },
  }
}
