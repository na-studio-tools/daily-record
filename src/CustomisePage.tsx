// "Customise" (D196, D197, D199): the way to "Look and feel", and what's on Home. Each block below the greeting can be
// hidden, or moved up or down. Hiding never deletes anything. The rules are in
// home/homeBlocks.ts.
//
// It always shows what is stored: a change appears only once its save has worked, so
// it never looks saved too early.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { createTapGuard } from './checkin/tapGuard.ts'
import { BLOCK_NAMES, canMove, changeWords, type Direction, type HomeBlock, type HomeLayout, type LayoutChange } from './home/homeBlocks.ts'
import { markOf, THEMES } from './look/themes.ts'
import { appWriteGate } from './storage/connection.ts'
import type { TrackerDatabase } from './storage/db.ts'
import { changeHomeLayout, getHomeLayout } from './storage/settings.ts'
import type { Watch } from './storage/stuck.ts'

const NOT_SAVED = 'Not saved. Try again.'

export function CustomisePage({ db, watch, onCannotRead, onLook, onClose }: {
  db: TrackerDatabase
  watch: Watch // notices a save or a read that never finishes (D147)
  onCannotRead: () => void
  onLook: () => void
  onClose: () => void
}) {
  const [layout, setLayout] = useState<HomeLayout | null>(null)
  const [notSaved, setNotSaved] = useState<readonly HomeBlock[]>([]) // rows whose last change failed
  const [heard, setHeard] = useState({ text: '', count: 0 }) // what screen readers are told
  const tell = (text: string) => setHeard(({ count }) => ({ text, count: count + 1 }))
  const isOpen = useRef(true)
  useEffect(() => () => { isOpen.current = false }, [])

  const readStored = () => {
    const reading = getHomeLayout(db)
    watch(reading)
    reading.then((stored) => isOpen.current && show(stored), () => isOpen.current && onCannotRead())
  }
  useEffect(readStored, [db])

  // Moving a row can take the focus away from its button, so it is given back.
  const rows = useRef<HTMLUListElement>(null)
  const focused = useRef<{ button: HTMLElement; byKeyboard: boolean } | null>(null)
  const show = (stored: HomeLayout) => {
    const button = document.activeElement
    focused.current = button instanceof HTMLElement && rows.current?.contains(button)
      ? { button, byKeyboard: button.matches(':focus-visible') } : null
    setLayout(stored)
  }
  useLayoutEffect(() => {
    if (!focused.current || document.activeElement === focused.current.button) return
    focused.current.button.focus({ preventScroll: !focused.current.byKeyboard })
  }, [layout])

  // Three short waits, so a double tap can't do something else, or undo itself:
  // 1. After a move, another row is under the finger: up and down wait.
  const [moveGuard] = useState(() => createTapGuard())
  const order = layout?.map((row) => row.block).join()
  useLayoutEffect(() => moveGuard.screenOpened(), [moveGuard, order])
  // 2. When "Not saved" appears or goes, the rows below it move: every row waits.
  const [rowGuard] = useState(() => createTapGuard())
  useLayoutEffect(() => rowGuard.screenOpened(), [rowGuard, notSaved])
  // 3. A second tap on the same "Shown" or "Hidden" waits, as for an answer (D108).
  const [againGuard] = useState(() => createTapGuard())
  const lastShown = useRef<HomeBlock | null>(null)

  const save = (change: LayoutChange) => {
    // Each save applies its change to what is stored by then, in the order of the taps.
    const saving = appWriteGate.run(() => changeHomeLayout(db, change))
    watch(saving)
    saving.then(
      (stored) => {
        show(stored)
        setNotSaved((now) => (now.includes(change.block) ? now.filter((block) => block !== change.block) : now))
        tell(changeWords(stored, change))
      },
      () => {
        if (!isOpen.current) return
        setNotSaved((now) => (now.includes(change.block) ? now : [...now, change.block]))
        tell(NOT_SAVED)
        readStored()
      },
    )
  }
  const tapShown = (block: HomeBlock, shown: boolean) => rowGuard.answer(() => {
    if (lastShown.current === block && !againGuard.answer(() => {})) return
    lastShown.current = block
    againGuard.screenOpened()
    save({ block, shown })
  })
  const tapMove = (block: HomeBlock, move: Direction) => rowGuard.answer(() => moveGuard.answer(() => {
    moveGuard.screenOpened() // from the tap already, in case the save is slow
    save({ block, move })
  }))

  // Not "disabled" at the top or bottom: a keyboard would lose its place.
  const moveButton = (at: HomeLayout, block: HomeBlock, direction: Direction) => {
    const isOn = canMove(at, block, direction)
    return (
      <button
        type="button"
        class="move-button"
        aria-label={`Move ${BLOCK_NAMES[block]} ${direction}`}
        aria-disabled={!isOn}
        onClick={() => isOn && tapMove(block, direction)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d={direction === 'up' ? 'M4 12.5L10 6.5L16 12.5' : 'M4 7.5L10 13.5L16 7.5'} /></svg>
      </button>
    )
  }

  // As on the help page (D95): the menu item that opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <section class="screen customise">
      <h2 ref={heading} tabIndex={-1}>Customise</h2>
      <p class="visually-hidden" role="status"><span key={heard.count}>{heard.text}</span></p>
      {!layout ? <p class="loading">Loading…</p> : (
        <>
          <button type="button" class="main-button look-card" onClick={onLook}>
            <span><strong>Look and feel</strong><br />Colours</span>
            <span class="look-discs" aria-hidden="true">{THEMES.map((theme) => <i key={theme} class={markOf(theme)} />)}</span>
          </button>
          <h3>What's on Home</h3>
          <p class="note">Hiding something never deletes any answers.</p>
          <div class="always-on">
            <p><strong>Welcome and today's check-in</strong></p>
            <p>Always at the top</p>
          </div>
          <ul class="block-rows" ref={rows}>
            {layout.map(({ block, shown }) => (
              <li class="block-row" key={block}>
                <div class="block-controls">
                  <span class="block-name">{BLOCK_NAMES[block]}</span>
                  <button type="button" class={shown ? 'shown-button is-shown' : 'shown-button'} onClick={() => tapShown(block, !shown)}>
                    <span class="visually-hidden">{BLOCK_NAMES[block]}, </span>
                    {shown ? 'Shown' : 'Hidden'}
                  </button>
                  <span class="move-buttons">
                    {moveButton(layout, block, 'up')}
                    {moveButton(layout, block, 'down')}
                  </span>
                </div>
                {notSaved.includes(block) && <p class="message message-problem">{NOT_SAVED}</p>}
              </li>
            ))}
          </ul>
          <p class="note">If a backup is due, the reminder still shows.</p>
          <nav class="nav">
            <button type="button" onClick={onClose}>Back</button>
          </nav>
        </>
      )}
    </section>
  )
}
