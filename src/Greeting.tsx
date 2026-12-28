// The handwritten greeting at the top of a screen: "Done" now, Home later.
// It is a real heading. Nothing else in the app uses the handwriting font.
//
// To change how it looks, edit this file and the "Greeting" part of index.css.

import type { ComponentChildren } from 'preact'

export function Greeting({ text, large = false, children }: {
  text: string
  large?: boolean
  children?: ComponentChildren // a small drawing, shown beside the words
}) {
  return (
    <h2 class={large ? 'greeting greeting-large' : 'greeting'}>
      <span>{text}</span>
      {children}
    </h2>
  )
}

// The small book on "All done". Only decoration, so screen readers skip it.
export function Book() {
  return (
    <svg class="book" viewBox="0 0 80 80" aria-hidden="true">
      <path class="book-cover" d="M17 17C29 15 42 14 53 15C55 31 55 49 54 65C42 67 29 68 18 67C16 51 16 33 17 17Z" />
      <path class="book-label" d="M32 28L47 27L47 38L32 39Z" />
      <path class="book-ribbon" d="M40 66L40 77L44 73L48 77L48 65Z" />
      <path class="book-line" d="M15 14C27 12 40 11 51 12C53 28 53 46 52 62C40 64 27 65 16 64C14 48 14 30 15 14Z" />
      <path class="book-line" d="M22 14C21 30 21 48 23 64" />
      <path class="book-line" d="M30 25C35 24 40 24 45 24C46 28 46 32 45 36C40 36 35 37 30 37C29 33 29 29 30 25Z" />
      <path class="book-line" d="M39 64L39 75L43 71L47 75L47 63" />
      <path class="book-line book-pencil" d="M63 18C65 17 68 18 69 20C68 34 65 48 62 60L59 67L57 60C58 46 60 32 63 18Z" />
      <path class="book-line" d="M57 59C59 60 61 60 62 60M62 25C64 26 66 26 68 26" />
    </svg>
  )
}
