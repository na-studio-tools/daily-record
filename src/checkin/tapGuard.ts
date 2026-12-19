// D52: a guard against double-taps landing on an answer.
//
// For a short time after a check-in screen opens, the answer buttons
// (Yes/No, Spotting/Bleeding, the period start question, 1–6) ignore taps.
// So a quick second tap on Next, Back or an "All questions" entry can't
// land on an answer on the screen that just opened. No message is shown.
//
// Only answer buttons go through this guard. Next, Back, All questions and
// Get help now never do, so they are never blocked.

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
