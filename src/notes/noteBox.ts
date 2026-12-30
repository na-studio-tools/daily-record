// The size of the box for the note, and keeping it in view (D255). Only the sums:
// NotePage.tsx measures the screen. All in pixels on the screen.

export const MOST_LINES = 7
export const FEWEST_LINES = 5

// As many whole lines, from 5 to 7, as let "Done" fit on the screen.
// doneEnds: where "Done" ends with 7 lines.
export function linesThatFit(doneEnds: number, screenHeight: number, lineHeight: number): number {
  const missing = Math.ceil((doneEnds - screenHeight) / lineHeight)
  return Math.max(FEWEST_LINES, Math.min(MOST_LINES, MOST_LINES - missing))
}

interface Span { top: number; bottom: number }

// With the on-screen keyboard open: how far to scroll so that the whole box is in the part
// of the screen that is left, below the two floating buttons if it fits there (D263).
// buttonsEnd: where they end. 0 = it is, or it is too tall for that part. Then the browser
// alone keeps the line that is being typed in view.
export function scrollToShow(box: Span, screen: Span, buttonsEnd: number): number {
  const height = box.bottom - box.top
  const below = { top: Math.max(screen.top, buttonsEnd), bottom: screen.bottom }
  const visible = height <= below.bottom - below.top ? below : screen
  if (height > visible.bottom - visible.top) return 0
  if (box.bottom > visible.bottom) return box.bottom - visible.bottom
  return Math.min(0, box.top - visible.top)
}
