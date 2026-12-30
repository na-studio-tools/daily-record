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
  it('coming back follows the tested rule, with the place that is showing (D147)', () => {
    const onReturn = app.slice(app.indexOf('const onReturn'), app.indexOf("removeEventListener('visibilitychange', onReturn)"))
    expect(onReturn).toMatch(/const next = comeBack\(place, new Date\(\)\)\s*setPlace\(next\)/)
    expect(app).toMatch(/useLayoutEffect\(\(\) => \{\s*const onReturn/)
    expect(app).toMatch(/removeEventListener\('visibilitychange', onReturn\)\s*\}, \[place\]\)/)
  })

  it('the "Past days" list is read again when the check-in day changes (D147)', () => {
    expect(app).toMatch(/<PastDaysPage\s+key=\{today\.date\}/)
  })

  it('every save goes to the open day', () => {
    for (const save of ['saveRating(db, scope, date,', 'answerAnyBleeding(db, scope.dataset, date,',
      'answerBleedingKind(db, scope.dataset, date,', 'answerPeriodStart(db, scope.dataset, date,']) {
      expect(checkIn).toContain(save)
    }
    expect(checkIn).not.toContain('checkInDate')
  })
})

describe("today's check-in stays open underneath a past day (D194)", () => {
  const [todays, past] = app.split('<CheckIn\n').slice(1).map((part) => part.slice(0, part.indexOf('/>\n        </div>')))

  it('there are two at most, each with one fixed day, which is in its key', () => {
    expect(app.split('<CheckIn\n')).toHaveLength(3)
    expect(todays).toContain('key={`${answerSet}|today|${today.date}`}')
    expect(todays).toContain('date={today.date}\n            isPast={false}')
    expect(todays).toContain('afterMidnightNote={today.afterMidnightNote}')
    expect(past).toContain('key={`${answerSet}|past|${pastDay}`}')
    expect(past).toContain('date={pastDay}\n            isPast={true}')
    expect(past).toContain('afterMidnightNote={null}') // the before-03:00 line is for today only
  })

  it('only one is ever on screen, so one day\'s ratings never show with another day (hard rule 4)', () => {
    expect(app).toContain("const onToday = onCheckIn && pastDay === null")
    expect(app).toMatch(/<div hidden=\{!onToday\}>\s*<CheckIn\s+key=\{`\$\{answerSet\}\|today/)
    expect(app).toMatch(/\{checkIn && pastDay !== null && place\.noteFrom !== 'home' && \(\s*<div hidden=\{!onCheckIn\}>\s*<CheckIn\s+key=\{`\$\{answerSet\}\|past/)
  })

  it('only the one on screen reacts to "All questions"', () => {
    expect(todays).toContain("showList={onToday && view === 'list'}\n            onScreen={onToday}")
    expect(past).toContain("showList={view === 'list'}\n            onScreen={onCheckIn}")
  })

  it('only the one on screen sets the room for the bottom bar, or takes it away', () => {
    expect(checkIn).toMatch(/<BottomBar\s+screenKey=\{currentKey\}\s+isShown=\{onScreen\}/)
    expect(frame).toContain('useLayoutEffect(() => (isShown ? keepClearOfBar(bar.current!) : undefined), [screenKey, isShown])')
    expect(frame).toContain('if (roomFor !== bar || bar.offsetHeight === 0) return')
    expect(frame).toMatch(/if \(roomFor !== bar\) return\s*roomFor = null\s*page\.style\.removeProperty\('--bar-room'\)/)
    expect(app + checkIn).not.toContain('--bar-room')
  })

  it('only the one on screen tells screen readers anything', () => {
    expect(checkIn).toContain('const cannotBeHeard = behindMenu || !onScreen')
    expect(checkIn).toMatch(/function tell\(text: string\) \{\s*if \(isUnheard\.current\) \{\s*untold\.current = text\s*return/)
    expect(checkIn.match(/setHeard\(/g)).toHaveLength(1)
  })

  it('only the one on screen takes the focus', () => {
    // The list's heading: showList is never true for a hidden one. The tab: only when on screen.
    expect(checkIn).toContain('if (!goesToTab.current || !onScreen || !loaded')
    expect([...checkIn.matchAll(/(\w+)\.current!?\??\.focus\(/g)].map((m) => m[1])).toEqual(['listHeading', 'tab', 'noteButton'])
  })

  it('a new check-in day, a restore, and loading or unloading a question file replace both', () => {
    // The day: today's has it in its key, and coming back closes the past one (comingBack.test.ts).
    expect(app).toContain('const answerSet = scope ? `${scope.dataset}|${scope.instrumentId}|${replaced}` : \'\'')
    expect(app).toMatch(/const replaceCheckIns = \(\) => \{\s*samePlace\.forgetAll\(\)\s*setPlace\(\(p\) => answersReplaced\(p, new Date\(\)\)\)\s*setReplaced\(\(n\) => n \+ 1\)/)
    expect(app).toMatch(/onChanged=\{\(loaded\) => \{\s*replaceCheckIns\(\)/)
    expect(app).toMatch(/onRestored=\{\(\) => \{\s*notes\.restored\(\)\s*replaceCheckIns\(\)/)
  })

  it('Home knows about today\'s saves only from today\'s check-in', () => {
    expect(todays).toContain('onSaves={(saving, failed) => setTodaySaves({ saving, failed })}')
    expect(todays).toContain('controls={todayControls}')
    expect(past).not.toMatch(/onSaves|controls/)
    expect(checkIn).toContain('useLayoutEffect(() => onSaves?.(saving, hasFailed), [saves, saving, hasFailed])')
  })
})

describe('the check-in day (D147)', () => {
  it('is kept as text, never as a moment to work out again', () => {
    expect(app).toContain('const [place, setPlace] = useState<Place>(() => appOpened(new Date()))')
    expect(app).not.toMatch(/checkInDate|checkInDay\(|useState\([^\n]*=> new Date\(\)\)/)
  })

  it('the 0.4 second guard restarts when the before-03:00 line or the tab changes, because the buttons may move', () => {
    expect(checkIn).toContain('[guard, currentKey, showList, onScreen, loaded, afterMidnightNote, label])')
  })
})

describe('the day at the top of the check-in (D186, D187)', () => {
  it('the tab follows the tested rule, only when a screen opens or on coming back, never on a tap', () => {
    expect(checkIn).toContain('useMemo(() => dayLabel(date, new Date()), [date, currentKey, showList, onScreen, visit])')
    expect(app).toContain('visit: today,') // set again on every return to the app
  })

  it('a past day has the same tab, with "Past day" before the date (D189)', () => {
    expect(checkIn).toContain("const tabLabel = isPast ? 'Past day' : label")
    // On the question, and on "Done" in the greeting. "All questions" has the date in its heading.
    expect(checkIn).toContain('<DayTab label={tabLabel} day={dayHeading(date)} tab={tab} />')
    expect(checkIn).toMatch(/<GreetingPanel\s+label=\{tabLabel\}\s+day=\{dayHeading\(date\)\}/)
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
    expect(app).toContain('onPastDays: toPastDays,')
  })

  it('closing the list goes back to where it was opened from, by the tested rule (comingBack.test.ts)', () => {
    expect(app).toMatch(/const closeList = \(\) => \{\s*move\(\(p\) => goBack\(p, new Date\(\)\)\)/)
    expect(app).toMatch(/onOpen=\{openDay\}\s*onClose=\{closeList\}/)
    expect(app).toContain('onCloseList: closeList,')
  })

  it('the past-day bar, "Back to today" and the links at the bottom of the page are gone', () => {
    const screens = app + checkIn + read('../src/checkin/QuestionFrame.tsx') + css
    expect(screens).not.toMatch(/Back to today<|PastBar|past-bar|pinned-bars|page-foot|>Setup</)
  })
})
