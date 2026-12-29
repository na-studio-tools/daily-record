// The app's side of offline support (D105, D117, D118): switching the offline
// worker on, noticing that a new version is waiting, and moving over to it
// without losing a save. The worker itself is src/offline/sw.js.
//
// Nothing here makes a network call. The browser loads sw.js and the app's
// own files by itself, from the app's own address (D33).

import type { TrackerDatabase } from '../storage/db.ts'
import { giveWay, reloadDelay, type GiveWayOutcome, type WriteGate } from '../storage/connection.ts'

export const WORKER_ADDRESS = './sw.js' // never changes
// How long opening the app may wait to hear whether a version is waiting.
export const EARLY_LOOK_MS = 200
// While the app stays open, look for a new version at most this often.
export const LOOK_AGAIN_MS = 60 * 60 * 1000
// "Update now": how long the new version gets to take over.
export const TAKE_OVER_MS = 5000
// The same, when it may have to be loaded first (D42, and the Reload button).
export const LOAD_AND_TAKE_OVER_MS = 10_000
// Longest wait for saves (a restore included) after "Update now".
export const SAVES_MS = 20_000
const READY_ANSWER_MS = 1000

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function within<T>(ms: number, work: Promise<T>, otherwise: T): Promise<T> {
  return Promise.race([work.catch(() => otherwise), wait(ms).then(() => otherwise)])
}

// Resolves true once the worker reaches the state, false if it never will.
function reaches(worker: ServiceWorker, states: ServiceWorkerState[]): Promise<boolean> {
  return new Promise((resolve) => {
    const look = () => {
      if (states.includes(worker.state)) resolve(true)
      else if (worker.state === 'redundant') resolve(false)
      else return
      worker.removeEventListener('statechange', look)
    }
    worker.addEventListener('statechange', look)
    look()
  })
}

export interface OfflineSupport {
  // Looks for a version that is already waiting. Never takes longer than EARLY_LOOK_MS.
  lookEarly(): Promise<void>
  // Switches the offline worker on and looks for a new version.
  start(): Promise<void>
  // Coming back to the app: looks for a new version, at most once an hour.
  lookAgain(): Promise<void>
  isNewVersionWaiting(): boolean
  // Puts the new version in charge. Never fails and never takes longer than
  // the limit. 'load' = look for a newer version first (D42).
  takeOver(how: 'waiting' | 'load'): Promise<void>
  // True if the app would open without a connection right now.
  isReady(): Promise<boolean>
  // True if the worker in charge can make the calendar file for "Daily reminder" (D236).
  // An older worker doesn't know the question, and never answers: false.
  canMakeReminder(): Promise<boolean>
}

// container: navigator.serviceWorker, or null where there is no offline
// support (npm run dev, or a browser without it). Then nothing here does anything.
export function createOfflineSupport(
  container: ServiceWorkerContainer | null,
  now: () => number = () => Date.now(),
): OfflineSupport {
  let registration: ServiceWorkerRegistration | undefined
  let lookedAt = Number.NEGATIVE_INFINITY

  async function putNewVersionInCharge(how: 'waiting' | 'load') {
    const found = await container!.getRegistration()
    if (!found) return
    if (how === 'load') await found.update().catch(() => {}) // no connection: carry on
    // 'load' tries the newest first; if it can't be saved, the one already waiting.
    const { installing, waiting } = found
    for (const next of how === 'load' ? [installing, waiting] : [waiting, installing]) {
      if (!next || !(await reaches(next, ['installed', 'activating', 'activated']))) continue
      next.postMessage('take-over')
      if (await reaches(next, ['activated'])) return
    }
  }

  // A yes-or-no question for the worker in charge. No worker, or no answer in time = no.
  async function ask(question: 'are-files-saved' | 'can-make-reminder'): Promise<boolean> {
    if (!container) return false
    const asking = async () => {
      const worker = (await container.getRegistration())?.active
      if (!worker) return false
      const channel = new MessageChannel()
      const answer = new Promise<boolean>((resolve) => {
        channel.port1.onmessage = (event) => resolve(event.data === true)
      })
      worker.postMessage(question, [channel.port2])
      return answer.finally(() => channel.port1.close())
    }
    return within(READY_ANSWER_MS, asking(), false)
  }

  return {
    async lookEarly() {
      if (!container) return
      await within(EARLY_LOOK_MS, container.getRegistration().then((found) => { registration ??= found }), undefined)
    },
    async start() {
      if (!container) return
      try {
        registration = await container.register(WORKER_ADDRESS, { updateViaCache: 'none' })
        lookedAt = now()
        if (registration.active) await registration.update()
      } catch {
        // No connection, or the browser refuses: the app works as before.
      }
    },
    async lookAgain() {
      if (now() - lookedAt < LOOK_AGAIN_MS) return
      if (!registration) return this.start()
      lookedAt = now()
      // No connection: try again the next time someone comes back.
      await registration.update().catch(() => { lookedAt = Number.NEGATIVE_INFINITY })
    },
    isNewVersionWaiting: () => Boolean(registration?.waiting && registration.active),
    async takeOver(how) {
      if (!container) return
      await within(how === 'load' ? LOAD_AND_TAKE_OVER_MS : TAKE_OVER_MS, putNewVersionInCharge(how), undefined)
    },
    isReady: () => ask('are-files-saved'),
    canMakeReminder: () => ask('can-make-reminder'),
  }
}

export interface MoveOver {
  db: TrackerDatabase
  gate: WriteGate
  show: (outcome: GiveWayOutcome | null) => void // null = saves are still finishing
  takeOver: () => Promise<void>
  reload: () => void
}

// Leaving for another version ("Update now", D105 rule 6, and an old copy
// giving way, D42): no new saves, wait for the ones in progress, let the new
// version take over, then reload once. It always ends in a reload, because by
// then this copy can't save any more. The last message always gets its full
// time: the reload waits for both (D119).
export async function moveToNewVersion({ db, gate, show, takeOver, reload }: MoveOver): Promise<void> {
  show(null)
  const outcome = await within<GiveWayOutcome>(SAVES_MS, giveWay(db, gate), 'check')
  show(outcome)
  await Promise.all([takeOver().catch(() => {}), wait(reloadDelay(outcome))])
  reload()
}

// The version code of the page that is open, written into index.html by the build.
export function runningVersion(): string {
  return document.querySelector('meta[name="app-version"]')?.getAttribute('content') ?? 'not published'
}

// After the worker sent the browser to load the app directly (a saved file was
// missing), the address ends in "?direct". Put the normal address back, so the
// next opening uses the saved files again.
export function tidyAddress(): void {
  if (window.location.search === '?direct') window.history.replaceState(null, '', window.location.pathname)
}

// The app's one copy. Never in npm run dev (D105 rule 10).
export const offline = createOfflineSupport(
  import.meta.env.PROD && 'serviceWorker' in navigator ? navigator.serviceWorker : null,
)
