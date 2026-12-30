// D196, D197: how the Customise page is wired. Its rules are tested in
// src/home/homeBlocks.test.ts and src/storage/homeLayout.test.ts.
//
// There is no screen-testing set-up (it would need a new package), so this checks
// the code itself, like the other wiring tests.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const page = read('../src/CustomisePage.tsx')
const css = read('../src/index.css')
const save = page.slice(page.indexOf('const save ='), page.indexOf('const tapShown'))

describe('saving', () => {
  it('goes through the write gate and the 5 second watch, as one change to what is stored', () => {
    expect(save).toContain('const saving = appWriteGate.run(() => changeHomeLayout(db, change))\n    watch(saving)')
    expect(page.match(/changeHomeLayout\(/g)).toHaveLength(1)
  })

  it('the page shows only what is stored: never the change before it is saved', () => {
    expect(page.match(/setLayout\(/g)).toHaveLength(1)
    expect(page.match(/\bshow\(/g)).toHaveLength(2) // after reading, and after a save that worked
    expect(save).toMatch(/\(stored\) => \{\s*show\(stored\)/)
  })

  it('a failed one says so on its row, and the stored layout is read again', () => {
    expect(save).toMatch(/tell\(NOT_SAVED\)\s*readStored\(\)/)
    expect(page).toContain("const NOT_SAVED = 'Not saved. Try again.'")
    expect(page).toContain('{notSaved.includes(block) && <p class="message message-problem">{NOT_SAVED}</p>}')
  })

  it('if the setting can\'t be read here, the reload screen shows (D197)', () => {
    expect(page).toContain('reading.then((stored) => isOpen.current && show(stored), () => isOpen.current && onCannotRead())')
  })
})

describe('double taps', () => {
  it('up and down wait 0.4 seconds from the tap, and again from when the rows have moved', () => {
    expect(page).toMatch(/rowGuard\.answer\(\(\) => moveGuard\.answer\(\(\) => \{\s*moveGuard\.screenOpened\(\)[^\n]*\n\s*save\(\{ block, move \}\)/)
    expect(page).toContain('useLayoutEffect(() => moveGuard.screenOpened(), [moveGuard, order])')
  })

  it('a second tap on the same "Shown" or "Hidden" does nothing, but another row\'s works', () => {
    expect(page).toContain('if (lastShown.current === block && !againGuard.answer(() => {})) return')
  })

  it('every row waits when "Not saved" appears or goes, because rows move', () => {
    expect(page).toContain('useLayoutEffect(() => rowGuard.screenOpened(), [rowGuard, notSaved])')
  })
})

describe('keyboards and screen readers', () => {
  it('up and down at the ends are faint and do nothing, but can still be reached', () => {
    expect(page).toContain('aria-disabled={!isOn}')
    expect(page).toContain('onClick={() => isOn && tapMove(block, direction)}')
    expect(page).not.toMatch(/\sdisabled/)
  })

  it('every button\'s name says its row, and each change is told once', () => {
    expect(page).toContain('aria-label={`Move ${BLOCK_NAMES[block]} ${direction}`}')
    expect(page).toContain('<span class="visually-hidden">{BLOCK_NAMES[block]}, </span>')
    expect(page.match(/role="status"/g)).toHaveLength(1)
    expect(page).not.toContain('aria-live')
  })
})

describe('how it looks', () => {
  const part = css.slice(css.indexOf('/* ----- Customise'), css.indexOf('.link-button {'))

  it('relative text sizes and named colours only (D75)', () => {
    for (const size of part.match(/font-size:[^;]*/g)!) expect(size).toMatch(/^font-size:\s*[\d.]+rem$/)
    expect(part).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i)
  })

  it('the buttons never shrink: only the name gives way (D197)', () => {
    expect(part).toMatch(/\.shown-button \{ flex-shrink: 0; min-width: 88px; min-height: 43\.99px;/) // 88 by 44px
    expect(part).toContain('.move-button { flex-shrink: 0; }')
    expect(css).toContain('.calendar-arrow, .move-button { width: 43.99px; height: 43.99px;')
    // With larger text they go below the name, and the two arrows stay side by side (D263).
    expect(part).toContain('.move-buttons { display: flex;')
    expect(part).not.toMatch(/\.move-buttons \{[^}]*wrap/)
  })
})

it('the way to "Look and feel" is above "What\'s on Home", and is the page\'s one black button (D199)', () => {
  expect(page).toMatch(/class="main-button look-card" onClick=\{onLook\}>[\s\S]*<h3>What's on Home<\/h3>/)
  expect(page.match(/main-button/g)).toHaveLength(1)
  expect(page).toContain('<span class="look-discs" aria-hidden="true">')
})
