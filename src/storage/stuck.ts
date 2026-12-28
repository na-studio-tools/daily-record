// D147: notices a save, or the reading of a day, that never finishes. Without
// this, an answer looks chosen for ever although it was never saved.
//
// The time is counted in half-second steps, and only while the app is on
// screen. Leaving the app starts it again from zero. So a phone that froze the
// app in the background can't set off a false alarm on coming back: however
// long it was away, that is one step at most.

import type { WriteGate } from './connection.ts'

export const STUCK_AFTER_MS = 5000
export const STEP_MS = 500

// Watches one save or read. Calls the alarm if it hasn't finished in time.
// Returns a function that stops watching.
export type Watch = (work: Promise<unknown>) => () => void

export function createStuckWatch(
  page: Pick<Document, 'visibilityState' | 'addEventListener'>,
  gate: Pick<WriteGate, 'longJobs'>,
  alarm: () => void,
): Watch {
  let visits = 0 // goes up each time the app is left or comes back
  page.addEventListener('visibilitychange', () => { visits++ })

  return (work) => {
    let steps = 0
    let visit = visits
    // Work that starts during a restore has to wait for it, and a restore may
    // take long. So its time starts once that restore has ended.
    const restore = gate.longJobs()
    let waiting = restore !== null
    restore?.then(() => { waiting = false })

    const timer = setInterval(() => {
      if (visit !== visits || waiting || page.visibilityState !== 'visible') {
        visit = visits
        steps = 0
        return
      }
      steps++
      if (steps * STEP_MS < STUCK_AFTER_MS) return
      stop()
      alarm()
    }, STEP_MS)
    const stop = () => clearInterval(timer)
    work.then(stop, stop)
    return stop
  }
}
