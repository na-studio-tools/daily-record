// The day's note (D255): one optional note for one day. Nobody reads or checks it, and the
// app never looks at what is in it.
//
// This file is only the screen. When the note saves, and what may be said about it, is in
// noteEditor.ts; the words are in noteWords.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { dayHeading, dayLabel } from '../checkin/day.ts'
import { DayTab } from '../checkin/QuestionFrame.tsx'
import { createTapGuard } from '../checkin/tapGuard.ts'
import { onTextSizeChange } from '../textSize.ts'
import { topButtonsEnd } from '../topButtons.ts'
import { linesThatFit, MOST_LINES, scrollToShow } from './noteBox.ts'
import type { Note } from './noteEditor.ts'
import { noteLabel, noteTitle, problemWords } from './noteWords.ts'

interface Props {
  note: Note
  isPast: boolean
  visit: unknown // a new value each time the person comes back to the app
  behindMenu: boolean
  onCannotRead: () => void
  onDone: () => void
}

export function NotePage({ note, isPast, visit, behindMenu, onCannotRead, onDone }: Props) {
  // Read each time the page opens, so another open copy's words are seen too. Words that
  // aren't saved yet are never replaced.
  const [isRead, setIsRead] = useState(false)
  useLayoutEffect(() => {
    let current = true
    note.read().then(() => current && setIsRead(true), () => current && onCannotRead())
    return () => {
      current = false
      // However the page closes: save now. The words stay in `note` until they are saved.
      note.leave()
    }
  }, [note])

  const label = useMemo(() => dayLabel(note.date, new Date()), [note, visit])
  const isToday = !isPast && label === 'Today'
  const line = note.line()
  const problem = note.problem()
  const kind = problem?.kind ?? null
  const running = note.isRunning()

  // The button that opened this page is gone, so keyboards and screen readers move to its
  // title. The phone's keyboard opens only when the box is tapped.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (isRead) heading.current!.focus({ preventScroll: true })
  }, [isRead])

  const page = useRef<HTMLElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    if (!isRead) return
    // Never while someone is typing.
    const fit = () => document.activeElement !== box.current && fitBox(page.current!, box.current!)
    fit()
    window.addEventListener('resize', fit)
    // Another text size moves everything anyway, so then always.
    const stopFollowing = onTextSizeChange(() => fitBox(page.current!, box.current!))
    return () => {
      window.removeEventListener('resize', fit)
      stopFollowing()
    }
  }, [isRead])
  useEffect(() => (isRead ? keepAboveKeyboard(page.current!, box.current!) : undefined), [isRead])

  // "Done" moves when the amber box appears or goes, and the box can appear under a
  // finger. So everything here but the text itself ignores taps for a moment then.
  const [guard] = useState(() => createTapGuard())
  useLayoutEffect(() => guard.screenOpened(), [guard, isRead, kind])

  // ----- What screen readers hear: "Saved" once in a visit, and every failure at once -----
  const [heard, setHeard] = useState({ text: '', count: 0 })
  const typed = useRef(false)
  const saidLines = useRef<string[]>([])
  const saidProblem = useRef<string | null>(null)
  const tries = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const say = (text: string) => setHeard(({ count }) => ({ text, count: count + 1 }))
  useEffect(() => {
    if (running) tries.current++
  }, [running])
  useEffect(() => {
    if (!isRead || running || behindMenu) return // behind the menu nothing can be heard: kept until it closes
    if (problem) {
      const which = `${problem.kind} ${tries.current}`
      if (saidProblem.current === which) return
      saidProblem.current = which
      window.clearTimeout(timer.current)
      return say(problemWords(problem))
    }
    if (saidProblem.current !== null) {
      saidProblem.current = null
      say('')
    }
    if (!line || !typed.current || saidLines.current.includes(line)) return
    saidLines.current.push(line)
    say(line === 'saved' ? 'Saved' : 'Note removed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 2000)
  })

  // ----- "Done" -----
  // It saves, and waits until that has worked. If it hasn't, the page stays open once, so
  // the message is seen. The next tap tries again and then leaves either way: the words
  // are kept, and the app goes on saying that they aren't saved.
  const isLeaving = useRef(false)
  const wasTold = useRef(false)
  if (!problem) wasTold.current = false
  async function done() {
    if (isLeaving.current) return
    isLeaving.current = true
    note.save()
    await note.settled()
    if (!page.current) return // closed meanwhile, such as with the menu
    isLeaving.current = false
    if (note.problem() && !wasTold.current) {
      wasTold.current = true
      tries.current++
      guard.screenOpened()
      requestAnimationFrame(() => page.current?.querySelector('.note-problem')?.scrollIntoView({ block: 'nearest' }))
      return setHeard((now) => ({ ...now })) // so that it is said again
    }
    onDone()
  }

  if (!isRead) return <p class="loading">Loading…</p>

  return (
    <section class="screen" ref={page}>
      <DayTab label={isPast ? 'Past day' : label} day={dayHeading(note.date)} />
      <div class="panel note-panel">
        <h2 class="note-title" ref={heading} tabIndex={-1}>{noteTitle(isToday)}</h2>
        <label for="day-note">{noteLabel(isToday)}</label>
        <p id="note-example">For example: poor sleep, illness, or a change of medicine. It's fine to leave this empty.</p>
        {/* autocomplete: the browser never offers or keeps earlier words. Spelling and
            dictation stay as the phone has them (D256). */}
        <textarea
          id="day-note"
          class="note-box"
          ref={box}
          autocomplete="off"
          aria-describedby="note-example"
          value={note.text()}
          onInput={(event) => {
            typed.current = true
            note.typed(event.currentTarget.value)
          }}
        />
        <p class="note-state">
          <span>Saves as you type.</span>
          <span class="answer-saved" aria-hidden="true">{line === 'saved' ? '✓ Saved' : line === 'removed' ? '✓ Note removed' : ''}</span>
        </p>
        {/* Screen readers hear it from this line. The box below is what others see. */}
        <p class="visually-hidden" role="status"><span key={heard.count}>{heard.text}</span></p>
        {problem && (
          <div class="message message-problem note-problem">
            <p aria-hidden="true">{problemWords(problem)}</p>
            {problem.kind === 'changed-elsewhere' && (
              <>
                <p class="kept-words">{problem.words}</p>
                <button type="button" class="wide" onClick={() => guard.answer(() => note.addWords())}>Add them to the note</button>
                <button type="button" class="wide" onClick={() => guard.answer(() => note.dropWords())}>Leave them out</button>
              </>
            )}
            {(problem.kind === 'not-saved' || problem.kind === 'not-removed') && (
              <button type="button" class="wide" onClick={() => guard.answer(() => note.save())}>Try again</button>
            )}
          </div>
        )}
      </div>
      <p class="note-under"><strong>Nobody reads or checks your notes.</strong><br />They stay on this phone and in your backups.</p>
      <button type="button" class="main-button note-done" onClick={() => guard.answer(done)}>Done</button>
    </section>
  )
}

// The box is 5 to 7 lines high, so that "Done" fits on a small phone. Worked out when the
// page opens and when the window or the text changes size.
function fitBox(page: HTMLElement, box: HTMLTextAreaElement) {
  box.style.setProperty('--note-lines', String(MOST_LINES))
  const doneEnds = page.querySelector('.note-done')!.getBoundingClientRect().bottom + window.scrollY
  const lines = linesThatFit(doneEnds, window.innerHeight, parseFloat(getComputedStyle(box).lineHeight))
  box.style.setProperty('--note-lines', String(lines))
}

// While the phone's keyboard is open, the page gets as much room at its end as the keyboard
// covers, and scrolls just enough to bring the whole box above it, and below the two buttons
// at the top if there is room.
function keepAboveKeyboard(page: HTMLElement, box: HTMLTextAreaElement): (() => void) | undefined {
  const visible = window.visualViewport
  if (!visible) return
  const show = () => {
    const isTyping = document.activeElement === box
    const covered = isTyping && visible.scale === 1 ? Math.max(0, document.documentElement.clientHeight - visible.height) : 0
    page.style.setProperty('--keyboard-room', `${covered}px`)
    if (covered === 0) return
    window.scrollBy(0, scrollToShow(box.getBoundingClientRect(), { top: visible.offsetTop, bottom: visible.offsetTop + visible.height - 8 }, topButtonsEnd() + 8))
  }
  visible.addEventListener('resize', show)
  box.addEventListener('focus', show)
  box.addEventListener('blur', show)
  return () => {
    visible.removeEventListener('resize', show)
    box.removeEventListener('focus', show)
    box.removeEventListener('blur', show)
  }
}
