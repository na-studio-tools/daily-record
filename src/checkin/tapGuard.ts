// Two rules about quick second taps on the answer buttons: D52, then D108.
//
// D52: a guard against double-taps landing on an answer.
//
// For a short time after a check-in screen opens, the answer buttons
// (Yes/No, Spotting/Bleeding, the period start question, 1–6) ignore taps.
// So a quick second tap on Next, Back or an "All questions" entry can't
// land on an answer on the screen that just opened. No message is shown.
//
// Only answer buttons go through this guard. Next, Back, All questions and
// Get help now never do, so they are never blocked.

import { tapAnswer } from './flow.ts'

export const ANSWER_TAP_GUARD_MS = 400

export interface TapGuard {
  // Call when a check-in screen opens (or reappears).
  screenOpened(): void
  // Runs an answer tap only if the screen has been open long enough.
  // Returns true if the tap went through, false if it was ignored.
  answer(tap: () => void): boolean
}

// now: a clock in milliseconds. Tests pass a made-up clock.
export function createTapGuard(now: () => number = () => performance.now()): TapGuard {
  let openedAt = Number.NEGATIVE_INFINITY
  return {
    screenOpened() {
      openedAt = now()
    },
    answer(tap) {
      if (now() - openedAt < ANSWER_TAP_GUARD_MS) return false
      tap()
      return true
    },
  }
}

// D108: a very fast second tap on the answer just chosen does nothing, so a
// double-tap can't clear it.
//
// A tap is ignored only if it would clear the chosen answer AND it comes less
// than 0.4 seconds after the tap that chose that answer. Any other tap works
// as usual: choosing, changing to a different answer, or clearing later on.

export const REPEAT_TAP_MS = 400

export interface RepeatTapRule {
  // One tap on an answer.
  // question: which question it belongs to. current: its answer on screen now
  // (empty again if a save failed). apply: gets the new answer, null = cleared.
  // Returns false, without calling apply, if the tap was ignored.
  tap<T>(question: string, current: T | null | undefined, tapped: T, apply: (next: T | null) => void): boolean
}

// now: a clock in milliseconds. Tests pass a made-up clock.
export function createRepeatTapRule(now: () => number = () => performance.now()): RepeatTapRule {
  // The last tap that chose an answer. Ignored taps never change it, so they
  // don't restart the time.
  let chosen: { question: string; answer: unknown; at: number } | null = null
  return {
    tap(question, current, tapped, apply) {
      const next = tapAnswer(current, tapped)
      const justChosen =
        chosen !== null && chosen.question === question && chosen.answer === tapped && now() - chosen.at < REPEAT_TAP_MS
      if (next === null && justChosen) return false
      if (next !== null) chosen = { question, answer: tapped, at: now() }
      apply(next)
      return true
    },
  }
}
