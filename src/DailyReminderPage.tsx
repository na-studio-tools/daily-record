// "Daily reminder" (D227, D229, D231, D236): a daily reminder in the phone's own calendar.
// On an iPhone or iPad with a button, everywhere else only the steps for doing it by hand.
// The rules for the button are in dailyReminder.ts. Nothing here is stored, and the app
// doesn't know whether a reminder was added.

import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { createTapGuard } from './checkin/tapGuard.ts'
import { createAdding, FIRST_TIME } from './dailyReminder.ts'
import { offline } from './offline/updates.ts'
import { appWriteGate } from './storage/connection.ts'

export function DailyReminderPage({ offer, onClose }: {
  offer: Promise<boolean> | false // does this page get the button? Asked when the menu opened
  onClose: () => void
}) {
  // Decided before the page is drawn, so nothing moves or appears later.
  const [hasButton, setHasButton] = useState<boolean | null>(offer === false ? false : null)
  useLayoutEffect(() => {
    let current = true
    if (offer) offer.then((answer) => current && setHasButton(answer))
    return () => {
      current = false
    }
  }, [])

  // As on the help page (D95): the menu item that opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  // When a message appears or goes, "Back" moves, so it waits 0.4 seconds.
  const [guard] = useState(() => createTapGuard())

  return (
    <section class="screen reading">
      <h2 ref={heading} tabIndex={-1}>Daily reminder</h2>
      {hasButton === null ? <p class="loading">Loading…</p> : (
        <>
          <ReminderWords hasButton={hasButton}>
            {hasButton && <AddToCalendar onMove={() => guard.screenOpened()} />}
          </ReminderWords>
          <nav class="nav">
            <button type="button" onClick={() => guard.answer(onClose)}>Back</button>
          </nav>
        </>
      )}
    </section>
  )
}

// All the fixed words. children: the time and its button, if this page has them.
export function ReminderWords({ hasButton, children }: { hasButton: boolean; children?: ComponentChildren }) {
  return (
    <>
      <p>Your phone's calendar can remind you to check in each day.</p>
      {children}
      {hasButton && <p class="note">It's called "Daily check-in". Anyone who can see your calendar will see that name, but never your answers.</p>}
      <h3>{hasButton ? 'Or set it up yourself' : 'Set it up yourself'}</h3>
      <ol class="steps">
        <li>In your phone's calendar, add an event called "Daily check-in".</li>
        <li>Choose a time and set it to repeat every day.</li>
        <li>Set an alert for the time of the event, then save.</li>
      </ol>
      {!hasButton && <p class="note">Anyone who can see your calendar will see the event's name, but never your answers.</p>}
      <h3>To change or stop it</h3>
      <p>
        Open the event in your calendar, then change the time or delete it. If your phone asks, choose all future
        events. This app can't change or remove it for you.
      </p>
      {hasButton && <p>To add it again here with a new time, delete the old one first. Otherwise you may get two.</p>}
    </>
  )
}

function AddToCalendar({ onMove }: { onMove: () => void }) {
  const field = useRef<HTMLInputElement>(null)
  // count: a new one means "say it again" to screen readers.
  const [problem, setProblem] = useState<{ text: string | null; count: number }>({ text: null, count: 0 })
  const show = (text: string | null) => setProblem((now) => (text === now.text && text === null ? now : { text, count: now.count + 1 }))
  const [adding] = useState(() => createAdding({
    savesDone: appWriteGate.savesDone,
    canMakeFile: offline.canMakeReminder,
    open: (address) => window.location.assign(address),
    show,
  }))
  useLayoutEffect(onMove, [problem.text])

  useEffect(() => {
    const onReturn = () => document.visibilityState === 'visible' && adding.cameBack()
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('pageshow', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('pageshow', onReturn)
      adding.close()
    }
  }, [adding])

  return (
    <>
      <div class="reminder-time">
        <label for="reminder-time">Time</label>
        <input id="reminder-time" type="time" ref={field} defaultValue={FIRST_TIME} onInput={() => show(null)} />
      </div>
      <button type="button" class="wide main-button" onClick={() => adding.tap(field.current!.value)}>Add to my calendar</button>
      {/* D250: always straight below the button. A message comes under it, so this line never moves. */}
      <p class="note">Your phone may ask to show a calendar invite from this app's web address. You can allow it.</p>
      {/* Screen readers hear the message from this line, once. The box is what others see. */}
      <p class="visually-hidden" role="status"><span key={problem.count}>{problem.text}</span></p>
      {problem.text && <p class="message message-problem" aria-hidden="true">{problem.text}</p>}
    </>
  )
}
