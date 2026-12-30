// D190, D193, D194: how Home is wired. Its rules are tested in src/home/ and in
// src/checkin/comingBack.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this checks
// the code itself, like the other wiring tests.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { wrongTextSizes } from './css-rules.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const home = read('../src/home/HomePage.tsx')
const greeting = read('../src/Greeting.tsx')
const css = read('../src/index.css')

describe('reading what Home shows', () => {
  it('happens once for everything, after any save in progress, and is watched (D147)', () => {
    expect(home.match(/\bloadHome\(/g)).toHaveLength(1)
    expect(home).toMatch(/isReading\.current = true\s*if \(saving\) return/)
    expect(home).toContain('const stopWatching = watch(reading)')
    expect(home).toContain('() => current && onCannotRead(),')
    expect(home).toContain('}, [db, questionnaire, scope, today, saving, saveFailed, failedDays.join(), unsavedNote?.date, unsavedNote?.kind])')
  })

  it('shows only "Loading…" until then, so nothing appears or moves afterwards (D193)', () => {
    expect(home).toContain('if (!shown) return <p class="loading">Loading…</p>')
    expect(home.match(/useState</g)).toHaveLength(1) // everything it shows changes together
  })
})

describe('taps on Home (D193, D194)', () => {
  it('are ignored while it reads, and for 0.4 seconds after it appears or changes', () => {
    expect(home).toMatch(/if \(!isReading\.current && guard\.answer\(\(\) => \{\}\)\) return\s*event\.preventDefault\(\)\s*event\.stopPropagation\(\)/)
    expect(home).toContain('<section class="screen" onClickCapture={ignoreEarlyTaps}>')
    expect(home).toMatch(/if \(shown\) guard\.screenOpened\(\)\s*\}, \[guard, shown\]\)/)
  })

  it('"Get help now" and the menu are outside that part, so they are never blocked by it', () => {
    expect(home).not.toMatch(/help-button|MenuButton/)
  })
})

it('"Start", "Carry on" and "Change an answer" lead where the tested rules say', () => {
  expect(home).toContain("onButton={words.button.goesTo === 'list' ? props.onChangeAnswer : props.onQuestions}")
  expect(app).toMatch(/onQuestions=\{\(\) => \{\s*pageGuard\.screenOpened\(\)\s*hasMoved\.current = true\s*setPlace\(openToday\)\s*todayControls\.current\?\.carryOn\(\)/)
})

it('keyboards and screen readers go to its greeting when it opens, but not when the app starts', () => {
  expect(home).toMatch(/if \(isShown && takesFocus\) heading\.current\?\.focus\(\{ preventScroll: true \}\)\s*\}, \[isShown\]\)/)
  expect(app).toContain('takesFocus={hasMoved.current}')
  expect(app).toContain('const hasMoved = useRef(false)')
})

it('Home never handles a rating (hard rule 4)', () => {
  expect(home + read('../src/home/loadHome.ts')).not.toMatch(/ratings|getRating|loadDayAnswers/)
})

describe('the greeting panel', () => {
  it('is the same on Home and "Done", and its words come from the tested rules', () => {
    expect(home).toContain('const words = homeGreeting({')
    expect(read('../src/checkin/CheckIn.tsx')).toContain("words={doneGreeting(done, isPast, isToday)}")
  })

  it('the drawings are hidden from screen readers, and use named colours', () => {
    expect(greeting.match(/<svg/g)).toHaveLength(1)
    expect(greeting).toContain('<svg class="drawing" viewBox="0 0 80 80" aria-hidden="true">')
    expect(greeting).not.toMatch(/fill="|stroke="/)
  })

  it('handwritten lines never wrap, and never get smaller than 26px (40px for the large ones)', () => {
    const smallest = (name: string) => Number(css.match(new RegExp(`\\n\\.${name} \\{[^}]*font-size: clamp\\(([\\d.]+)px`))![1])
    expect(smallest('handwritten')).toBeCloseTo(26, 1)
    expect(smallest('greeting-wide')).toBeCloseTo(40, 1)
    for (const name of ['handwritten', 'greeting']) expect(css).toMatch(new RegExp(`\\n\\.${name} \\{[^}]*white-space: nowrap`))
  })
})

describe('the calendar (D190, D193)', () => {
  const calendar = read('../src/home/Calendar.tsx')

  it('only a past day is a button; it opens through the tap guard and the last check (D96)', () => {
    expect(calendar).toMatch(/if \(day\.kind !== 'past'\) return <span /)
    expect(calendar).toContain('onClick={() => guard.answer(() => open(chosenDay.date))}>Open</button>')
    expect(calendar).toContain('if (canOpenPastDay(record.days, day, record.today)) onOpen(day)')
    expect(calendar.match(/onOpen\(/g)).toHaveLength(1)
    expect(calendar).toContain('useLayoutEffect(() => guard.screenOpened(), [guard, chosen])')
  })

  it('screen readers hear each date, "today" and the status, and the day that was tapped', () => {
    expect(calendar).toContain("[dayHeading(day.date), day.kind === 'today' && 'today', day.status?.toLowerCase()]")
    expect(calendar).toMatch(/<div role="status">\s*\{chosenDay && \(/)
  })

  it('the key and the day that was tapped share a space that keeps its height', () => {
    expect(css).toMatch(/\.calendar-foot \{ display: grid;[^}]*min-height: 64px;/)
    // With larger text they need more than that: the longest day is always there, unseen.
    expect(css).toMatch(/\.calendar-foot > \* \{ grid-area: 1 \/ 1;/)
    expect(css).toMatch(/\.foot-unseen \{ visibility: hidden;/)
  })

  it('Week or Month is kept while the app is open, and never stored', () => {
    expect(app).toContain("useState<CalendarTab>('month')")
    expect(calendar + home).not.toMatch(/localStorage|sessionStorage|\.put\(/)
  })

  it('new styles use relative text sizes and named colours only (D75)', () => {
    const part = css.slice(css.indexOf('/* ----- Calendar'), css.indexOf('.link-button {'))
    expect(wrongTextSizes(part)).toEqual([])
    expect(part).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
  })
})

it('the greeting comes first, and the blocks follow in the order the person chose, by the tested rules (D190, D196)', () => {
  expect(home).toMatch(/<GreetingPanel[\s\S]*<div class="home-sheet">[\s\S]*\{homeRows\(shown\.layout, \(block\) => blocks\[block\] !== null\)\.map\(/)
  expect(home).toContain('lastSevenDays: shown.lastSevenDays && <LastSevenDays ')
  expect(home).toContain('lastBackup: shown.lastBackup && <LastBackup ')
  for (const block of ['Calendar', 'LastSevenDays', 'LastBackup']) expect(home.match(new RegExp(`<${block}\\b`, 'g')), block).toHaveLength(1)
  expect(app).toContain("onBackUp={() => openScreen((p) => openPage(p, 'backup'))}")
})

describe('the box about a past day whose answer was not saved (D195, D253)', () => {
  const blocks = read('../src/home/Blocks.tsx')
  const checkIn = read('../src/checkin/CheckIn.tsx')

  it('comes straight below the greeting, outside the blocks of Customise, and takes the place of the other two only while it shows', () => {
    expect(home).toMatch(/<div class="home-sheet">\s*\{\/\*[^*]*\*\/\}\s*\{shown\.dayToCheck \? <DayNotSaved day=\{shown\.dayToCheck\} onOpen=\{props\.onOpenDay\} \/>\s*: shown\.unsavedNote \? <NoteNotSaved [^\n]* \/>\s*: shown\.reminderDue \?/)
    expect(home).toContain('dayToCheck: dayToCheck(failedDays, record.calendar.days, today.date), unsavedNote,')
    expect(app).toContain('failedDays={daySaves.failedDays(answerSet, today.date)}')
  })

  it('the greeting knows about the box from the same reading, and only when it really shows (D254)', () => {
    expect(home).toMatch(/const words = homeGreeting\(\{[^}]*notSavedBox: shown\.dayToCheck !== null \|\| shown\.unsavedNote !== null,[^}]*\}\)/)
    expect(home.match(/notSavedBox/g)).toHaveLength(1)
    expect(read('../src/checkin/CheckIn.tsx') + greeting).not.toContain('notSavedBox') // "Done" doesn't change
  })

  it('Home waits for a past day\'s save too, and is drawn again when one ends, also after its day closed', () => {
    expect(app).toContain('saving={todaySaves.saving || daySaves.isSavingPastDay(answerSet, today.date) || notes.isRunning()}')
    expect(app).toContain('onSaveEnded: () => saveEnded((n) => n + 1),')
    expect(checkIn).toMatch(/ended: \(worked\) => \{\s*if \(worked\) saves\.worked\(mine\)\s*else saves\.failed\(mine\)\s*onSaveEnded\(\)\s*\}/)
  })

  it('each check-in has the notes of its own day and set (D6)', () => {
    expect(app).toMatch(/saves=\{daySaves\.of\(answerSet, today\.date\)\}\s*note=\{notes\.of\(scope\.dataset, today\.date\)\}\s*date=\{today\.date\}/)
    expect(app).toMatch(/saves=\{daySaves\.of\(answerSet, pastDay\)\}\s*note=\{notes\.of\(scope\.dataset, pastDay\)\}\s*date=\{pastDay\}/)
    expect(app.match(/daySaves\.of\(/g)).toHaveLength(2)
    expect(checkIn).not.toContain('createSaveState')
  })

  it('a day with such an answer opens at that question, and not on its list', () => {
    expect(checkIn).toContain("const opensAt = carryOnKey(steps, loaded, '', toCheck)")
    expect(checkIn).toMatch(/setCurrentKey\(opensAt\)\s*if \(isPast\) \{\s*saves\.opened\(opensAt\)/)
    expect(checkIn).toContain("if (status === 'All answered' && toCheck.length === 0) onOpenedAnswered()")
    expect(checkIn).toContain('saves.begin(key, update.bleeding.anyBleeding === false)')
  })

  it('names the day only, has one outlined button, and uses the style for problems', () => {
    const box = blocks.slice(blocks.indexOf('export function DayNotSaved'), blocks.indexOf('// D255'))
    expect(box).toContain('<div class="message message-problem day-not-saved" role="note">')
    expect(box).toContain('<p>{dayNotSaved(day)}</p>')
    expect(box).toContain('<button type="button" class="wide" onClick={() => onOpen(day)}>Open that day</button>')
    expect(box.match(/<button/g)).toHaveLength(1)
  })
})
