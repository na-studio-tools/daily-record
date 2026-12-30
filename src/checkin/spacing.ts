// How much to close up the space around a question when its six answers don't
// quite fit above the bottom bar (D188). Only the sum: QuestionFrame.tsx measures
// the screen, and index.css holds the full spacing.
//
// All in pixels on the screen. The spacing doesn't grow with the text (D262).

export const CLEAR_OF_BAR = 12 // the last answer ends at least this far above the bar
export const MOST_CLOSED = 36 // never tighter than this

export interface Closed {
  above: number // taken from the space between the panel and the question
  below: number // taken from the space between the question and the answers
}

// answersEnd: where the last answer ends with the full spacing. barStart: where
// the bar starts without any "not saved" line. Both measured from the same place.
export function closeUp(answersEnd: number, barStart: number): Closed {
  const missing = answersEnd + CLEAR_OF_BAR - barStart
  const closed = Math.min(Math.max(missing, 0), MOST_CLOSED)
  return { above: closed * 0.8, below: closed * 0.2 }
}
