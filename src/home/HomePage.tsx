// Home (D190): the greeting, then a list of blocks. The three pieces are separate:
// the greeting is src/Greeting.tsx, the calendar is Calendar.tsx and the small boxes
// are Blocks.tsx. Which blocks show, and their order, is the person's choice
// (D196): the rules are in homeBlocks.ts.
//
// It is drawn once, when everything it shows has been read, so nothing appears or
// moves under a finger (D193). It never shows a rating (hard rule 4).

import type { ComponentChild } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { dayHeading, dayLabel, type CheckInDay } from '../checkin/day.ts'
import { dayToCheck } from '../checkin/daySaves.ts'
import { createTapGuard } from '../checkin/tapGuard.ts'
import { BackupReminderBox } from '../export/BackupReminder.tsx'
import { GreetingPanel } from '../Greeting.tsx'
import { UpdateBox } from '../offline/UpdateMessage.tsx'
import { offline } from '../offline/updates.ts'
import type { Questionnaire } from '../questions/types.ts'
import type { Scope, TrackerDatabase } from '../storage/db.ts'
import type { Watch } from '../storage/stuck.ts'
import { DayNotSaved, LastBackup, LastSevenDays, NoteNotSaved, type UnsavedNote } from './Blocks.tsx'
import { Calendar } from './Calendar.tsx'
import type { CalendarTab } from './calendar.ts'
import { homeGreeting } from './greeting.ts'
import { homeRows, type HomeBlock } from './homeBlocks.ts'
import { loadHome, type HomeRecord } from './loadHome.ts'

interface Props {
  db: TrackerDatabase
  questionnaire: Questionnaire
  scope: Scope
  watch: Watch // notices a read that never finishes (D147)
  onCannotRead: () => void
  today: CheckInDay // a new object each time the person comes back to the app
  saving: boolean // a save, for today or a past day, or of a note, is still running
  saveFailed: boolean // an answer for today wasn't saved (D187)
  failedDays: string[] // past days with an answer that wasn't saved, newest first (D195)
  unsavedNote: UnsavedNote | null // the newest day whose note isn't saved (D255)
  takesFocus: boolean // false when the app has just started
  onQuestions: () => void // "Start" and "Carry on"
  onChangeAnswer: () => void
  calendarTab: CalendarTab
  onCalendarTab: (tab: CalendarTab) => void
  onOpenDay: (day: string) => void
  onOpenNote: (day: string) => void
  onBackUp: () => void
  onUpdateNow: () => void
}

interface Shown extends HomeRecord {
  date: string
  label: ReturnType<typeof dayLabel>
  saveFailed: boolean
  dayToCheck: string | null
  unsavedNote: UnsavedNote | null
  updateWaiting: boolean
}

export function HomePage(props: Props) {
  const { db, questionnaire, scope, watch, onCannotRead, today, saving, saveFailed, failedDays, unsavedNote, takesFocus } = props
  const [shown, setShown] = useState<Shown | null>(null)

  // Read when Home opens, after any save in progress, and again on coming back to
  // the app. Meanwhile an open Home stays as it is, but ignores taps (D194).
  const isReading = useRef(true)
  useLayoutEffect(() => {
    isReading.current = true
    if (saving) return // it reads once the save has ended; the save has its own 5 seconds
    let current = true
    const label = dayLabel(today.date, new Date())
    const reading = loadHome(db, questionnaire, scope, today.date)
    const stopWatching = watch(reading)
    reading.then(
      (record) => {
        if (!current) return
        isReading.current = false
        const next = {
          ...record, date: today.date, label, saveFailed, updateWaiting: offline.isNewVersionWaiting(),
          dayToCheck: dayToCheck(failedDays, record.calendar.days, today.date), unsavedNote,
        }
        setShown((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
      },
      () => current && onCannotRead(),
    )
    return () => {
      current = false
      stopWatching()
    }
  }, [db, questionnaire, scope, today, saving, saveFailed, failedDays.join(), unsavedNote?.date, unsavedNote?.kind])

  // D193: everything on Home ignores taps for a moment after it appears or changes:
  // its main button is where "Back to Home" was. The top row is outside it, so
  // "Get help now" and the menu are never blocked.
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    if (shown) guard.screenOpened()
  }, [guard, shown])
  const ignoreEarlyTaps = (event: MouseEvent) => {
    if (!isReading.current && guard.answer(() => {})) return
    event.preventDefault()
    event.stopPropagation()
  }

  // What opened Home is gone, so keyboards and screen readers move to its greeting.
  const heading = useRef<HTMLHeadingElement>(null)
  const isShown = shown !== null
  useEffect(() => {
    if (isShown && takesFocus) heading.current?.focus({ preventScroll: true })
  }, [isShown])

  if (!shown) return <p class="loading">Loading…</p>

  const words = homeGreeting({
    status: shown.todayStatus, afterGap: shown.afterGap, saveFailed: shown.saveFailed,
    notSavedBox: shown.dayToCheck !== null || shown.unsavedNote !== null, isToday: shown.label === 'Today',
  })
  // Each block, or null if it has nothing to show today, such as after a gap.
  const blocks: Record<HomeBlock, ComponentChild> = {
    calendar: (
      <Calendar
        key={shown.date} // a new day starts at its own month
        record={shown.calendar}
        tab={props.calendarTab}
        onTab={props.onCalendarTab}
        onOpen={props.onOpenDay}
      />
    ),
    lastSevenDays: shown.lastSevenDays && <LastSevenDays key="lastSevenDays" recorded={shown.lastSevenDays} />,
    lastBackup: shown.lastBackup && <LastBackup key="lastBackup" date={shown.lastBackup} onBackUp={props.onBackUp} />,
  }
  return (
    <section class="screen" onClickCapture={ignoreEarlyTaps}>
      <GreetingPanel
        label={shown.label}
        day={dayHeading(shown.date)}
        words={words}
        heading={heading}
        onButton={words.button.goesTo === 'list' ? props.onChangeAnswer : props.onQuestions}
      />
      <div class="home-sheet">
        {/* One of the four at most. A past day's failed save comes first, because a reload,
            such as "Update now", forgets it (D253). Then an unsaved note (D255), and the
            reminder (D117). All are decided when Home is read, never while someone is
            looking at it. */}
        {shown.dayToCheck ? <DayNotSaved day={shown.dayToCheck} onOpen={props.onOpenDay} />
          : shown.unsavedNote ? <NoteNotSaved note={shown.unsavedNote} today={shown.date} isToday={shown.label === 'Today'} onOpen={props.onOpenNote} />
          : shown.reminderDue ? <BackupReminderBox onBackUp={props.onBackUp} />
          : shown.updateWaiting && <UpdateBox onUpdateNow={props.onUpdateNow} />}
        {homeRows(shown.layout, (block) => blocks[block] !== null).map((row) =>
          row[0] === 'calendar' ? blocks.calendar : <div class="blocks" key={row.join()}>{row.map((block) => blocks[block])}</div>,
        )}
      </div>
    </section>
  )
}
