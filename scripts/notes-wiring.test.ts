// D255, D256: how the day's note is wired into the screens. Its rules are tested in
// src/notes/, src/storage/notes.test.ts and src/checkin/comingBack.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this checks the code
// itself, like the other wiring tests. How it looks was measured in a browser.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const src = fileURLToPath(new URL('../src', import.meta.url))
const read = (path: string) => readFileSync(join(src, path), 'utf8')
const app = read('app.tsx')
const checkIn = read('checkin/CheckIn.tsx')
const page = read('notes/NotePage.tsx')
const home = read('home/HomePage.tsx')
const css = read('index.css')
const code = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((path) => /\.tsx?$/.test(path) && !path.includes('.test.'))

describe('the page', () => {
  it('has the approved words', () => {
    const text = page.replace(/\s+/g, ' ')
    for (const words of [
      "For example: poor sleep, illness, or a change of medicine. It's fine to leave this empty.",
      'Saves as you type.', '✓ Saved', '✓ Note removed', 'Try again', 'Add them to the note', 'Leave them out', '>Done</button>',
      '<strong>Nobody reads or checks your notes.</strong><br />They stay on this phone and in your backups.',
    ]) expect(text).toContain(words)
  })

  it('the browser never offers earlier words; spelling and dictation stay as the phone has them (D256)', () => {
    const box = page.slice(page.indexOf('<textarea'), page.indexOf('/>', page.indexOf('<textarea')))
    expect(box).toContain('autocomplete="off"')
    expect(box).not.toMatch(/spellcheck|autocorrect|autocapitalize|writingsuggestions|maxlength|autofocus|placeholder/i)
  })

  it('"✓ Saved" comes only from the tested rule', () => {
    expect(page.match(/✓ Saved/g)).toHaveLength(1)
    expect(page).toContain("{line === 'saved' ? '✓ Saved' : line === 'removed' ? '✓ Note removed' : ''}")
    expect(page).toContain('const line = note.line()')
  })

  it('saves however it closes, and shows nothing before the note has been read', () => {
    expect(page).toMatch(/return \(\) => \{\s*current = false\s*(\/\/[^\n]*\s*)*note\.leave\(\)\s*\}\s*\}, \[note\]\)/)
    expect(page).toContain('if (!isRead) return <p class="loading">Loading…</p>')
    expect(page).toContain('note.read().then(() => current && setIsRead(true), () => current && onCannotRead())')
  })

  it('"Done" waits for the save, and stays open the first time if there is a problem', () => {
    expect(page).toMatch(/note\.save\(\)\s*await note\.settled\(\)/)
    expect(page).toMatch(/if \(note\.problem\(\) && !wasTold\.current\) \{\s*wasTold\.current = true/)
    expect(page.match(/\bonDone\(\)/g)).toHaveLength(1)
  })

  it('every button on it ignores taps for 0.4 seconds after a message appears or goes, because it moves', () => {
    expect(page).toContain('useLayoutEffect(() => guard.screenOpened(), [guard, isRead, kind])')
    const taps = page.split('\n').filter((line) => line.includes('onClick='))
    expect(taps).toHaveLength(4)
    for (const line of taps) expect(line).toContain('onClick={() => guard.answer(')
  })

  it('has "Get help now" above it like every other screen, and never uses a form', () => {
    expect(page).not.toMatch(/help|<form/i)
    expect(app).toMatch(/\{view !== 'help' && \(\s*<button type="button" class="top-button help-button"/)
  })

  it('its box is marked in the same way whenever it is in use, never by an outline that comes later', () => {
    expect(css).toContain('.note-box:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }')
    const size = css.match(/\n\.note-box \{([^}]*)\}/)![1]
    expect(size).toContain('font: inherit;') // 18px: under 16px an iPhone zooms in
  })
})

describe('in the app', () => {
  it('there is one place for all notes, and every note goes to the open day and the set in use (D6)', () => {
    expect(app.match(/createAppNotes\(/g)).toHaveLength(1)
    expect([...app.matchAll(/notes\.of\(([^)]*)\)/g)].map((m) => m[1])).toEqual([
      'scope.dataset, pastDay ?? today.date', 'scope.dataset, today.date', 'scope.dataset, pastDay',
    ])
    expect(app).toContain('notes.problems(scope.dataset)[0]')
  })

  it('leaving the app saves them, and so does every way of moving to another version, before the gate closes', () => {
    expect(app).toContain("if (document.visibilityState === 'hidden') notes.saveAll()")
    expect(app).toMatch(/notes\.saveAll\(\)[^\n]*\s*moveToNewVersion\(/)
    expect(app).toMatch(/notes\.saveAll\(\)\s*void appWriteGate\.close\(\)\s*holdNotes\(\)/)
  })

  it('the words are kept over a reload only where the app has to reload (D256)', () => {
    expect(app.match(/notes\.hold\(\)/g)).toHaveLength(1)
    const uses = app.split('\n').filter((line) => /holdNotes\(\)/.test(line) && !line.includes('const holdNotes')).map((line) => line.trim())
    expect(uses).toEqual(["reload: () => (holdNotes() ? window.location.reload() : setStatus({ kind: 'lost' })),", 'holdNotes()', 'holdNotes()'])
    expect(app).toMatch(/terminated: \(\) => \{\s*appWriteGate\.close\(\)\s*holdNotes\(\)/)
    // Nowhere else in the app is anything put in the browser's other storage.
    const others = code.filter((path) => /sessionStorage|localStorage/.test(read(path)))
    expect(others.sort()).toEqual(['app.tsx', 'devHandTest.ts'])
    expect(read('notes/rescue.ts').match(/\.setItem\(/g)).toHaveLength(1)
  })

  it('and taken after it, before the first screen shows', () => {
    expect(app).toMatch(/openedDb\.current = db\s*(\/\/[^\n]*\s*)*notes\.takeHeld\(\)\s*\/\/[^\n]*\n\s*setStatus\(/)
  })

  it('a restore drops it, and forgets the old notes', () => {
    expect(app).toMatch(/onRestored=\{\(\) => \{\s*notes\.restored\(\)/)
  })

  it('on the reload screen the note comes below the button, so the button never moves', () => {
    const screen = app.slice(app.indexOf('status-screen'), app.indexOf("view === 'setup'"))
    expect(screen.indexOf('Reload\n')).toBeLessThan(screen.indexOf('{noteToKeep.line}'))
  })

  it('a note opened from Home never opens that day\'s questions underneath', () => {
    expect(app).toContain("{checkIn && pastDay !== null && place.noteFrom !== 'home' && (")
  })
})

describe('the buttons', () => {
  it('on every question, in the row of "✓ Saved", and on "Done" below the empty questions', () => {
    expect(checkIn).toMatch(/<\/span>\s*\{\/\*[^*]*\*\/\}\s*<NoteButton look="small" words=\{questionButton\(note, isToday\)\}[^\n]*\s*<\/p>\s*<\/div>\s*<h2 class="question">/)
    expect(checkIn).toMatch(/\{questionButtons\(done\.empty\)\}\s*<\/>\s*\)\}\s*\{\/\*[^*]*\*\/\}\s*<NoteButton look="wide" words=\{doneButton\(note, isToday\)\}/)
    expect(checkIn.indexOf('look="wide"')).toBeLessThan(checkIn.indexOf('{!isPast && belowDone}'))
  })

  it('a note is not an answer: nothing that counts, lists or scores answers knows about it', () => {
    for (const path of ['checkin/flow.ts', 'checkin/loadDay.ts', 'checkin/saveState.ts', 'checkin/daySaves.ts', 'home/lastDays.ts', 'cycle/cycleDay.ts']) {
      expect(read(path).replace(/\/\/[^\n]*/g, ''), path).not.toMatch(/\bnotes\b|NoteRecord|getNote/)
    }
  })

  it('no list, and nothing on Home, ever gets the words of a note', () => {
    for (const path of ['home/HomePage.tsx', 'home/Blocks.tsx', 'home/loadHome.ts', 'home/Calendar.tsx', 'checkin/PastDaysPage.tsx', 'checkin/pastDays.ts']) {
      expect(read(path), path).not.toMatch(/getNote|\.text\(\)|NoteRecord|problem\.words/)
    }
    expect(app).toContain('unsavedNote={unsavedNote ? { date: unsavedNote.date, kind: unsavedNote.problem.kind } : null}')
    expect(home).toContain('<NoteNotSaved note={shown.unsavedNote}')
  })
})

it('new styles use relative text sizes and named colours only (D75)', () => {
  const part = css.slice(css.indexOf("/* ----- The day's note"), css.indexOf('.question { margin: 0;'))
  for (const size of part.match(/font-size:[^;]*/g)!) expect(size).toMatch(/^font-size:\s*(min\([\d.]+vw, [\d.]+rem\)|[\d.]+rem)$/)
  expect(part).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
})
