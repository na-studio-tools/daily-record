// The check-in for one day: one question per screen, Back and Next,
// saved on every tap. Only this day's answers, in this set (test or real),
// are ever loaded (D6, D16). The day is today or an open past day (D96).
//
// Two of these can be open at once: today's stays open underneath a past day, so its
// question and any failed save are kept (D194). Each has its own day, answers and
// saves. onScreen says which one is showing: the other changes nothing outside itself.

import type { ComponentChildren, RefObject } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { GreetingPanel } from '../Greeting.tsx'
import { doneGreeting } from '../home/greeting.ts'
import type { Note } from '../notes/noteEditor.ts'
import { NoteButton } from '../notes/NoteButton.tsx'
import { doneButton, questionButton } from '../notes/noteWords.ts'
import type { Questionnaire } from '../questions/types.ts'
import { appWriteGate } from '../storage/connection.ts'
import type { BleedingRecord, RatingValue, Scope, TrackerDatabase } from '../storage/db.ts'
import {
  answersOf, applyBleedingChange, answerAnyBleeding, answerBleedingKind, answerPeriodStart, saveRating,
} from '../storage/records.ts'
import type { Watch } from '../storage/stuck.ts'
import {
  BLEEDING_QUESTIONS, EARLIER_NOT_SAVED_NAME, NOT_SAVED, PERIOD_START_NOTE, RECALL_NOTE, SAVES_NOTE, buildSteps, carryOnKey, dayWording, doneScreen,
  isAnswered, questionList, sectionBars,
  showsSavesNote, stepTitle,
  type DayAnswers, type Step,
} from './flow.ts'
import { dayHeading, dayLabel } from './day.ts'
import { loadDayAnswers } from './loadDay.ts'
import { createOpenDay, type OpenDay } from './openDay.ts'
import { dayStatus } from './pastDays.ts'
import { BottomBar, DayTab, QuestionSheet, SectionPanel } from './QuestionFrame.tsx'
import { takeStored, type SaveState } from './saveState.ts'
import { createRepeatTapRule, createTapGuard } from './tapGuard.ts'

// What Home can ask of today's check-in: carryOn makes its question ready to show.
export interface CheckInControls {
  carryOn: () => void
}

interface Props {
  db: TrackerDatabase
  questionnaire: Questionnaire
  scope: Scope
  saves: SaveState // what may be said about this day's saves, kept after it closes (D195)
  note: Note // this day's note, which is not an answer (D255)
  onNote: () => void
  cameFromNote: RefObject<boolean> // true for a moment after "Done" on the note
  onSaveEnded: () => void // also after this check-in has closed
  watch: Watch // notices a save or a read that never finishes (D147)
  onCannotRead: () => void // this day's answers can't be read
  date: string // fixed while this check-in is open: every save goes to this day
  isPast: boolean // a past day is open, not today (D96)
  visit: unknown // a new value each time the person comes back to the app
  afterMidnightNote: string | null // shown under the first bleeding question before 03:00
  showList: boolean // the "All questions" list (D41)
  onScreen: boolean // false while Home, help, another page or the other check-in is showing
  behindMenu: boolean // the menu is open over it (D189)
  onQuestion: () => void // a question or "Done" is opened: the list isn't showing any more
  onCloseList: () => void // × on the list: to the question, or to Home (D193)
  onShowList: () => void
  onOpenedAnswered: () => void // a fully answered past day opens on its list (D96)
  onPastDays: () => void
  onHome: () => void // "Back to Home" on "Done"
  controls?: RefObject<CheckInControls | null>
  onSaves?: (saving: boolean, failed: boolean) => void // Home shows a failed save too (D190)
  // Last on "Done" for today: the backup reminder (R1), or "A new version is ready"
  // (D105 rule 6). Never on a question, and never on a past day (D69, D190).
  belowDone?: ComponentChildren
}

export function CheckIn({
  db, questionnaire, scope, saves, note, onNote, cameFromNote, onSaveEnded, watch, onCannotRead, date, isPast, visit, afterMidnightNote, showList, onScreen, behindMenu,
  onQuestion, onCloseList, onShowList, onOpenedAnswered, onPastDays, onHome, controls, onSaves, belowDone,
}: Props) {
  const [answers, setAnswers] = useState<DayAnswers | null>(null)
  const [currentKey, setCurrentKey] = useState<string>('')
  const [heard, setHeard] = useState({ text: '', count: 0 }) // what screen readers are told after a tap
  // The first screen's note. Chosen once, when the day opens, so it never
  // changes after an answer and the buttons don't move (D103).
  const [openingNote, setOpeningNote] = useState(SAVES_NOTE)
  const timer = useRef<number | undefined>(undefined)

  // The note is read together with the day, so its button is right from the start and
  // nothing appears later.
  const readDay = () => Promise.all([loadDayAnswers(db, scope, date), note.read()]).then(([stored]) => stored)
  // This day's reads and saves. Closed when this check-in is replaced, so a
  // late result can't touch the next one (D147).
  const openDay = useMemo(
    () => createOpenDay({ read: readDay, gate: appWriteGate, watch, cannotRead: onCannotRead }),
    [db, scope, date, questionnaire],
  )

  // The check-in draws itself again after every change to what may be said about a save
  // (D186, D187).
  const [, drawAgain] = useState(0)
  const shownKey = useRef(currentKey)
  shownKey.current = currentKey

  // "Today" or "Check-in for", in the tab. Worked out when a screen opens and
  // on coming back to the app, never on a tap.
  const label = useMemo(() => dayLabel(date, new Date()), [date, currentKey, showList, onScreen, visit])

  // On opening (and after a reload): load this day, go to the first gap. If an answer of
  // this day wasn't saved when it was open before, go to that question first (D195).
  useEffect(() => {
    const begunByThen = saves.savesBegun()
    openDay.load((loaded) => {
      saves.readAgain(begunByThen, loaded)
      const steps = buildSteps(questionnaire, loaded)
      const toCheck = saves.toCheck(steps.map((s) => s.key))
      const opensAt = carryOnKey(steps, loaded, '', toCheck)
      setAnswers(loaded)
      setCurrentKey(opensAt)
      if (isPast) {
        saves.opened(opensAt)
        const status = dayStatus(questionnaire, loaded)
        setOpeningNote(status === 'Not recorded' ? RECALL_NOTE : SAVES_NOTE)
        if (status === 'All answered' && toCheck.length === 0) onOpenedAnswered()
      }
    })
    return () => openDay.close()
  }, [db, scope, date, questionnaire])

  // D52: answer buttons ignore taps for a moment after a screen opens:
  // a new question, closing the list, coming back from help or another page, or
  // the first load. Also when the before-03:00 line comes or goes, or the tab
  // changes, because the answer buttons may move (D147, D187). Runs before the screen is drawn.
  const [guard] = useState(() => createTapGuard())
  const loaded = answers !== null
  useLayoutEffect(() => {
    guard.screenOpened()
  }, [guard, currentKey, showList, onScreen, loaded, afterMidnightNote, label])

  // The line about a failed save, in the bottom bar. On another question than the
  // failed one it is a button. It can appear under a finger, so it has its own
  // guard: it ignores taps for a moment after it appears, and after a screen opens.
  const failed = answers && saves.failedLine(currentKey, buildSteps(questionnaire, answers).map((s) => s.key))
  const earlier = failed?.kind === 'earlier' ? failed.key : null
  const [earlierGuard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    earlierGuard.screenOpened()
  }, [earlierGuard, earlier, currentKey, showList, onScreen, loaded, afterMidnightNote, label])

  // Screen readers hear that line once for each failed answer, when it shows.
  const toldEarlier = useRef<string[]>([])
  useEffect(() => {
    const stillFailed = saves.notSaved()
    toldEarlier.current = toldEarlier.current.filter((key) => stillFailed.includes(key))
    if (earlier === null || showList || !onScreen) return
    const others = stillFailed.filter((key) => key !== currentKey)
    if (others.every((key) => toldEarlier.current.includes(key))) return
    toldEarlier.current = others
    tell(EARLIER_NOT_SAVED_NAME)
  })

  // Screen readers can't hear the page behind the menu, or a check-in that isn't
  // showing. What they should be told meanwhile, such as a failed save, is kept
  // until it can be heard (D189, D194).
  const cannotBeHeard = behindMenu || !onScreen
  const isUnheard = useRef(cannotBeHeard)
  isUnheard.current = cannotBeHeard
  const untold = useRef<string | null>(null)
  useEffect(() => {
    if (cannotBeHeard || untold.current === null) return
    const text = untold.current
    untold.current = null
    tell(text)
  }, [cannotBeHeard])

  // The button that opened the list is gone, so keyboards and screen readers
  // move to its heading, as on the help page (D95).
  const listHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!showList) return
    listHeading.current?.focus({ preventScroll: true })
  }, [showList, loaded])

  // D194: opened from Home or "Past days", keyboards and screen readers move to the tab
  // with the day, once the question or "Done" is on screen. (A list has its heading.)
  const tab = useRef<HTMLParagraphElement>(null)
  const goesToTab = useRef(isPast) // a past day is only ever opened from one of the two
  useEffect(() => {
    if (!goesToTab.current || !onScreen || !loaded || (!showList && !tab.current)) return
    goesToTab.current = false
    if (!showList) tab.current!.focus({ preventScroll: true })
  })

  // "Done" on the note leads back to the button that opened it, and brings it into view.
  const noteButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!cameFromNote.current || !onScreen || !noteButton.current) return
    cameFromNote.current = false
    noteButton.current.focus()
  })

  // Home waits for a save that is still running, and never says "saved" after a failed one.
  const saving = saves.isRunning()
  const hasFailed = saves.notSaved().length > 0
  useLayoutEffect(() => onSaves?.(saving, hasFailed), [saves, saving, hasFailed])

  if (controls) {
    controls.current = {
      carryOn() {
        goesToTab.current = true
        const steps = answers ? buildSteps(questionnaire, answers) : []
        if (answers) goTo(carryOnKey(steps, answers, currentKey, saves.toCheck(steps.map((s) => s.key))))
        else onQuestion() // still loading: it opens at the first empty question
      },
    }
  }

  // D108: a very fast second tap on the answer just chosen does nothing.
  // Every answer goes through this rule before it is saved.
  const [repeatTap] = useState(() => createRepeatTapRule())

  if (answers === null) return <p class="loading">Loading…</p>

  const steps = buildSteps(questionnaire, answers)
  const index = steps.findIndex((s) => s.key === currentKey)
  const step: Step | undefined = steps[index]
  const wording = dayWording(isPast ? dayHeading(date) : null)
  const tabLabel = isPast ? 'Past day' : label
  const isToday = !isPast && label === 'Today'

  // Told to screen readers once, and cleared soon after, so it isn't read again
  // next to the same words on screen. (On screen, NOT_SAVED is hidden from them.)
  function tell(text: string) {
    if (isUnheard.current) {
      untold.current = text
      return
    }
    setHeard(({ count }) => ({ text, count: count + 1 }))
    window.clearTimeout(timer.current)
    if (text !== '' && text !== NOT_SAVED) timer.current = window.setTimeout(() => tell(''), 2000)
  }

  // Show the new answer straight away, then save it. If saving fails,
  // say so and show what is really saved.
  function save<T>(key: string, update: DayAnswers, write: () => Promise<T>, kept?: (saved: T) => void) {
    const mine = saves.begin(key, update.bleeding.anyBleeding === false)
    let begunByThen = mine
    tell('')
    setAnswers(update)
    openDay.saveAnswer(write, {
      ended: (worked) => {
        if (worked) saves.worked(mine)
        else saves.failed(mine)
        onSaveEnded()
      },
      saved: () => {
        if (saves.isNewest(mine) && shownKey.current === key) tell('Saved')
        drawAgain((n) => n + 1)
      },
      failed: () => {
        begunByThen = saves.savesBegun()
        if (saves.isNewest(mine) && shownKey.current === key) tell(NOT_SAVED)
        drawAgain((n) => n + 1)
      },
      // The day as it was read again. A question with a newer save keeps its answer.
      stored: (stored) => {
        const keep = saves.readAgain(begunByThen, stored)
        setAnswers((shown) => shown && takeStored(shown, stored, keep))
        drawAgain((n) => n + 1)
      },
    }, kept)
  }

  // Choosing "Yes" again brings the follow-up answers back (D148), so after a
  // bleeding answer the screen takes over all three as they were saved.
  function keepBleeding(saved: BleedingRecord | undefined) {
    setAnswers((shown) => shown && { ...shown, bleeding: answersOf(saved) })
  }

  function tapRating(itemId: string, value: RatingValue) {
    repeatTap.tap(itemId, answers!.ratings[itemId], value, (next) => {
      save(itemId, { ...answers!, ratings: { ...answers!.ratings, [itemId]: next } }, () =>
        saveRating(db, scope, date, itemId, next),
      )
    })
  }

  function tapAnyBleeding(value: boolean) {
    repeatTap.tap('anyBleeding', answers!.bleeding.anyBleeding, value, (next) => {
      const bleeding = applyBleedingChange(answers!.bleeding, { question: 'anyBleeding', answer: next })
      save('anyBleeding', { ...answers!, bleeding }, () => answerAnyBleeding(db, scope.dataset, date, next), keepBleeding)
    })
  }

  function tapKind(value: 'spotting' | 'bleeding') {
    // This screen only appears after a Yes, so the current answer is never 'none'.
    const current = answers!.bleeding.value === 'none' ? null : answers!.bleeding.value
    repeatTap.tap('bleedingKind', current, value, (next) => {
      const bleeding = applyBleedingChange(answers!.bleeding, { question: 'value', answer: next })
      save('bleedingKind', { ...answers!, bleeding }, () => answerBleedingKind(db, scope.dataset, date, next), keepBleeding)
    })
  }

  function tapPeriodStart(value: boolean) {
    repeatTap.tap('periodStart', answers!.bleeding.periodStart, value, (next) => {
      const bleeding = applyBleedingChange(answers!.bleeding, { question: 'periodStart', answer: next })
      save('periodStart', { ...answers!, bleeding }, () => answerPeriodStart(db, scope.dataset, date, next), keepBleeding)
    })
  }

  function goTo(key: string) {
    setCurrentKey(key)
    saves.opened(key)
    tell('')
    onQuestion()
    window.scrollTo(0, 0)
  }
  const back = () => goTo(index > 0 ? steps[index - 1].key : steps[0].key)
  const next = () => goTo(index < steps.length - 1 ? steps[index + 1].key : 'done')

  // The "All questions" button is in the bottom bar, and the page may be scrolled.
  const openList = () => {
    onShowList()
    window.scrollTo(0, 0)
  }

  // Closing the list (D65) returns to the question that was open when the
  // list was opened: currentKey doesn't change while the list is open. Opened
  // from Home, it closes back to Home (D193).
  // Scrolls to the top so the screen is seen from its start.
  const closeList = () => {
    onCloseList()
    window.scrollTo(0, 0)
  }

  // ----- "All questions" (D41) -----
  // D65: the close button sits in a bar pinned to the top of the list, so it
  // never scrolls away. There is no button at the bottom.
  if (showList) {
    return (
      <section class="screen">
        <div class="list-head">
          <h2 ref={listHeading} tabIndex={-1}>{wording.listHeading}</h2>
          <button type="button" class="close-button" aria-label="Close list" onClick={closeList}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <ol class="question-list">
          {questionList(steps, answers, wording).map((entry) => (
            <li key={entry.key}>
              {/* D186: guarded, because the button that opens the list is over the entries. */}
              <button type="button" class="list-entry" onClick={() => guard.answer(() => goTo(entry.key))}>
                <span class="list-title">{entry.title}</span>
                <span class={entry.answered ? 'mark mark-answered' : 'mark mark-empty'}>
                  {entry.answered ? 'Answered' : 'Empty'}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    )
  }

  // ----- "Done" -----
  // D147: it reads the day again each time it appears, so it only ever says
  // what is really saved. First it waits for any save still running (D187).
  if (!step) {
    if (saves.isRunning()) return <p class="loading">Loading…</p>
    const done = doneScreen(steps, answers, saves.toCheck(steps.map((s) => s.key)))
    // These buttons can appear where Next was, so they use the tap guard (D187).
    const questionButtons = (list: Step[]) => (
      <ul class="question-list">
        {list.map((s) => (
          <li key={s.key}>
            <button type="button" class="list-entry" onClick={() => guard.answer(() => goTo(s.key))}>
              {stepTitle(s, wording)}
            </button>
          </li>
        ))}
      </ul>
    )
    return (
      <ReadAgain key={String(onScreen)} openDay={openDay} onRead={setAnswers} onShown={() => guard.screenOpened()}>
        <section class="screen">
          {/* D193: with a long list in the amber box, the button can be where Next was, so it
              uses the tap guard. */}
          <GreetingPanel
            label={tabLabel}
            day={dayHeading(date)}
            words={doneGreeting(done, isPast, isToday)}
            tab={tab}
            onButton={() => guard.answer(onHome)}
          >
            {done.notSaved.length > 0 && questionButtons(done.notSaved)}
          </GreetingPanel>
          <div class="sheet done-sheet">
            {done.emptyHeading && (
              <>
                <h3>{done.emptyHeading}</h3>
                <p class="empty-hint">Tap one to go back to it, or leave it empty.</p>
                {questionButtons(done.empty)}
              </>
            )}
            {/* D255: it is optional, so it is never listed as empty. */}
            <NoteButton look="wide" words={doneButton(note, isToday)} button={noteButton} onTap={() => guard.answer(onNote)} />
            {/* D189: on a past day only. It can appear where Next was, so it uses the tap guard (D187). */}
            {isPast && (
              <p class="past-days-link">
                <button type="button" class="link-button" onClick={() => guard.answer(onPastDays)}>Past days</button>
              </p>
            )}
            {!isPast && belowDone}
          </div>
        </section>
      </ReadAgain>
    )
  }

  // ----- One question -----
  let question: string
  let choices: { label: string; detail?: string; pressed: boolean; onTap: () => void }[]
  let underAnswers: string | undefined
  let dayNote: string | null = null

  if (step.kind === 'item') {
    const current = answers.ratings[step.item.id]
    const labels = questionnaire.scale.labels
    question = step.item.text
    choices = ([1, 2, 3, 4, 5, 6] as const).map((value) => ({
      label: String(value),
      detail: labels?.[value - 1],
      pressed: current === value,
      onTap: () => tapRating(step.item.id, value),
    }))
  } else if (step.kind === 'anyBleeding') {
    const current = answers.bleeding.anyBleeding
    question = wording.anyBleeding
    dayNote = afterMidnightNote
    choices = [
      { label: 'Yes', pressed: current === true, onTap: () => tapAnyBleeding(true) },
      { label: 'No', pressed: current === false, onTap: () => tapAnyBleeding(false) },
    ]
  } else if (step.kind === 'bleedingKind') {
    const current = answers.bleeding.value
    question = BLEEDING_QUESTIONS.bleedingKind
    choices = [
      { label: 'Spotting', pressed: current === 'spotting', onTap: () => tapKind('spotting') },
      { label: 'Bleeding', pressed: current === 'bleeding', onTap: () => tapKind('bleeding') },
    ]
  } else {
    const current = answers.bleeding.periodStart
    question = BLEEDING_QUESTIONS.periodStart
    underAnswers = PERIOD_START_NOTE
    choices = [
      { label: 'Yes', pressed: current === true, onTap: () => tapPeriodStart(true) },
      { label: 'No', pressed: current === false, onTap: () => tapPeriodStart(false) },
    ]
  }

  const statusLine = saves.statusLine(step.key, isAnswered(step, answers))

  return (
    <section class="screen">
      <DayTab label={tabLabel} day={dayHeading(date)} tab={tab} />
      <SectionPanel bars={sectionBars(questionnaire, currentKey) ?? []} />
      <QuestionSheet screenKey={currentKey} isShown={onScreen} answers={choices.length}>
        <div class="above-question">
          {showsSavesNote(steps, currentKey) && <p class="saves-note"><span class="words">{openingNote}</span></p>}
          <p class={statusLine === 'saved' ? 'answer-state answer-saved' : 'answer-state'}>
            <span class="words">
              {statusLine === 'not-answered' && 'Not answered yet'}
              {statusLine === 'saved' && '✓ Saved'}
            </span>
            {/* It can be where a question in "All questions" was, so it uses the tap guard. */}
            <NoteButton look="small" words={questionButton(note, isToday)} button={noteButton} onTap={() => guard.answer(onNote)} />
          </p>
        </div>
        <h2 class="question">{question}</h2>
        {dayNote && <p class="day-note">{dayNote}</p>}
        <div class="choices">
          {choices.map((c) => (
            <button
              type="button"
              class="choice"
              aria-pressed={c.pressed}
              onClick={() => guard.answer(c.onTap)}
              key={c.label}
            >
              <span class="choice-label">{c.label}</span>
              {c.detail && <span class="choice-detail">{c.detail}</span>}
            </button>
          ))}
        </div>
        {underAnswers && <p class="note">{underAnswers}</p>}
        <p class="hint">Tap a chosen answer again to clear it. You can skip any question.</p>
        <BottomBar
          screenKey={currentKey}
          isShown={onScreen}
          failed={failed}
          onCheckEarlier={() => earlierGuard.answer(() => earlier !== null && goTo(earlier))}
          heard={heard}
        >
          <button type="button" class="bottom-side" onClick={back} disabled={index === 0}>Back</button>
          <button type="button" class="bottom-middle" onClick={openList}>All questions</button>
          <button type="button" class="bottom-side main-button" onClick={next}>Next</button>
        </BottomBar>
      </QuestionSheet>
    </section>
  )
}

// Shows only "Loading…" until the day has been read from storage again, then
// everything at once, so nothing moves under a finger (D147, D181).
function ReadAgain({ openDay, onRead, onShown, children }: {
  openDay: OpenDay
  onRead: (stored: DayAnswers) => void
  onShown: () => void // its buttons have just appeared
  children: ComponentChildren
}) {
  const [isRead, setIsRead] = useState(false)
  // A layout effect: the read starts at once, without waiting for the screen.
  useLayoutEffect(
    () => openDay.load((stored) => {
      onRead(stored)
      setIsRead(true)
    }),
    [openDay],
  )
  useLayoutEffect(() => {
    if (isRead) onShown()
  }, [isRead])
  return isRead ? <>{children}</> : <p class="loading">Loading…</p>
}
