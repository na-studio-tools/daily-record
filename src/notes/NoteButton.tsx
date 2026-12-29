// The button that opens the day's note, on every question and on "Done" (D255). It has the
// theme's second colour, and turns amber if the note isn't saved.

import type { RefObject } from 'preact'
import type { NoteButton as Words } from './noteWords.ts'

export function NoteButton({ look, words, button, onTap }: {
  look: 'small' | 'wide'
  words: Words
  button: RefObject<HTMLButtonElement | null> // the focus comes back here after "Done"
  onTap: () => void
}) {
  return (
    <button type="button" class={`note-button note-${look}${words.failed ? ' note-failed' : ''}`} ref={button} aria-label={words.name} onClick={onTap}>
      {words.words}
    </button>
  )
}
