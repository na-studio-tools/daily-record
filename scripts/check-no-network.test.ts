import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  findDevOnlyCode, findNetworkUses, listFilesToScan, scanBuilt, scanProject,
} from './check-no-network.mjs'

describe('findNetworkUses', () => {
  it('finds nothing in ordinary code', () => {
    expect(findNetworkUses('const x = 1\nconsole.log(x)')).toEqual([])
  })

  it('finds https:// and http:// addresses, with line numbers', () => {
    const text = 'line one\n<a href="https://example.org/page">\nconst u = "http://example.org"'
    expect(findNetworkUses(text)).toEqual([
      { line: 2, kind: 'web address', match: 'https://example.org/page' },
      { line: 3, kind: 'web address', match: 'http://example.org' },
    ])
  })

  it('finds addresses written in capitals', () => {
    expect(findNetworkUses('HTTPS://EXAMPLE.ORG')).toHaveLength(1)
  })

  it('finds fetch calls, including window.fetch and a space before the bracket', () => {
    const text = 'fetch("/a")\nwindow.fetch(url)\nawait fetch (url)'
    expect(findNetworkUses(text).map((u: { kind: string }) => u.kind)).toEqual([
      'fetch call', 'fetch call', 'fetch call',
    ])
  })

  it('ignores words that merely contain "fetch"', () => {
    expect(findNetworkUses('const prefetched = true\nrefetchCount++')).toEqual([])
  })

  it("lets through Preact's two fixed labels (D44), and only exactly", () => {
    expect(findNetworkUses('a="http://www.w3.org/1999/xhtml"')).toEqual([])
    expect(findNetworkUses('a="http://www.w3.org/1998/Math/MathML"')).toEqual([])
    expect(findNetworkUses('"http://www.w3.org/1999/xhtml/x"')).toHaveLength(1)
    expect(findNetworkUses('"http://www.w3.org/1998/Math/MathML2"')).toHaveLength(1)
  })

  it('lets through only the exact SVG labels', () => {
    expect(findNetworkUses('<svg xmlns="http://www.w3.org/2000/svg">')).toEqual([])
    expect(findNetworkUses('xmlns:xlink="http://www.w3.org/1999/xlink"')).toEqual([])
    expect(findNetworkUses('"http://www.w3.org/2000/svg-evil"')).toHaveLength(1)
    expect(findNetworkUses('"https://www.w3.org/2000/svg"')).toHaveLength(1)
  })

  it('finds XMLHttpRequest', () => {
    expect(findNetworkUses('const req = new XMLHttpRequest()')).toEqual([
      { line: 1, kind: 'XMLHttpRequest', match: 'XMLHttpRequest' },
    ])
  })

  it('finds WebSocket', () => {
    expect(findNetworkUses('const ws = new WebSocket(address)')).toEqual([
      { line: 1, kind: 'WebSocket', match: 'WebSocket' },
    ])
  })

  it('finds EventSource', () => {
    expect(findNetworkUses('const events = new EventSource(address)')).toEqual([
      { line: 1, kind: 'EventSource', match: 'EventSource' },
    ])
  })

  it('finds navigator.sendBeacon, and sendBeacon reached another way', () => {
    expect(findNetworkUses('navigator.sendBeacon(address, data)')).toEqual([
      { line: 1, kind: 'sendBeacon', match: 'sendBeacon' },
    ])
    expect(findNetworkUses('const nav = navigator\nnav.sendBeacon(address)')).toEqual([
      { line: 2, kind: 'sendBeacon', match: 'sendBeacon' },
    ])
  })

  it('finds importScripts', () => {
    expect(findNetworkUses("importScripts('helper.js')")).toEqual([
      { line: 1, kind: 'importScripts', match: 'importScripts' },
    ])
  })

  it('finds <form> elements, in any capitals', () => {
    expect(findNetworkUses('<form onSubmit={save}>')).toEqual([
      { line: 1, kind: 'form', match: '<form' },
    ])
    expect(findNetworkUses('<FORM method="post">')).toHaveLength(1)
  })

  it('finds forms made in code', () => {
    expect(findNetworkUses("document.createElement('form')")).toHaveLength(1)
  })

  it('finds ways of sending a form', () => {
    const text = '<button formAction="/send">\nel.submit()\nel.requestSubmit()'
    expect(findNetworkUses(text).map((u: { line: number }) => u.line)).toEqual([1, 2, 3])
  })

  it('ignores words that merely start with "form"', () => {
    const text = '<formatted-date>\nconst format = 1\nconst formatted = formatDate(d)\nonSubmitted()'
    expect(findNetworkUses(text)).toEqual([])
  })

  it('reports several different uses on one line', () => {
    const kinds = findNetworkUses('new WebSocket(a); new EventSource(b)').map(
      (u: { kind: string }) => u.kind,
    )
    expect(kinds).toEqual(['WebSocket', 'EventSource'])
  })
})

describe('listFilesToScan', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const files = listFilesToScan(root)

  it('includes index.html, files in public/ and files in src/', () => {
    expect(files).toContain('index.html')
    expect(files).toContain('public/favicon.svg')
    expect(files).toContain('src/main.tsx')
  })

  it('only scans those three places', () => {
    const outside = files.filter(
      (f: string) => f !== 'index.html' && !f.startsWith('src/') && !f.startsWith('public/'),
    )
    expect(outside).toEqual([])
  })
})

// Gap 1: npm test checks the app's real files, not only sample text.
describe('the real project', () => {
  it('has nothing that could send data off the device, and no <form>', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    expect(scanProject(root)).toEqual([])
  })
})

// D44: the scan of the BUILT app (dist/). These use a made-up dist/ folder
// in a temporary place; the real one is scanned by npm run check after building.
describe('scanBuilt', () => {
  function madeUpProject(files: Record<string, string>) {
    const root = mkdtempSync(join(tmpdir(), 'scan-built-'))
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true })
      writeFileSync(join(root, path), text)
    }
    return root
  }
  const withRoot = (files: Record<string, string>, check: (root: string) => void) => {
    const root = madeUpProject(files)
    try { check(root) } finally { rmSync(root, { recursive: true, force: true }) }
  }

  it('passes a clean build', () => {
    withRoot({ 'dist/index.html': '<div id="app"></div>', 'dist/assets/index.js': 'const a = 1' }, (root) => {
      expect(scanBuilt(root)).toEqual([])
    })
  })

  it('fails if the app has not been built', () => {
    withRoot({ 'src/main.tsx': '' }, (root) => {
      expect(scanBuilt(root)).toEqual(['dist/index.html is missing. Build the app first (vite build).'])
    })
  })

  it('finds network uses in library code, such as a module-preload fetch', () => {
    withRoot({ 'dist/index.html': '', 'dist/assets/index.js': 'function n(e){fetch(e.href,n)}' }, (root) => {
      expect(scanBuilt(root)).toEqual(['dist/assets/index.js:1  fetch call: fetch('])
    })
  })

  it('finds dev-only hand-test code', () => {
    withRoot({ 'dist/index.html': '', 'dist/assets/index.js': 'x.has(`handtest`)' }, (root) => {
      expect(scanBuilt(root)).toEqual(['dist/assets/index.js:1  dev-only code: handtest'])
    })
  })

  it('finds a question file, whatever its type', () => {
    withRoot({ 'dist/index.html': '', 'dist/questions.json': '{}', 'dist/assets/Questions.bin': '' }, (root) => {
      expect(scanBuilt(root)).toHaveLength(2)
    })
  })
})

describe('findDevOnlyCode', () => {
  it('finds the hand-test words in any capitals, with line numbers', () => {
    expect(findDevOnlyCode('a\nHAND TEST b\nstubborn')).toEqual([
      { line: 2, match: 'HAND TEST' },
      { line: 3, match: 'stubborn' },
    ])
  })

  it('finds nothing in ordinary code', () => {
    expect(findDevOnlyCode('const handle = 1; const test = 2')).toEqual([])
  })
})
