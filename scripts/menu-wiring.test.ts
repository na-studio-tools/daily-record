// D160, D189: the menu. What a closed and an open menu do on a real screen was
// checked in a browser; these tests keep the rules in the code.
//
// There is no screen-testing set-up (it would need a new package), so this
// checks the code itself, like the other wiring tests.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { wrongTextSizes } from './css-rules.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const app = read('../src/app.tsx')
const menu = read('../src/Menu.tsx')
const checkIn = read('../src/checkin/CheckIn.tsx')
const css = read('../src/index.css')

describe('where the menu is', () => {
  it('on every screen but "Get help now", and only while the database can be used (D88)', () => {
    expect(app).toContain("{ready && view !== 'help' && <MenuButton button={menuButton} onOpen={() => setPlace((p) => ({ ...p, menuOpen: true }))} />}")
    expect(app).toContain("const showsMenu = menuOpen && status.kind === 'ready' && view !== 'help'")
    expect(app).toMatch(/\{showsMenu && \(\s*<Menu\s/)
    expect(app.match(/<Menu\b/g)).toHaveLength(1)
  })

  it('has the seven items, in order, with their words', () => {
    const items = [...menu.matchAll(/goesTo: '(\w+)', title: '([^']*)', line: ('[^']*'|"[^"]*")/g)].map((m) => [m[1], m[2], m[3].slice(1, -1)])
    expect(items).toEqual([
      ['home', 'Home', 'Today and your calendar'],
      ['pastdays', 'Past days', 'Every day as a list'],
      ['backup', 'Back up and export', 'Save, restore or make a spreadsheet'],
      ['dailyreminder', 'Daily reminder', "Add it to your phone's calendar"],
      ['customise', 'Customise', "Look and feel, and what's on Home"],
      ['setup', 'Question file', 'Load the questionnaire'],
      ['about', 'About this app', 'Why it was made, and the version'],
    ])
  })

  it('each leads to its page, from the top of the page, and closes the menu', () => {
    // Closing the menu, and where each page goes back to, are tested in comingBack.test.ts.
    expect(app).toMatch(/const chooseFromMenu = \(item: MenuItem\) => \{\s*if \(item === 'home'\) toHome\(\)\s*else if \(isUnderneath\(view\)\) toPageAndBack\(item, 'underneath'\)\s*else toPage\(item\)/)
    expect(app).toContain('const toHome = () => move((p) => goHome(p, new Date()))')
    expect(app).toContain('const toPage = (page: Page) => move((p) => openPage(p, page))')
    expect(app).toMatch(/const move = [^{]*\{\s*samePlace\.stopWaiting\(\)[^\n]*\n[^\n]*samePlace\.forget\('underneath'\)[^\n]*\n\s*hasMoved\.current = true\s*setPlace\(change\)\s*window\.scrollTo\(0, 0\)\s*\}/)
    for (const view of ['setup', 'backup', 'dailyreminder', 'customise', 'about']) expect(app).toContain(`{ready && view === '${view}' && `)
    expect(read('../src/SetupPage.tsx')).toContain('Question file</h2>')
  })
})

describe('while it is open', () => {
  it('is the browser\'s own modal dialog, named "Menu", so nothing behind it can be reached', () => {
    expect(menu).toContain('<dialog class="menu" ref={dialog} aria-label="Menu" tabIndex={-1} onClose={onClose}>')
    expect(menu.match(/\.showModal\(\)/g)).toHaveLength(1)
    expect(menu).toContain('menu.focus({ preventScroll: true })')
    expect(css).toContain('html:has(.menu[open]) { overflow: hidden; }')
  })

  it('moving through it with a keyboard never scrolls the page behind it', () => {
    expect(read('../src/checkin/QuestionFrame.tsx')).toMatch(/item\.closest\('dialog'\)[^\n]*\) return/)
  })

  it('×, the area beside it and the items ignore taps for 0.4 seconds, "Get help now" never does (D52)', () => {
    expect([...menu.matchAll(/onClick=\{(.*?)\}(?: \/)?>/g)].map((m) => m[1])).toEqual([
      'onOpen', // the three lines
      '() => guard.answer(onClose)', // beside the menu
      '() => guard.answer(onClose)', // ×
      '() => isSliding() || onHelp()', // it moves under the finger only during the 0.22 second slide
      '() => guard.answer(() => onChoose(item.goesTo))',
    ])
    expect(menu.match(/guard\.screenOpened\(\)/g)).toHaveLength(1)
    expect(menu).toContain('const isSliding = () => panel.current!.getAnimations().length > 0')
  })

  it('never touches the check-in underneath, so no save is interrupted', () => {
    expect(app).toContain('<div hidden={!onToday}>')
    expect(app).toContain("const onCheckIn = ready !== null && (view === 'checkin' || view === 'list')")
    const keys = [...app.matchAll(/<CheckIn\s+key=\{([^\n]*)\}\n/g)].map((m) => m[1])
    expect(keys).toHaveLength(2)
    expect(keys.join()).not.toMatch(/menu/i)
    expect(menu).not.toMatch(/appWriteGate|openDay/)
  })

  it('what screen readers should hear about a save is kept until it closes', () => {
    expect(app).toContain('behindMenu: showsMenu,')
    expect(checkIn).toMatch(/if \(isUnheard\.current\) \{\s*untold\.current = text\s*return\s*\}/)
    expect(checkIn).toMatch(/if \(cannotBeHeard \|\| untold\.current === null\) return[\s\S]{0,90}tell\(text\)\s*\}, \[cannotBeHeard\]\)/)
  })
})

describe('after it closes, however it closes', () => {
  const closed = app.slice(app.indexOf('if (!showsMenu) return'), app.indexOf('}, [pageGuard, showsMenu])'))

  it('the page is free again, and the focus is back on the three lines', () => {
    expect(menu).toMatch(/return \(\) => \{\s*window\.removeEventListener\('resize', place\)\s*stopFollowing\(\)\s*menu\.close\(\)\s*\}/)
    expect(closed).toMatch(/return \(\) => \{\s*pageGuard\.screenOpened\(\)\s*menuButton\.current\?\.focus\(\{ preventScroll: true \}\)/)
  })

  it('the whole page ignores taps for 0.4 seconds, except "Get help now" and the help page', () => {
    expect(app).toContain(' onClickCapture={ignoreEarlyTaps}>') // on <main>, before any button hears of the tap
    const ignore = app.slice(app.indexOf('const ignoreEarlyTaps'), app.indexOf('// Every way of leaving'))
    expect(ignore).toMatch(/closest\('\.help-button, \.help'\)\) return\s*if \(pageGuard\.answer\(\(\) => \{\}\)\) return\s*event\.preventDefault\(\)\s*event\.stopPropagation\(\)/)
  })

  it('the same after a tap that opens another screen from Home, a page\'s "Back", or a day in "Past days" (D194), or "Look and feel" (D199)', () => {
    const starts = [...app.matchAll(/\n( *)([^\n]*)\n *pageGuard\.screenOpened\(\)/g)].map((m) => m[2])
    expect(starts).toEqual(['return () => {', 'const back = () => {', 'const openScreen = (change: (place: Place) => Place) => {', 'onQuestions={() => {'])
    expect(app.match(/onClose=\{back\}/g)).toHaveLength(7) // help, "Question file", "Back up and export", "Daily reminder", "Customise", "Look and feel", "About this app"
    expect(app).toContain('const openDay = (day: string) => openScreen((p) => openPastDay(p, day, new Date()))')
    expect(app).toContain('onOpen={openDay}') // "Past days"
    expect(app).toContain("onLook={() => openScreen((p) => openPage(p, 'look'))}")
    expect(app).toContain('onChangeAnswer={() => openScreen(changeAnAnswer)}')
    // Not when only the question changes.
    expect(checkIn).not.toContain('pageGuard')
  })

  it('the page that opens moves keyboards and screen readers to its heading', () => {
    for (const page of ['SetupPage', 'DailyReminderPage', 'CustomisePage', 'look/LookPage', 'AboutPage', 'HelpPage', 'export/BackupPage', 'checkin/PastDaysPage']) {
      const code = read(`../src/${page}.tsx`)
      expect(code, page).toContain('<h2 ref={heading} tabIndex={-1}>')
      expect(code, page).toContain('useEffect(() => heading.current?.focus({ preventScroll: true }), [])')
    }
  })
})

it('the slide is short, and there is none if the phone asks for less motion', () => {
  expect(css).toMatch(/\.menu-panel \{[^}]*animation: menu-in 0\.22s/)
  expect(css).toContain('@media (prefers-reduced-motion: reduce) { .menu-panel { animation: none; } }')
})

it('new styles use relative text sizes and named colours only (D75)', () => {
  const part = css.slice(css.indexOf('/* ----- Menu (Menu.tsx)'), css.indexOf('/* ----- Question frame'))
  expect(wrongTextSizes(part)).toEqual([])
  expect(part).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
})
