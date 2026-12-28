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
const frame = read('../src/checkin/QuestionFrame.tsx')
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
    expect(onReturn).toContain('const next = comeBack({ today, pastDay, view, pastDaysFrom }, new Date())')
    for (const change of ['setToday(next.today)', 'setPastDay(next.pastDay)', 'setView(next.view)', 'setPastDaysFrom(next.pastDaysFrom)']) {
      expect(onReturn).toContain(change)
    }
    expect(app).toMatch(/useLayoutEffect\(\(\) => \{\s*const onReturn/)
    expect(app).toContain('}, [today, pastDay, view, pastDaysFrom])')
  })

  it('opening one also notes the check-in day it is opened on (D147)', () => {
    expect(app).toMatch(/onOpen=\{\(day\) => \{\s*setToday\(checkInDay\(new Date\(\)\)\)[^\n]*\n\s*setPastDay\(day\)/)
  })

  it('the "Past days" list is read again when the check-in day changes (D147)', () => {
    expect(app).toMatch(/<PastDaysPage\s+key=\{today\.date\}/)
  })

  it('"Back to today" works out today\'s date again', () => {
    expect(app).toMatch(/const backToToday = \(\) => \{\s*setPastDay\(null\)\s*setToday\(checkInDay\(new Date\(\)\)\)/)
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
    // Opening a past day, and "Back to today". Coming back uses comeBack.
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

  it('a past day shows its bar instead of the tab, so the date is there once', () => {
    expect(checkIn).toContain('const dayTop = pastBar || <DayTab label={label} day={dayHeading(date)} />')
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

describe('the pinned bars (D96, D103)', () => {
  it('the bar is on all three past-day screens', () => {
    expect(checkIn).toContain('const pastBar = isPast && <PastBar ')
    // The question and "Done" draw it through dayTop, the list next to its own bar.
    expect(checkIn.match(/\{dayTop\}/g)).toHaveLength(2)
    expect(checkIn.match(/\{pastBar\}/g)).toHaveLength(1)
  })

  it('on the list, both bars are pinned as one block, so they cannot overlap', () => {
    expect(checkIn).toContain('{isPast ? <div class="pinned-bars">{pastBar}{head}</div> : head}')
    expect(css).toMatch(/\n\.pinned-bars \{[^}]*position: sticky; top: 0;[^}]*background: var\(--bg\)/)
    expect(css).toMatch(/\n\.pinned-bars \.past-bar, \.pinned-bars \.list-head \{ position: static; \}/)
  })

  it('the bar sticks to the top with a solid background', () => {
    const bar = css.match(/\n\.past-bar \{([^}]*)\}/)?.[1]
    expect(bar).toMatch(/position: sticky;\s*top: 0;/)
    expect(bar).toMatch(/background: var\(--panel\)/) // pale blue, solid (D186)
  })

  it('new styles use relative text sizes and colour variables only (D75)', () => {
    for (const name of ['day-tab', 'day-word', 'past-bar', 'past-bar-button', 'pinned-bars', 'past-days-link', 'day-status']) {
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

describe('"Past days" on the "All questions" list (D104)', () => {
  const list = checkIn.slice(checkIn.indexOf('if (showList)'), checkIn.indexOf('// ----- "Done"'))
  const LINK = '<button type="button" class="link-button" onClick={() => guard.answer(onPastDays)}>Past days</button>'

  it('is below the last question, for today and past days alike, and uses the tap guard', () => {
    expect(list.split(LINK)).toHaveLength(2)
    expect(list).toMatch(/<\/ol>\s*(\{\/\*[^\n]*\*\/\}\s*)?<p class="past-days-link">\s*<button/)
  })

  it('is not in the header or the pinned bars', () => {
    const header = app.slice(app.indexOf('<header class="top">'), app.indexOf('</header>'))
    const bar = checkIn.slice(checkIn.indexOf('const pastBar'), checkIn.indexOf('function tell'))
    const head = list.slice(list.indexOf('const head'), list.indexOf('return ('))
    for (const part of [header, bar, frame, head]) expect(part).not.toMatch(/Past days|onPastDays/)
  })

  it('closing the past days list goes back to where it was opened from, on the same day', () => {
    expect(app).toMatch(/onPastDays=\{\(\) => \{\s*setPastDaysFrom\(view\)\s*goToTop\('pastdays'\)\s*\}\}/)
    expect(app).toContain('onClose={() => goToTop(pastDaysFrom)}')
  })

  it('the links on the first screen and the "Done" screens stay', () => {
    expect(checkIn.match(/\{pastDaysLink\}/g)).toHaveLength(2)
  })
})
