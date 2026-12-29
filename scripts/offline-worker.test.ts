// D105, D117, D118: the two offline workers, src/offline/sw.js and
// src/offline/remove-sw.js. Each test runs the real worker code against a
// stand-in browser: saved files, a made-up server and open pages.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const HOME = 'https://app.example/daily-record/'
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const fingerprint = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`

type SavedFile = { url: string; body: string }
type AnyEvent = Record<string, unknown>

// ----- The stand-in browser -----

class FakeCache {
  files = new Map<string, SavedFile>()
  constructor(private browser: Browser) {}
  // As in a real browser: every file is loaded first; one failure saves nothing.
  async addAll(requests: FakeRequest[]) {
    const loaded = requests.map((request) => this.browser.load(request))
    for (const file of loaded) this.files.set(file.url, file)
  }
  async match(url: string) {
    if (this.browser.failing === 'match') throw new Error('cannot read')
    return this.files.get(url)
  }
}

class FakeRequest {
  method = 'GET'
  mode = 'cors'
  constructor(public url: string, public options: { cache?: string; integrity?: string } = {}) {}
}

// A real answer, except that sending the browser on is only written down.
class FakeResponse extends Response {
  static override redirect = (to: string | URL) => ({ redirectTo: String(to) }) as unknown as Response
}

// Delivers a page's answer straight away.
class FakeChannel {
  port1: { onmessage: (() => void) | null } = { onmessage: null }
  port2 = { postMessage: () => this.port1.onmessage?.() }
}

class Browser {
  failing: 'has' | 'open' | 'match' | null = null // reading the saved files fails here
  caches = new Map<string, FakeCache>()
  server = new Map<string, string>() // address -> contents
  requests: FakeRequest[] = []
  pages: { id: string; url: string; postMessage: ReturnType<typeof vi.fn>; navigate: ReturnType<typeof vi.fn> }[] = []
  steps: string[] = [] // what happened, in order
  unregister: () => Promise<boolean> = async () => true

  load(request: FakeRequest): SavedFile {
    this.requests.push(request)
    const body = this.server.get(request.url)
    if (body === undefined) throw new TypeError(`cannot load ${request.url}`)
    if (request.options.integrity && request.options.integrity !== fingerprint(body)) throw new TypeError('wrong contents')
    return { url: request.url, body }
  }

  cacheStorage = {
    has: async (name: string) => {
      if (this.failing === 'has') throw new Error('cannot read')
      return this.caches.has(name)
    },
    keys: async () => [...this.caches.keys()],
    delete: async (name: string) => {
      this.steps.push(`delete ${name}`)
      return this.caches.delete(name)
    },
    open: async (name: string) => {
      if (this.failing === 'open') throw new Error('cannot read')
      if (!this.caches.has(name)) this.caches.set(name, new FakeCache(this))
      return this.caches.get(name)!
    },
  }

  // Runs a worker's code. Any use of IndexedDB fails the test.
  run(code: string) {
    const listeners = new Map<string, (event: AnyEvent) => void>()
    const steps = this.steps
    const self = {
      registration: {
        scope: HOME,
        unregister: () => {
          steps.push('unregister')
          return this.unregister()
        },
      },
      clients: {
        claim: async () => { steps.push('claim') },
        matchAll: async () => [...this.pages],
      },
      skipWaiting: async () => { steps.push('skipWaiting') },
      addEventListener: (type: string, listener: (event: AnyEvent) => void) => listeners.set(type, listener),
      get indexedDB() { throw new Error('the worker touched IndexedDB') },
    }
    const forbidden = new Proxy({}, { get() { throw new Error('the worker touched IndexedDB') } })
    new Function('self', 'caches', 'Request', 'Response', 'MessageChannel', 'indexedDB', code)(
      self, this.cacheStorage, FakeRequest, FakeResponse, FakeChannel, forbidden,
    )
    const send = async (type: string, event: AnyEvent = {}) => {
      const work: unknown[] = []
      let answer: unknown = 'left to the browser'
      listeners.get(type)?.({
        ...event,
        waitUntil: (promise: unknown) => work.push(promise),
        respondWith: (promise: unknown) => { answer = promise },
      })
      await Promise.all(work)
      return answer
    }
    return {
      send,
      ask: (path: string, options: { mode?: string; method?: string } = {}) =>
        send('fetch', { request: { url: new URL(path, HOME).href, mode: 'cors', method: 'GET', ...options } }),
      open: (path = '') => send('fetch', { request: { url: new URL(path, HOME).href, mode: 'navigate', method: 'GET' } }),
    }
  }
}

// ----- A made-up app -----

const appFiles = (version: string): Record<string, string> => ({
  'index.html': `page ${version}`,
  [`assets/app-${version}.js`]: `code ${version}`,
  'favicon.svg': 'icon',
})

function publish(browser: Browser, version: string) {
  browser.server.clear()
  for (const [path, body] of Object.entries(appFiles(version))) browser.server.set(new URL(path, HOME).href, body)
}

function offlineWorker(version: string): string {
  const files = Object.entries(appFiles(version)).map(([path, body]) => ({
    path, integrity: fingerprint(body), needed: path !== 'favicon.svg',
  }))
  return read('../src/offline/sw.js').replace('%VERSION%', version).replace('[/* %FILES% */]', JSON.stringify(files))
}

const savedName = (version: string) => `daily-record-files-${version}`

let browser: Browser
beforeEach(() => {
  browser = new Browser()
})

async function installed(version: string) {
  publish(browser, version)
  const worker = browser.run(offlineWorker(version))
  await worker.send('install')
  await worker.send('activate')
  browser.steps.length = 0
  return worker
}

describe('saving the files', () => {
  it('saves every file, asking past the browser\'s normal cache', async () => {
    await installed('v1')
    expect([...browser.caches.keys()]).toEqual([savedName('v1')])
    expect(browser.caches.get(savedName('v1'))!.files.size).toBe(3)
    expect(browser.requests).toHaveLength(3)
    expect(browser.requests.every((request) => request.options.cache === 'reload')).toBe(true)
  })

  it.each(Object.keys(appFiles('v1')))('if %s fails, nothing at all is saved', async (path) => {
    publish(browser, 'v1')
    browser.server.delete(new URL(path, HOME).href)
    await expect(browser.run(offlineWorker('v1')).send('install')).rejects.toThrow()
    expect(browser.caches.size).toBe(0)
  })

  it('refuses a mixed set: an old index.html with the new files', async () => {
    publish(browser, 'v2')
    browser.server.set(`${HOME}index.html`, appFiles('v1')['index.html'])
    await expect(browser.run(offlineWorker('v2')).send('install')).rejects.toThrow()
    expect(browser.caches.size).toBe(0)
  })

  it('a new version that fails to save leaves the files in use alone', async () => {
    const v1 = await installed('v1')
    publish(browser, 'v2')
    browser.server.delete(`${HOME}favicon.svg`)
    await expect(browser.run(offlineWorker('v2')).send('install')).rejects.toThrow()
    expect([...browser.caches.keys()]).toEqual([savedName('v1')])
    expect(await v1.open()).toMatchObject({ body: 'page v1' })
  })

  it('going back to the version in use never deletes its files, even with no connection', async () => {
    await installed('v1')
    browser.server.clear()
    await browser.run(offlineWorker('v1')).send('install')
    expect(browser.caches.get(savedName('v1'))!.files.size).toBe(3)
  })
})

describe('taking over', () => {
  it('never takes over by itself: only when told to', async () => {
    await installed('v1')
    publish(browser, 'v2')
    const v2 = browser.run(offlineWorker('v2'))
    await v2.send('install')
    await v2.send('message', { data: 'something else' })
    expect(browser.steps).toEqual([])
    expect([...browser.caches.keys()]).toEqual([savedName('v1'), savedName('v2')]) // the old files stay in use
    await v2.send('message', { data: 'take-over' })
    expect(browser.steps).toEqual(['skipWaiting'])
  })

  it('then deletes earlier versions\' files, and nobody else\'s', async () => {
    await installed('v1')
    browser.caches.set('somebody-else', new FakeCache(browser))
    await installed('v2')
    expect([...browser.caches.keys()]).toEqual(['somebody-else', savedName('v2')])
  })
})

describe('answering', () => {
  it('answers the app\'s own files from the saved ones, with no connection', async () => {
    const worker = await installed('v1')
    browser.server.clear()
    browser.requests.length = 0
    expect(await worker.open('')).toMatchObject({ body: 'page v1' })
    expect(await worker.open('index.html')).toMatchObject({ body: 'page v1' })
    expect(await worker.open('?anything')).toMatchObject({ body: 'page v1' })
    expect(await worker.ask('assets/app-v1.js')).toMatchObject({ body: 'code v1' })
    expect(browser.requests).toEqual([])
  })

  it('leaves everything else to the browser', async () => {
    const worker = await installed('v1')
    const left = 'left to the browser'
    expect(await worker.ask('other.txt')).toBe(left)
    expect(await worker.ask('sw.js')).toBe(left)
    expect(await worker.open('other.html')).toBe(left)
    expect(await worker.ask('/another-app/index.html')).toBe(left)
    expect(await worker.ask('https://elsewhere.example/daily-record/index.html')).toBe(left)
    expect(await worker.ask('index.html', { method: 'POST' })).toBe(left)
  })

  it('says whether the needed files are saved', async () => {
    const worker = await installed('v1')
    const answers: unknown[] = []
    const ports = [{ postMessage: (answer: unknown) => answers.push(answer) }]
    await worker.send('message', { data: 'are-files-saved', ports })
    browser.caches.clear()
    await worker.send('message', { data: 'are-files-saved', ports })
    expect(answers).toEqual([true, false])
  })
})

describe('when saved files are missing (D118)', () => {
  // Follows every redirect, as a browser does, with this worker still answering.
  async function followRedirects(worker: { open: (path?: string) => Promise<unknown> }) {
    let hops = 0
    let end = (await worker.open()) as { redirectTo?: string } | string
    while (typeof end !== 'string' && end.redirectTo && hops < 20) {
      hops += 1
      end = (await worker.open(end.redirectTo)) as { redirectTo?: string } | string
    }
    return { hops, end }
  }

  const lose = (path: string) => browser.caches.get(savedName('v1'))!.files.delete(new URL(path, HOME).href)

  it.each(['index.html', 'assets/app-v1.js'])('without %s it removes itself and sends the browser on once', async (path) => {
    const worker = await installed('v1')
    lose(path)
    expect(await worker.open()).toEqual({ redirectTo: `${HOME}?direct` })
    expect(browser.steps).toEqual(['unregister'])
  })

  it('never loops, even if the browser never lets go of the worker', async () => {
    const worker = await installed('v1')
    browser.caches.clear()
    browser.unregister = async () => false
    expect(await followRedirects(worker)).toEqual({ hops: 1, end: 'left to the browser' })
    // The page's own files: one hop each, then the browser loads them.
    expect(await worker.ask('assets/app-v1.js')).toEqual({ redirectTo: `${HOME}assets/app-v1.js?direct` })
    expect(await worker.ask('assets/app-v1.js?direct')).toBe('left to the browser')
  })

  // D119: an error while reading counts as a missing file.
  describe.each(['has', 'open', 'match'] as const)('when caches %s fails', (call) => {
    it('opening the app is sent to the browser once, never a loop', async () => {
      const worker = await installed('v1')
      browser.failing = call
      expect(await worker.open()).toEqual({ redirectTo: `${HOME}?direct` })
      expect(browser.steps).toEqual(['unregister'])
      expect(await followRedirects(worker)).toEqual({ hops: 1, end: 'left to the browser' })
    })

    it('so is each of the app\'s other files, and "Ready" is "Not yet"', async () => {
      const worker = await installed('v1')
      browser.failing = call
      expect(await worker.ask('assets/app-v1.js')).toEqual({ redirectTo: `${HOME}assets/app-v1.js?direct` })
      expect(await worker.ask('assets/app-v1.js?direct')).toBe('left to the browser')
      const reply = { postMessage: vi.fn() }
      await worker.send('message', { data: 'are-files-saved', ports: [reply] })
      expect(reply.postMessage).toHaveBeenCalledWith(false)
    })
  })

  it.each([
    ['is refused', () => Promise.reject(new Error('refused'))],
    ['fails outright', () => { throw new Error('refused') }],
  ])('opens even if removing itself %s', async (_how, unregister) => {
    const worker = await installed('v1')
    browser.failing = 'match'
    browser.unregister = unregister
    expect(await followRedirects(worker)).toEqual({ hops: 1, end: 'left to the browser' })
  })

  it('opens within a second even if removing itself never finishes', async () => {
    const worker = await installed('v1')
    browser.failing = 'match'
    browser.unregister = () => new Promise(() => {})
    vi.useFakeTimers()
    try {
      let answer: unknown
      worker.open().then((it) => { answer = it })
      await vi.advanceTimersByTimeAsync(1000)
      expect(answer).toEqual({ redirectTo: `${HOME}?direct` })
    } finally {
      vi.useRealTimers()
    }
  })

  it('a missing file that is not needed (the icon, a font) changes nothing: the app opens as usual', async () => {
    const worker = await installed('v1')
    lose('favicon.svg')
    expect(await worker.open()).toMatchObject({ body: 'page v1' })
    expect(browser.steps).toEqual([])
    expect(await worker.ask('favicon.svg')).toEqual({ redirectTo: `${HOME}favicon.svg?direct` })
  })
})

describe('the calendar file for "Daily reminder" (D236)', () => {
  const home = { redirectTo: HOME }
  const ics = (time: string, start: string) => `daily-check-in.ics?time=${time}&start=${start}`
  const clock = (...now: [number, number, number, number?, number?]) => vi.setSystemTime(new Date(...now))
  const lines = async (response: unknown) => (await (response as Response).text()).split('\r\n')
  let worker: Awaited<ReturnType<typeof installed>>

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    clock(2027, 0, 5, 12)
    worker = await installed('v1')
    browser.requests.length = 0
  })
  afterEach(() => { vi.useRealTimers() })

  it('is exactly this', async () => {
    vi.setSystemTime(new Date('2027-01-05T12:34:56.789Z'))
    const response = (await worker.open(ics('2000', '20270105'))) as Response
    expect(response.status).toBe(200)
    expect(Object.fromEntries(response.headers)).toEqual({
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="daily-check-in.ics"',
      'cache-control': 'no-store',
    })
    const text = await response.text()
    expect(text.replace(/UID:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\r\n/, 'UID:made-up\r\n')).toBe([
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daily check-in//EN',
      'BEGIN:VEVENT', 'UID:made-up', 'DTSTAMP:20270105T123456Z', 'DTSTART:20270105T200000', 'DURATION:PT5M', 'RRULE:FREQ=DAILY',
      'SUMMARY:Daily check-in', 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Daily check-in', 'TRIGGER:PT0S', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n'))
  })

  it('has a new UID each time', async () => {
    const uid = async () => (await lines(await worker.open(ics('2000', '20270105')))).find((line) => line.startsWith('UID:'))
    expect(await uid()).not.toBe(await uid())
  })

  it('says nothing about what the app is for', async () => {
    const response = (await worker.open(ics('2000', '20270105'))) as Response
    const all = `${[...response.headers].join()} ${await response.text()}`
    expect(all).not.toMatch(/pmdd|pme|symptom|cycle|period|tracker|record|bleed|mood|https?:|LOCATION|URL|TZID|VTIMEZONE/i)
  })

  it.each([
    ['midnight', '0000', [2027, 0, 5, 12], '20270106'],
    ['23:59', '2359', [2027, 0, 5, 12], '20270105'],
    ['29 February, today', '0800', [2028, 1, 29, 7], '20280229'],
    ['29 February, tomorrow', '0800', [2028, 1, 28, 9], '20280229'],
    ['after 29 February', '0800', [2028, 1, 29, 9], '20280301'],
    ['31 December', '0800', [2027, 11, 31, 7], '20271231'],
    ['after 31 December', '0800', [2027, 11, 31, 9], '20280101'],
    // Both clock changes, in the UK and in the US, the day before and just after midnight.
    ...([[2027, 2, 27], [2027, 2, 28], [2027, 9, 30], [2027, 9, 31], [2027, 2, 13], [2027, 2, 14], [2027, 10, 6], [2027, 10, 7]] as const).flatMap(([y, m, d]) =>
      [0, 1, 23].map((hour) => {
        const next = `${y}${String(new Date(y, m, d + 1, 12).getMonth() + 1).padStart(2, '0')}${String(new Date(y, m, d + 1, 12).getDate()).padStart(2, '0')}`
        return [`a clock change, ${d}.${m + 1}. at ${hour}:30`, '0130', [y, m, d, hour, 30], next] as const
      })),
  ] as const)('%s', async (_name, time, now, start) => {
    clock(...(now as unknown as [number, number, number, number]))
    expect(await lines(await worker.open(ics(time, start)))).toContain(`DTSTART:${start}T${time}00`)
  })

  it.each([
    '', '?', '?direct', '?time=2000', '?start=20270105', '?start=20270105&time=2000', '?time=2000&start=20270105&more=1',
    '?time=2400&start=20270105', '?time=1260&start=20270105', '?time=800&start=20270105', '?time=20:00&start=20270105', '?time=&start=20270105',
    '?time=2000&start=20270104', '?time=2000&start=20270107', '?time=2000&start=20260105', '?time=2000&start=2027-01-05', '?time=2000&start=20270132',
    '?time=2000&start=20270105%0D%0ALOCATION:x', '?time=2000%0A&start=20270105', '?TIME=2000&START=20270105',
  ])('"%s" leads back to the app', async (details) => {
    expect(await worker.open(`daily-check-in.ics${details}`)).toEqual(home)
  })

  it('nothing at that address is ever left to the browser, which would ask the host', async () => {
    expect(await worker.ask(ics('2000', '20270105'))).toBeInstanceOf(Response)
    expect(await worker.ask(ics('2000', '20270105'), { method: 'POST', mode: 'navigate' })).toEqual(home)
    expect(await worker.open('daily-check-in.ics#here')).toEqual(home)
    expect(browser.requests).toEqual([])
  })

  it('only that address, in the app\'s own folder', async () => {
    const left = 'left to the browser'
    for (const path of ['x/daily-check-in.ics', '/daily-check-in.ics', 'daily-check-in.ics/', 'other.ics', 'https://elsewhere.example/daily-record/daily-check-in.ics']) {
      expect(await worker.open(`${path}?time=2000&start=20270105`), path).toBe(left)
    }
  })

  it('reads and saves nothing: it works the same with the saved files gone', async () => {
    browser.steps.length = 0
    const before = [...browser.caches.keys()]
    for (const call of ['has', 'open', 'match'] as const) {
      browser.failing = call
      expect(await worker.open(ics('2000', '20270105'))).toBeInstanceOf(Response)
    }
    expect([...browser.caches.keys()]).toEqual(before)
    expect(browser.steps).toEqual([])
  })

  it('says yes when the page asks, and leads back to the app if the phone can\'t make a UID', async () => {
    const reply = { postMessage: vi.fn() }
    await worker.send('message', { data: 'can-make-reminder', ports: [reply] })
    expect(reply.postMessage.mock.calls).toEqual([[true]])
    vi.stubGlobal('crypto', {})
    try {
      await worker.send('message', { data: 'can-make-reminder', ports: [reply] })
      expect(reply.postMessage).toHaveBeenLastCalledWith(false)
      expect(await worker.open(ics('2000', '20270105'))).toEqual(home)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('the remove worker doesn\'t know the question, so the page gets no button from it', async () => {
    const reply = { postMessage: vi.fn() }
    await browser.run(read('../src/offline/remove-sw.js')).send('message', { data: 'can-make-reminder', ports: [reply] })
    expect(reply.postMessage).not.toHaveBeenCalled()
  })
})

describe('the "remove offline support" worker (D105 rule 9)', () => {
  const remover = () => browser.run(read('../src/offline/remove-sw.js'))
  const page = (id: string, url = HOME) => ({ id, url, postMessage: vi.fn(), navigate: vi.fn(async () => null) })

  async function takeAway() {
    vi.useFakeTimers()
    try {
      const worker = remover()
      await worker.send('install')
      const done = worker.send('activate')
      await vi.advanceTimersByTimeAsync(10_000)
      await done
    } finally {
      vi.useRealTimers()
    }
  }

  it('takes over, deletes only this app\'s files, then removes itself', async () => {
    browser.caches.set(savedName('v1'), new FakeCache(browser))
    browser.caches.set('somebody-else', new FakeCache(browser))
    await takeAway()
    expect(browser.steps).toEqual(['skipWaiting', `delete ${savedName('v1')}`, 'unregister', 'unregister'])
    expect([...browser.caches.keys()]).toEqual(['somebody-else'])
  })

  it('asks open pages to save and reload, and reloads only those that never answer', async () => {
    browser.caches.set(savedName('v1'), new FakeCache(browser))
    const healthy = page('healthy')
    const stuck = page('stuck')
    const other = page('other', 'https://app.example/other/')
    // Answers, then takes longer than the worker waits: a failed save's message
    // stays up for 5 seconds (D119).
    healthy.postMessage.mockImplementation((_message: string, [port]: { postMessage: (m: string) => void }[]) => {
      port.postMessage('will-reload')
    })
    browser.pages = [healthy, stuck, other]
    await takeAway()
    expect(healthy.postMessage).toHaveBeenCalledWith('offline-support-removed', expect.any(Array))
    expect(healthy.navigate).not.toHaveBeenCalled()
    expect(stuck.navigate).toHaveBeenCalledTimes(1)
    expect(other.postMessage).not.toHaveBeenCalled()
    expect(other.navigate).not.toHaveBeenCalled()
  })

  it('does not loop when the app registers it again after each reload', async () => {
    browser.caches.set(savedName('v1'), new FakeCache(browser))
    let reloads = 0
    const reloadingPage = () => {
      const it = page(`page ${reloads}`)
      it.postMessage.mockImplementation(() => {
        reloads += 1
        browser.pages = [reloadingPage()]
      })
      return it
    }
    browser.pages = [reloadingPage()]
    for (let opening = 0; opening < 5; opening += 1) await takeAway()
    expect(reloads).toBe(1)
  })
})

describe('what neither worker may contain', () => {
  const withoutComments = (code: string) => code.replace(/^\s*\/\/.*$/gm, '')

  it.each(['../src/offline/sw.js', '../src/offline/remove-sw.js'])('%s: no database, no fetch call, no other storage', (path) => {
    const code = withoutComments(read(path))
    expect(code).not.toMatch(/indexedDB|localStorage|sessionStorage|\bfetch\s*\(|importScripts/i)
  })
})
