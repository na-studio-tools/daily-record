// D200, D201: the larger page titles, and "Get help now". How they sit on a real screen
// was checked in a browser; these tests keep the rules in the code.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const src = fileURLToPath(new URL('../src', import.meta.url))
const read = (path: string) => readFileSync(join(src, path), 'utf8')
const css = read('index.css')

it('one rule gives the seven pages the same title, and only those seven', () => {
  expect(css).toContain('.screen > h2 { margin-bottom: 16px; font-size: min(1.6111rem, var(--page) * 0.17); line-height: 1.1; }') // 16 and 29px
  expect(css).toContain('.screen > h2 + * { margin-top: 0; }')
  const pages = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.tsx'))
  // The title is the first thing directly on the page.
  const withTitle = pages.filter((path) => /<section class="screen[^"]*">\s*<h2 /.test(read(path)))
  expect(withTitle.sort()).toEqual(['AboutPage.tsx', 'CustomisePage.tsx', 'DailyReminderPage.tsx', 'HelpPage.tsx', 'SetupPage.tsx', 'export/BackupPage.tsx', 'look/LookPage.tsx'])
  for (const list of ['checkin/PastDaysPage.tsx', 'checkin/CheckIn.tsx']) expect(read(list)).toMatch(/<div class="list-head">\s*<h2 /)
})

it('"Get help now": larger words, 24px apart, and a 60px button, in the device\'s own font', () => {
  expect(css).toContain('.help > h2, .help > p { margin: 0 0 23.99px; }')
  expect(css).toContain('.help > p { font-size: 1.1111rem; line-height: 1.45; }') // 20px
  expect(css).toMatch(/\.help \.nav button \{ min-height: 59\.99px;[^}]*font-size: 1\.0556rem; font-weight: 700; \}/) // 60 and 19px
  expect(css).toContain('.help > h2 { margin-top: 9px; }') // the same height as the other six
  expect(css).toMatch(/\nh2 \{[^}]*margin: 9px 0 18px; \}/)
})
