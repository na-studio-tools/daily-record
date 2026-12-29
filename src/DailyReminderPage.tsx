// "Daily reminder" (D227, D229, D231): how to add a daily reminder to the phone's own
// calendar, by hand. Only fixed words: nothing here is stored, and the app doesn't know
// whether a reminder was added.

import { useEffect, useRef } from 'preact/hooks'

export function DailyReminderPage({ onClose }: { onClose: () => void }) {
  // As on the help page (D95): the menu item that opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <section class="screen reading">
      <h2 ref={heading} tabIndex={-1}>Daily reminder</h2>
      <p>Your phone's calendar can remind you to check in each day.</p>
      <h3>Set it up yourself</h3>
      <ol class="steps">
        <li>In your phone's calendar, add an event called "Daily check-in".</li>
        <li>Choose a time and set it to repeat every day.</li>
        <li>Set an alert for the time of the event, then save.</li>
      </ol>
      <p class="note">Anyone who can see your calendar will see the event's name, but never your answers.</p>
      <h3>To change or stop it</h3>
      <p>
        Open the event in your calendar, then change the time or delete it. If your phone asks, choose all future
        events. This app can't change or remove it for you.
      </p>
      <nav class="nav">
        <button type="button" onClick={onClose}>Back</button>
      </nav>
    </section>
  )
}
