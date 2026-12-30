// The calendar on Home (D190, D193). How it looks can be changed here and in the
// "Calendar" part of index.css. Its rules are in calendar.ts.
//
// It shows how much of each day is answered, never a rating or a forecast. Colour is
// never the only sign: a day has a full disc, an outlined one or an empty one, and
// screen readers hear its status.

import { useLayoutEffect, useState } from 'preact/hooks'
import { dayAndMonth, dayHeading } from '../checkin/day.ts'
import { canOpenPastDay } from '../checkin/pastDays.ts'
import { createTapGuard } from '../checkin/tapGuard.ts'
import { calendarPage, goTo, type CalendarDay, type CalendarRecord, type CalendarTab } from './calendar.ts'

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
// The longest day the foot of the calendar can show. Unseen: it only keeps the room.
const LONGEST = { date: '2026-09-30', status: 'Partly answered' }
const LOOKS = { 'All answered': 'all', 'Partly answered': 'part', 'Not recorded': 'none' }

export function Calendar({ record, tab, onTab, onOpen }: {
  record: CalendarRecord
  tab: CalendarTab // kept until the app closes, not stored
  onTab: (tab: CalendarTab) => void
  onOpen: (day: string) => void
}) {
  // It starts at this month or week each time Home opens.
  const [showing, setShowing] = useState(record.today)
  const [chosen, setChosen] = useState<string | null>(null)
  const page = calendarPage(tab, showing, record)
  const chosenDay = page.rows.flat().find((day) => day?.date === chosen && day.kind === 'past')

  // "Open" appears just below the days, so it ignores a double tap on one of them.
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => guard.screenOpened(), [guard, chosen])

  const turnTo = (date: string) => {
    setShowing(date)
    setChosen(null)
  }
  const open = (day: string) => {
    if (canOpenPastDay(record.days, day, record.today)) onOpen(day)
  }
  const tabButton = (name: CalendarTab, words: string) => (
    <button
      type="button"
      class="calendar-tab"
      aria-pressed={tab === name}
      onClick={() => {
        onTab(name)
        setChosen(null)
      }}
    >
      {words}
    </button>
  )
  // Not "disabled": a keyboard would lose its place at the last month.
  const arrow = (direction: 'earlier' | 'later', name: string, isOn: boolean) => (
    <button
      type="button"
      class="calendar-arrow"
      aria-label={name}
      aria-disabled={!isOn}
      onClick={() => isOn && turnTo(goTo(direction, tab, showing, record))}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d={direction === 'earlier' ? 'M12.5 4L6.5 10L12.5 16' : 'M7.5 4L13.5 10L7.5 16'} /></svg>
    </button>
  )

  return (
    <section class="calendar" aria-label="Calendar">
      <div class="calendar-tabs">
        {tabButton('week', 'Week')}
        {tabButton('month', 'Month')}
      </div>
      <div class="calendar-card">
        <div class="calendar-head">
          {arrow('earlier', 'Earlier', page.canGoEarlier)}
          <h3 aria-live="polite">{page.month}</h3>
          {arrow('later', 'Later', page.canGoLater)}
        </div>
        <div class="calendar-row calendar-names" aria-hidden="true">{DAY_NAMES.map((name) => <span key={name}>{name}</span>)}</div>
        {page.rows.map((row, i) => (
          <div class="calendar-row" key={i}>
            {row.map((day, column) =>
              day === null
                ? <span key={column} />
                : <Day key={day.date} day={day} isChosen={day.date === chosenDay?.date} onTap={() => setChosen(day.date === chosen ? null : day.date)} />,
            )}
          </div>
        ))}
        <div class="calendar-foot">
          {/* Read out when it appears: the date, the status, and "Open". */}
          <div role="status">
            {chosenDay && (
              <div class="past-day chosen-day">
                <p><strong>{dayHeading(chosenDay.date)}</strong><br />{chosenDay.status}</p>
                <button type="button" class="main-button" onClick={() => guard.answer(() => open(chosenDay.date))}>Open</button>
              </div>
            )}
          </div>
          <div class={chosenDay ? 'foot-unseen' : undefined}>
            <p class="calendar-key">
              <span><i class="disc all" />All answered</span>
              <span><i class="disc part" />Partly</span>
              <span><i class="disc none" />Not recorded</span>
            </p>
            {record.band && <p class="cycle-line">Day {record.band.day} of this cycle, from {dayAndMonth(record.band.from)}</p>}
          </div>
          <div class="chosen-day foot-unseen" aria-hidden="true">
            <p><strong>{dayHeading(LONGEST.date)}</strong><br />{LONGEST.status}</p>
            <button type="button">Open</button>
          </div>
        </div>
      </div>
    </section>
  )
}

// Only a past day that can be opened is a button. Today and the quiet days are text
// of the same size.
function Day({ day, isChosen, onTap }: { day: CalendarDay; isChosen: boolean; onTap: () => void }) {
  const band = day.band ? `in-band${day.band.starts ? ' band-starts' : ''}${day.band.ends ? ' band-ends' : ''}` : ''
  const words = [dayHeading(day.date), day.kind === 'today' && 'today', day.status?.toLowerCase()].filter(Boolean).join(', ')
  const inside = (
    <>
      <span class={day.status ? `disc ${LOOKS[day.status]}` : 'disc'} aria-hidden="true">{Number(day.date.slice(8))}</span>
      <span class="visually-hidden">{words}</span>
    </>
  )
  if (day.kind !== 'past') return <span class={`calendar-day day-${day.kind} ${band}`}>{inside}</span>
  return <button type="button" class={`calendar-day ${band}`} aria-pressed={isChosen} onClick={onTap}>{inside}</button>
}
