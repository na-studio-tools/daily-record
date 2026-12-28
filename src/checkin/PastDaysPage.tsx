// The "Past days" list (D96): newest first, each day with its date and how
// much of it is answered. No ratings and no colours.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Questionnaire } from '../questions/types.ts'
import type { Scope, TrackerDatabase } from '../storage/db.ts'
import { checkInDate, dayHeading } from './day.ts'
import { canOpenPastDay, loadRecordedDays, pastDaysList, type PastDay } from './pastDays.ts'
import { createTapGuard } from './tapGuard.ts'

interface Props {
  db: TrackerDatabase
  questionnaire: Questionnaire
  scope: Scope
  onOpen: (date: string) => void
  onClose: () => void
}

export function PastDaysPage({ db, questionnaire, scope, onOpen, onClose }: Props) {
  const [days, setDays] = useState<PastDay[] | 'failed' | null>(null)

  useEffect(() => {
    let current = true
    const today = checkInDate(new Date())
    loadRecordedDays(db, questionnaire, scope, today).then(
      (loaded) => current && setDays(pastDaysList(loaded, today)),
      () => current && setDays('failed'),
    )
    return () => {
      current = false
    }
  }, [db, questionnaire, scope])

  // D103: the days ignore taps for a moment after the list appears, so a
  // double-tap on "Past days" can't open one.
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    guard.screenOpened()
  }, [guard, days])

  // As on the help page (D95): the link that opened this list is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  function open(date: string) {
    if (Array.isArray(days) && canOpenPastDay(days, date, checkInDate(new Date()))) onOpen(date)
  }

  return (
    <section class="screen">
      <div class="list-head">
        <h2 ref={heading} tabIndex={-1}>Past days</h2>
        <button type="button" class="close-button" aria-label="Close past days" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {days === null && <p class="loading">Loading…</p>}
      {days === 'failed' && <p>The list can't be shown right now. Close it and try again.</p>}
      {Array.isArray(days) && days.length === 0 && (
        <p>No past days yet. They appear here from the day after your first answer.</p>
      )}
      {Array.isArray(days) && days.length > 0 && (
        <ul class="question-list">
          {days.map((day) => (
            <li key={day.date}>
              <button type="button" class="list-entry" onClick={() => guard.answer(() => open(day.date))}>
                <span class="list-title">{dayHeading(day.date)}</span>
                <span class="day-status">{day.status}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
