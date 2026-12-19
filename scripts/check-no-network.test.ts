import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { findNetworkUses, listFilesToScan, scanProject } from './check-no-network.mjs'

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
