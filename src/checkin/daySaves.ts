// What may be said about the saves of each day (saveState.ts), kept while the app is open
// (D195, D253). Today's check-in stays open, but a past day closes when the person leaves
// it, and a save can fail after that. So the notes live here, not in the check-in.
//
// They are kept apart by set of answers and by day. The set is worked out in app.tsx: test
// and real answers each have their own (D6), and so has every restore and every question
// file that is loaded or unloaded. So notes about replaced answers are never seen again.
//
// Nothing here is stored: a reload forgets it all. It only holds days and question ids,
// never an answer.

import { canOpenPastDay, type PastDay } from './pastDays.ts'
import { createSaveState, type SaveState } from './saveState.ts'

export interface DaySaves {
  // The notes of one day: the same ones each time that day opens.
  of(answerSet: string, date: string): SaveState
  // Past days with an answer that wasn't saved, newest first. Today has its own message.
  failedDays(answerSet: string, today: string): string[]
  // Is a save for a past day still running?
  isSavingPastDay(answerSet: string, today: string): boolean
}

export function createDaySaves(): DaySaves {
  const sets = new Map<string, Map<string, SaveState>>()
  const pastDays = (answerSet: string, today: string) => [...(sets.get(answerSet) ?? [])].filter(([date]) => date < today)
  return {
    of(answerSet, date) {
      const days = sets.get(answerSet) ?? new Map<string, SaveState>()
      sets.set(answerSet, days)
      const saves = days.get(date) ?? createSaveState()
      days.set(date, saves)
      return saves
    },
    failedDays: (answerSet, today) =>
      pastDays(answerSet, today).filter(([, saves]) => saves.notSaved().length > 0).map(([date]) => date).sort().reverse(),
    isSavingPastDay: (answerSet, today) => pastDays(answerSet, today).some(([, saves]) => saves.isRunning()),
  }
}

// The day in the box on Home: the newest one that can be opened (D96), or null for no box.
export function dayToCheck(failedDays: readonly string[], recorded: readonly PastDay[], today: string): string | null {
  return failedDays.find((date) => canOpenPastDay(recorded, date, today)) ?? null
}
