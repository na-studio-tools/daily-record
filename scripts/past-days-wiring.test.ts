// D96, D103: how past days are wired into the screens. The rules themselves
// are tested in src/checkin/pastDays.test.ts and flow.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like the other wiring tests.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const checkIn = read('../src/checkin/CheckIn.tsx')
const page = read('../src/checkin/PastDaysPage.tsx')
const css = read('../src/index.css')

describe('the open past day (D96)', () => {
  it('comes before today\'s date, and each day gets its own fresh check-in', () => {
    expect(app).toContain('const date = pastDay ?? today.date')
    expect(app).toMatch(/key=\{`[^`]*\$\{pastDay \? 'past' : 'today'\}\|\$\{date\}/)
  })

  it('is changed only by opening a day, going back to today, or coming back to the app', () => {
    expect(app.match(/setPastDay\(/g)).toHaveLength(3)
  })

  it('coming back follows the tested rule, with the screen that is showing (D147)', () => {
    const onReturn = app.slice(app.indexOf('const onReturn'), app.indexOf("removeEventListener('visibilitychange'"))
    expect(onReturn).toContain('const next = comeBack({ today, pastDay, view, pastDaysFrom, menuOpen }, new Date())')
    for (const change of ['setToday(next.today)', 'setPastDay(next.pastDay)', 'setView(next.view)', 'setPastDaysFrom(next.pastDaysFrom)', 'setMenuOpen(next.menuOpen)']) {
      expect(onReturn).toContain(change)
    }
    expect(app).toMatch(/useLayoutEffect\(\(\) => \{\s*const onReturn/)
    expect(app).toContain('}, [today, pastDay, view, pastDaysFrom, menuOpen])')
  })

  it('opening one also notes the check-in day it is opened on (D147)', () => {
    expect(app).toMatch(/onOpen=\{\(day\) => \{\s*setToday\(checkInDay\(new Date\(\)\)\)[^\n]*\n\s*setPastDay\(day\)/)
  })

  it('the "Past days" list is read again when the check-in day changes (D147)', () => {
    expect(app).toMatch(/<PastDaysPage\s+key=\{today\.date\}/)
  })

  it('"Home" works out today\'s date again', () => {
    expect(app).toMatch(/const backToToday = \(\) => \{\s*setPastDay\(null\)\s*setToday\(checkInDay\(new Date\(\)\)\)/)
    expect(app).toMatch(/if \(item === 'home'\) \{\s*backToToday\(\)\s*goToTop\('checkin'\)/)
  })

  it('a different question file, or a restored backup, goes back to today', () => {
    expect(app).toMatch(/onChanged=\{\(loaded\) => \{\s*leavePastDay\(\)/)
    expect(app).toMatch(/onRestored=\{\(\) => \{\s*leavePastDay\(\)/)
  })

  it('every save goes to the open day', () => {
    for (const save of ['saveRating(db, scope, date,', 'answerAnyBleeding(db, scope.dataset, date,',
      'answerBleedingKind(db, scope.dataset, date,', 'answerPeriodStart(db, scope.dataset, date,']) {
      expect(checkIn).toContain(save)
    }
    expect(checkIn).not.toContain('checkInDate')
  })

  it('the before-03:00 line is for today only', () => {
    expect(app).toContain('afterMidnightNote={pastDay === null ? today.afterMidnightNote : null}')
  })
})

describe('the check-in day (D147)', () => {
  it('is kept as text from checkInDay, never as a moment to work out again', () => {
    expect(app).toContain('const [today, setToday] = useState(() => checkInDay(new Date()))')
    // Opening a past day, and "Home". Coming back uses comeBack.
    expect(app.match(/setToday\(/g)).toHaveLength(3)
    expect(app.match(/setToday\(checkInDay\(new Date\(\)\)\)/g)).toHaveLength(2)
    expect(app).not.toMatch(/checkInDate|useState\([^\n]*=> new Date\(\)\)/)
  })

  it('is worked out again on every return to the app, the before-03:00 line included', () => {
    const onReturn = app.slice(app.indexOf('const onReturn'), app.indexOf("removeEventListener('visibilitychange'"))
    // Before the "same day" check, so the line is refreshed on the same day too.
    expect(onReturn).toMatch(/\n      setToday\(next\.today\)\n      if \(next\.today\.date === today\.date\) return\n/)
  })

  it('the 0.4 second guard restarts when the before-03:00 line or the tab changes, because the buttons may move', () => {
    expect(checkIn).toContain('[guard, currentKey, showList, onScreen, loaded, afterMidnightNote, label])')
  })
})

describe('the day at the top of the check-in (D186, D187)', () => {
  it('the tab follows the tested rule, only when a screen opens or on coming back, never on a tap', () => {
    expect(checkIn).toContain('useMemo(() => dayLabel(date, new Date()), [date, currentKey, showList, onScreen, visit])')
    expect(app).toContain('visit={today}') // set again on every return to the app
  })

  it('a past day has the same tab, with "Past day" before the date (D189)', () => {
    expect(checkIn).toContain("const dayTab = <DayTab label={isPast ? 'Past day' : label} day={dayHeading(date)} />")
    // On the question and on "Done". "All questions" has the date in its heading.
    expect(checkIn.match(/\{dayTab\}/g)).toHaveLength(2)
    expect(checkIn.match(/<DayTab /g)).toHaveLength(1)
    expect(app).not.toContain('dayHeading')
  })
})

describe('the first-screen note (D103)', () => {
  it('is chosen only when the day opens, so an answer never changes it', () => {
    expect(checkIn.match(/setOpeningNote\(/g)).toHaveLength(1)
    const opening = checkIn.slice(checkIn.indexOf('// On opening'), checkIn.indexOf('[db, scope, date, questionnaire])'))
    expect(opening).toContain("setOpeningNote(status === 'Not recorded' ? RECALL_NOTE : SAVES_NOTE)")
  })
})

describe('the look', () => {
  it('new styles use relative text sizes and colour variables only (D75)', () => {
    for (const name of ['day-tab', 'day-word', 'past-days-link', 'day-status']) {
      const body = css.match(new RegExp(`\\n\\.${name} \\{([^}]*)\\}`))?.[1]
      expect(body, name).toBeDefined()
      for (const size of body!.match(/font-size:[^;]*/g) ?? []) expect(size, name).toMatch(/^font-size:\s*[\d.]+r?em$/)
      expect(body, name).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
    }
  })
})

describe('the list of past days', () => {
  it('a day opens only through the tap guard and the last check', () => {
    expect(page).toContain('onClick={() => guard.answer(() => open(day.date))}')
    expect(page).toContain('canOpenPastDay(days, date, checkInDate(new Date()))) onOpen(date)')
    expect(page.match(/onOpen\(/g)).toHaveLength(1)
  })

  it('shows the date and the status, the same style for every status', () => {
    expect(page).toContain('<span class="list-title">{dayHeading(day.date)}</span>')
    expect(page).toContain('<span class="day-status">{day.status}</span>')
  })
})

describe('ways to the list (D189)', () => {
  it('besides the menu, only the link on "Done" of a past day, which uses the tap guard', () => {
    expect(checkIn.match(/Past days</g)).toHaveLength(1)
    const done = checkIn.slice(checkIn.indexOf('// ----- "Done"'), checkIn.indexOf('// ----- One question'))
    expect(done).toMatch(/\{isPast && \(\s*<p class="past-days-link">\s*<button type="button" class="link-button" onClick=\{\(\) => guard\.answer\(onPastDays\)\}>Past days<\/button>/)
    expect(app).toContain('onPastDays={openPastDays}')
  })

  it('closing the list goes back to where it was opened from, never to the list itself', () => {
    expect(app).toMatch(/const openPastDays = \(\) => \{[^}]*if \(view !== 'pastdays'\) setPastDaysFrom\(view\)\s*goToTop\('pastdays'\)\s*\}/)
    expect(app).toContain('onClose={() => goToTop(pastDaysFrom)}')
  })

  it('the past-day bar, "Back to today" and the links at the bottom of the page are gone', () => {
    const screens = app + checkIn + read('../src/checkin/QuestionFrame.tsx') + css
    expect(screens).not.toMatch(/Back to today<|PastBar|past-bar|pinned-bars|page-foot|>Setup</)
  })
})
