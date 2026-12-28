// "Look and feel" (D199, D201): the colour of the app, with a small picture of it.
// The colours are in theme.css, and their rules in themes.ts.
//
// Like "What's on Home", it always shows what is stored: the app changes colour only
// once the save has worked.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { createTapGuard } from '../checkin/tapGuard.ts'
import { appWriteGate } from '../storage/connection.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { getTheme, saveTheme } from '../storage/settings.ts'
import type { Watch } from '../storage/stuck.ts'
import { markOf, showTheme, THEME_COLOURS, THEME_NAMES, THEMES, type Theme } from './themes.ts'

const NOT_SAVED = 'Not saved. Try again.'

export function LookPage({ db, watch, onCannotRead, onClose }: {
  db: TrackerDatabase
  watch: Watch // notices a save or a read that never finishes (D147)
  onCannotRead: () => void
  onClose: () => void
}) {
  const [theme, setTheme] = useState<Theme | null>(null)
  const [notSaved, setNotSaved] = useState(false) // the last colour tapped wasn't saved
  const [heard, setHeard] = useState({ text: '', count: 0 }) // what screen readers are told
  const tell = (text: string) => setHeard(({ count }) => ({ text, count: count + 1 }))
  const isOpen = useRef(true)
  useEffect(() => () => { isOpen.current = false }, [])

  const show = (stored: Theme) => {
    showTheme(stored, document.documentElement.classList)
    setTheme(stored)
  }
  const readStored = () => {
    const reading = getTheme(db)
    watch(reading)
    reading.then((stored) => {
      if (!isOpen.current) return
      wanted.current ??= stored
      show(stored)
    }, () => isOpen.current && onCannotRead())
  }
  useLayoutEffect(readStored, [db])

  // The colour tapped last, or null if it wasn't saved. Tapping it again does nothing, even
  // while its save is running. Any other colour is saved, so the last tap always wins.
  const wanted = useRef<Theme | null>(null)
  // A quick second tap on the same colour does nothing after a failed save either.
  const [guard] = useState(() => createTapGuard())
  const lastTapped = useRef<Theme | null>(null)
  const choose = (next: Theme) => {
    if (lastTapped.current === next && !guard.answer(() => {})) return
    lastTapped.current = next
    guard.screenOpened()
    if (wanted.current === next) return
    wanted.current = next
    const saving = appWriteGate.run(() => saveTheme(db, next))
    watch(saving)
    saving.then(
      () => {
        show(next) // the whole app, also if this page was left meanwhile
        setNotSaved(false)
        tell(`${THEME_NAMES[next]} chosen`)
      },
      () => {
        if (!isOpen.current) return
        if (wanted.current === next) wanted.current = null
        setNotSaved(true)
        tell(NOT_SAVED)
        readStored()
      },
    )
  }

  // As on the help page (D95): what opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <section class="screen look">
      <h2 ref={heading} tabIndex={-1}>Look and feel</h2>
      <p class="visually-hidden" role="status"><span key={heard.count}>{heard.text}</span></p>
      {!theme ? <p class="loading">Loading…</p> : (
        <>
          <Preview />
          <h3>Colour</h3>
          <div class="colours">
            {THEMES.map((name) => (
              <button type="button" key={name} class={`colour ${markOf(name)}`} aria-pressed={name === theme} onClick={() => choose(name)}>
                <span class="colour-discs" aria-hidden="true"><i class="disc-strong" /><i class="disc-soft" /><i class="disc-second" /></span>
                <span class="colour-name">{THEME_NAMES[name]}<span class="visually-hidden">, {THEME_COLOURS[name]}</span></span>
                <span class="colour-tick" aria-hidden="true">✓</span>
              </button>
            ))}
          </div>
          {notSaved && <p class="message message-problem">{NOT_SAVED}</p>}
          <nav class="nav">
            <button type="button" onClick={onClose}>Back</button>
          </nav>
        </>
      )}
    </section>
  )
}

// Only a picture, with made-up days: nothing in it can be tapped or reached by
// keyboard, and screen readers skip it. Its colours are the app's own, so it always
// matches the app.
const PREVIEW_DAYS = ['all', 'all', 'all', 'part', 'none', 'all', 'none']

function Preview() {
  return (
    <div class="preview" aria-hidden="true">
      <p class="preview-word">Preview</p>
      <div class="preview-card">
        <div class="preview-panel">
          <p class="preview-hello">Hello</p>
          <p class="preview-ready">Ready when you are.</p>
          <p class="preview-bar">Start today's check-in</p>
        </div>
        <p class="preview-days">{PREVIEW_DAYS.map((look, i) => <i key={i} class={`disc ${look}`} />)}</p>
        <p class="preview-box">Last 7 days</p>
      </div>
    </div>
  )
}
