// D223, D230: "Why I made this app", on "About this app". The version and "Update now"
// are tested in offline-wiring.test.ts.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const about = read('src/AboutPage.tsx')
const page = about.slice(about.indexOf('<section'), about.indexOf('</section>'))
// One line for each subheading ("## ") and paragraph.
const lines = [...page.matchAll(/<(h3|p)>([^{}<]*)<\/\1>/g)].map((m) => (m[1] === 'h3' ? `## ${m[2]}` : m[2]))

it('the words are exactly the approved ones', () => {
  // Checked by fingerprint, so that no test repeats the maker's bio (D218). If the owner
  // approves new words, put the new fingerprint here.
  expect(createHash('sha256').update(lines.join('\n')).digest('hex')).toBe(
    '0c55dc34552bb956c36bc72c33983ca2fd25ed560ca33f6332f008eafdc3ccb5',
  )
  expect(lines.filter((line) => line.startsWith('## '))).toEqual([
    '## Why I made this app', '## Why your answers stay on your phone', '## What I hope it does', '## Who made this app',
  ])
})

it('comes after the version and "Update now", and before "Back"', () => {
  const order = ['</h2>', 'Ready to open without a connection:', 'Version: ', '<UpdateMessage ', '<h3>Why I made this app', '<h3>Who made this app', '<nav '].map((part) => page.indexOf(part))
  expect(order).not.toContain(-1)
  expect(order).toEqual(order.toSorted((a, b) => a - b))
})

it('28px above a subheading and 8px below it, on the pages to read only (D230)', () => {
  const css = read('src/index.css')
  expect(css).toContain('.reading h3 { margin: 1.5556rem 0 0.4444rem; }')
  expect(css).toContain('.reading h3 + * { margin-top: 0; }')
  expect(page).toContain('<section class="screen reading">')
})

it('the maker is named nowhere else in the repo (hard rule 8, D218)', () => {
  const name = /I'm (\w+) (\w+), and I made this app/.exec(page)!.slice(1)
  const folders = ['src', 'scripts', 'public', '.github'].filter((folder) => existsSync(join(root, folder)))
  const files = folders.flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.endsWith('.woff2'))
      .map((entry) => join(entry.parentPath, entry.name).slice(root.length)))
  files.push('CLAUDE.md', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts')
  const naming = files.filter((path) => name.some((word) => read(path).toLowerCase().includes(word.toLowerCase())))
  expect(naming).toEqual(['src/AboutPage.tsx'])
  // There: once in the opening line, and once in the bio.
  expect(about.match(new RegExp(name[0], 'g'))).toHaveLength(2)
  expect(about.match(new RegExp(name[1], 'g'))).toHaveLength(1)
})
