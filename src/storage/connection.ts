// Keeps saved answers safe when the app has to let go of its database (D42, D47).
//
// When a newer version of the app opens and needs to upgrade the database,
// every older open copy (another tab, or the app in the background) must
// give way: stop taking new answers, wait for any save still in progress,
// close its connection, and reload onto the new version.
//
// Reloading a page can cancel a save that is halfway through, which is why
// the saves in progress are waited for first.

import type { TrackerDatabase } from './db.ts'

// Every save to the database goes through a gate. Once the gate is closed,
// no new save starts.
export interface WriteGate {
  // Runs one save. Refused (rejected, without running) once the gate is closed.
  run<T>(write: () => Promise<T>): Promise<T>
  // Closes the gate and waits for the saves already in progress.
  // Resolves true if every one of them succeeded.
  close(): Promise<boolean>
}

export function createWriteGate(): WriteGate {
  let isOpen = true
  const inProgress = new Set<Promise<unknown>>()

  return {
    run<T>(write: () => Promise<T>): Promise<T> {
      if (!isOpen) {
        return Promise.reject(new Error('The app is closing its database, so this was not saved.'))
      }
      const saving = (async () => write())()
      inProgress.add(saving)
      const done = () => inProgress.delete(saving)
      saving.then(done, done)
      return saving
    },
    async close(): Promise<boolean> {
      isOpen = false
      const results = await Promise.allSettled([...inProgress])
      return results.every((r) => r.status === 'fulfilled')
    },
  }
}

// The app's one gate. The check-in and Setup screens save through it.
export const appWriteGate = createWriteGate()

// 'saved' = every save in progress succeeded. 'check' = at least one failed.
export type GiveWayOutcome = 'saved' | 'check'

// This copy gives way to a newer version: no new saves, wait for the ones in
// progress, then close the connection. The caller then shows a message and
// reloads the page.
export async function giveWay(db: TrackerDatabase, gate: WriteGate): Promise<GiveWayOutcome> {
  const allSaved = await gate.close()
  db.close()
  return allSaved ? 'saved' : 'check'
}

// Why the database could not be opened.
// 'newer-version': the database on this device belongs to a newer version of
// the app than this page. 'cannot-open': anything else.
export type OpenProblem = 'newer-version' | 'cannot-open'

export function openProblem(error: unknown): OpenProblem {
  const name = (error as { name?: unknown } | null)?.name
  return name === 'VersionError' ? 'newer-version' : 'cannot-open'
}

// The screens shown instead of the check-in while the database isn't usable.
// 'updating': a newer version has opened, and this copy gives way to it (D42).
// 'update-now': someone tapped "Update now", or Reload on 'newer-version' (D118).
export type StatusKind = 'blocked' | 'updating' | 'update-now' | 'newer-version' | 'cannot-open' | 'lost'

// Wording approved in D42/D47 and D118. Plain words, no technical terms.
export function statusMessage(kind: StatusKind, outcome: GiveWayOutcome | null = null): string {
  switch (kind) {
    case 'blocked':
      return 'This app is open in another tab or window. Close it and this page will carry on.'
    case 'updating':
      if (outcome === 'saved') return 'A newer version of this app has opened. Your answers are saved. Reloading…'
      if (outcome === 'check') {
        return 'A newer version of this app has opened. Reloading… Please check your last answer after the page opens.'
      }
      return 'A newer version of this app has opened.' // shown for a moment while saves finish
    case 'update-now':
      if (outcome === 'saved') return 'Updating… Your answers are saved.'
      if (outcome === 'check') return 'Updating… Please check your last answer after the page opens.'
      return 'Updating…' // while saves finish
    case 'newer-version':
      return 'A newer version of this app is open on this device. Reload this page to carry on.'
    case 'cannot-open':
      return "This app can't open its saved answers on this device, so nothing can be saved right now. Try closing the app and opening it again."
    case 'lost':
      return 'The app needs to reload before it can save again. Answers you saved before this are not affected.'
  }
}

// Screens that offer a Reload button.
export function offersReload(kind: StatusKind): boolean {
  return kind === 'newer-version' || kind === 'lost'
}

// D119: the calm blue box, for "Updating…" while all is well. Every other
// status message is in the yellow box.
export function isCalmMessage(kind: StatusKind, outcome: GiveWayOutcome | null): boolean {
  return kind === 'update-now' && outcome !== 'check'
}

// How long the last message stays up before the page reloads. Longer when the
// person has something to remember: "Please check your last answer" (D119).
export function reloadDelay(outcome: GiveWayOutcome): number {
  return outcome === 'check' ? 5000 : 1500
}
