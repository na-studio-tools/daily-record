// D105, D117, D118: noticing a new version and moving over to it safely.
// Uses a stand-in for the browser's service worker support. Answers are made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDayAnswers } from '../checkin/loadDay.ts'
import { createWriteGate, type GiveWayOutcome } from '../storage/connection.ts'
import { openTrackerDB, TEST_SCOPE, type RatingValue, type TrackerDatabase } from '../storage/db.ts'
import { saveRating } from '../storage/records.ts'
import {
  createOfflineSupport, EARLY_LOOK_MS, LOAD_AND_TAKE_OVER_MS, LOOK_AGAIN_MS, moveToNewVersion, SAVES_MS, TAKE_OVER_MS,
  tidyAddress,
} from './updates.ts'

class FakeWorker extends EventTarget {
  messages: unknown[] = []
  takesOver = true
  makesReminder = true // false: an older worker, which doesn't know the question
  state: ServiceWorkerState
  constructor(state: ServiceWorkerState) {
    super()
    this.state = state
  }
  become(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
  postMessage(message: unknown, ports: MessagePort[] = []) {
    this.messages.push(message)
    if (message === 'take-over' && this.takesOver) setTimeout(() => this.become('activated'), 10)
    if (message === 'are-files-saved' && this.takesOver) ports[0].postMessage(true)
    if (message === 'can-make-reminder' && this.makesReminder) ports[0].postMessage(true)
  }
}

function browserWith(workers: { active?: FakeWorker; waiting?: FakeWorker; installing?: FakeWorker }) {
  const registration = { installing: null, waiting: null, active: null, ...workers, update: vi.fn(async () => {}) }
  const container = {
    register: vi.fn(async () => registration),
    getRegistration: vi.fn(async () => registration),
  }
  return { registration, container: container as unknown as ServiceWorkerContainer }
}

describe('an update never applies by itself during a check-in', () => {
  it('starting, looking and coming back never tell the new version to take over', async () => {
    const waiting = new FakeWorker('installed')
    const { container, registration } = browserWith({ active: new FakeWorker('activated'), waiting })
    let clock = 0
    const offline = createOfflineSupport(container, () => clock)
    await offline.lookEarly()
    await offline.start()
    clock = LOOK_AGAIN_MS
    await offline.lookAgain()
    expect(registration.update).toHaveBeenCalledTimes(2) // it did look
    expect(offline.isNewVersionWaiting()).toBe(true)
    expect(waiting.messages).toEqual([])
  })
})

describe('looking for a new version', () => {
  it('looks again on coming back, at most once an hour', async () => {
    const { container, registration } = browserWith({ active: new FakeWorker('activated') })
    let clock = 0
    const offline = createOfflineSupport(container, () => clock)
    await offline.start()
    expect(registration.update).toHaveBeenCalledTimes(1)
    clock = LOOK_AGAIN_MS - 1
    await offline.lookAgain()
    expect(registration.update).toHaveBeenCalledTimes(1)
    clock = LOOK_AGAIN_MS
    await offline.lookAgain()
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('if that fails (no connection), it tries again the next time', async () => {
    const { container, registration } = browserWith({ active: new FakeWorker('activated') })
    let clock = 0
    const offline = createOfflineSupport(container, () => clock)
    await offline.start()
    clock = LOOK_AGAIN_MS
    registration.update.mockRejectedValueOnce(new Error('no connection'))
    await offline.lookAgain()
    await offline.lookAgain()
    expect(registration.update).toHaveBeenCalledTimes(3)
  })

  it('the first version ever is not "a new version"', async () => {
    const { container } = browserWith({ waiting: new FakeWorker('installed') })
    const offline = createOfflineSupport(container)
    await offline.start()
    expect(offline.isNewVersionWaiting()).toBe(false)
  })

  it('does nothing at all without offline support (npm run dev)', async () => {
    const offline = createOfflineSupport(null)
    await Promise.all([offline.lookEarly(), offline.start(), offline.lookAgain(), offline.takeOver('load')])
    expect(offline.isNewVersionWaiting()).toBe(false)
    expect(await offline.isReady()).toBe(false)
    expect(await offline.canMakeReminder()).toBe(false)
  })
})

describe('with the clock under control', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
  afterEach(() => { vi.useRealTimers() })

  const finishedAfter = async (work: Promise<unknown>, ms: number) => {
    let finished = false
    work.then(() => { finished = true })
    await vi.advanceTimersByTimeAsync(ms)
    return finished
  }

  it('on opening, sees a version that is already waiting (D118)', async () => {
    const { container } = browserWith({ active: new FakeWorker('activated'), waiting: new FakeWorker('installed') })
    const offline = createOfflineSupport(container)
    await offline.lookEarly()
    expect(offline.isNewVersionWaiting()).toBe(true)
  })

  it('never holds up opening the app, even if the browser never answers', async () => {
    const { container } = browserWith({})
    vi.mocked(container.getRegistration).mockReturnValue(new Promise(() => {}))
    const work = createOfflineSupport(container).lookEarly()
    expect(await finishedAfter(work, EARLY_LOOK_MS)).toBe(true)
    expect(EARLY_LOOK_MS).toBeLessThanOrEqual(200)
  })

  it('tells the waiting version to take over, and waits until it is in charge', async () => {
    const waiting = new FakeWorker('installed')
    const { container } = browserWith({ active: new FakeWorker('activated'), waiting })
    const work = createOfflineSupport(container).takeOver('waiting')
    expect(await finishedAfter(work, 9)).toBe(false)
    expect(waiting.messages).toEqual(['take-over'])
    expect(await finishedAfter(work, 1)).toBe(true)
  })

  it('gives up after a few seconds if it does not take over', async () => {
    const waiting = new FakeWorker('installed')
    waiting.takesOver = false
    const { container } = browserWith({ active: new FakeWorker('activated'), waiting })
    const work = createOfflineSupport(container).takeOver('waiting')
    expect(await finishedAfter(work, TAKE_OVER_MS - 1)).toBe(false)
    expect(await finishedAfter(work, 1)).toBe(true)
  })

  it('for a database upgrade: loads the new version, waits for it to be saved, then puts it in charge (D105 rule 7)', async () => {
    const { container, registration } = browserWith({ active: new FakeWorker('activated') })
    const installing = new FakeWorker('installing')
    registration.update.mockImplementation(async () => { Object.assign(registration, { installing }) })
    const work = createOfflineSupport(container).takeOver('load')
    expect(await finishedAfter(work, 100)).toBe(false)
    expect(installing.messages).toEqual([]) // its files aren't saved yet
    installing.become('installed')
    expect(await finishedAfter(work, 10)).toBe(true)
    expect(installing.messages).toEqual(['take-over'])
    expect(installing.state).toBe('activated')
  })

  it('falls back to the version already waiting if the newest cannot be saved', async () => {
    const waiting = new FakeWorker('installed')
    const { container } = browserWith({ active: new FakeWorker('activated'), waiting, installing: new FakeWorker('redundant') })
    expect(await finishedAfter(createOfflineSupport(container).takeOver('load'), 10)).toBe(true)
    expect(waiting.state).toBe('activated')
  })

  it('with no connection it does not hang, and never fails', async () => {
    const { container, registration } = browserWith({ active: new FakeWorker('activated') })
    registration.update.mockRejectedValue(new Error('no connection'))
    expect(await finishedAfter(createOfflineSupport(container).takeOver('load'), 0)).toBe(true)
    vi.mocked(container.getRegistration).mockReturnValue(new Promise(() => {}))
    expect(await finishedAfter(createOfflineSupport(container).takeOver('load'), LOAD_AND_TAKE_OVER_MS)).toBe(true)
  })

  it('"Ready" is "Not yet" if the worker does not answer', async () => {
    const active = new FakeWorker('activated')
    active.takesOver = false
    const { container } = browserWith({ active })
    let answer: boolean | undefined
    createOfflineSupport(container).isReady().then((ready) => { answer = ready })
    await vi.advanceTimersByTimeAsync(1000)
    expect(answer).toBe(false)
  })

  // ----- The calendar file for "Daily reminder" (D236) -----

  it('can it make the calendar file? Asks the worker in charge, never one that is waiting', async () => {
    const active = new FakeWorker('activated')
    const waiting = new FakeWorker('installed')
    let answer: boolean | undefined
    createOfflineSupport(browserWith({ active, waiting }).container).canMakeReminder().then((can) => { answer = can })
    await vi.waitFor(() => expect(answer).toBe(true))
    expect(active.messages).toEqual(['can-make-reminder'])
    expect(waiting.messages).toEqual([])
  })

  it('an older worker never answers, which is a no after a second. So is having no worker', async () => {
    const old = new FakeWorker('activated')
    old.makesReminder = false
    let answer: boolean | undefined
    createOfflineSupport(browserWith({ active: old }).container).canMakeReminder().then((can) => { answer = can })
    await vi.advanceTimersByTimeAsync(999)
    expect(answer).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(answer).toBe(false)
    expect(await createOfflineSupport(browserWith({}).container).canMakeReminder()).toBe(false)
  })

  // ----- "Update now" -----

  function tapUpdateNow(options: { write?: () => Promise<unknown>; takeOver?: () => Promise<void> } = {}) {
    const steps: string[] = []
    const gate = createWriteGate()
    const db = { close: () => { steps.push('database closed') } } as TrackerDatabase
    if (options.write) gate.run(options.write).then(() => steps.push('saved'), () => steps.push('save failed'))
    const work = moveToNewVersion({
      db,
      gate,
      show: (outcome: GiveWayOutcome | null) => steps.push(`show ${outcome}`),
      takeOver: options.takeOver ?? (async () => { steps.push('new version in charge') }),
      reload: () => steps.push('reload'),
    })
    return { steps, gate, work }
  }

  it('"Update now" waits for a save in progress, then moves over, then reloads once', async () => {
    let finishSave = () => {}
    const { steps, gate } = tapUpdateNow({ write: () => new Promise<void>((resolve) => { finishSave = resolve }) })
    await vi.advanceTimersByTimeAsync(3000)
    expect(steps).toEqual(['show null']) // still waiting for the save
    await expect(gate.run(async () => 'new save')).rejects.toThrow() // no new saves
    finishSave()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(steps).toEqual(['show null', 'saved', 'database closed', 'show saved', 'new version in charge', 'reload'])
  })

  it('says to check the last answer if a save failed', async () => {
    const { steps } = tapUpdateNow({ write: async () => { throw new Error('made-up failure') } })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(steps).toContain('show check')
    expect(steps).not.toContain('show saved')
    expect(steps.at(-1)).toBe('reload')
  })

  // D119: 5 seconds from when the message appears, whatever else happens.
  it.each([
    ['the new version takes over at once', async () => {}],
    ['the takeover fails', async () => { throw new Error('made-up failure') }],
    ['the new version never takes over', () => new Promise<void>((resolve) => setTimeout(resolve, TAKE_OVER_MS))],
  ])('"check your last answer" stays for the full 5 seconds when %s', async (_when, takeOver) => {
    const { steps } = tapUpdateNow({ write: async () => { throw new Error('made-up failure') }, takeOver })
    await vi.advanceTimersByTimeAsync(0)
    expect(steps.at(-1)).toBe('show check')
    await vi.advanceTimersByTimeAsync(4999)
    expect(steps).not.toContain('reload')
    await vi.advanceTimersByTimeAsync(1)
    expect(steps.filter((step) => step === 'reload')).toHaveLength(1)
  })

  it('and also when a save never finished: the limit on saves does not cut it short', async () => {
    const { steps } = tapUpdateNow({ write: () => new Promise(() => {}) })
    await vi.advanceTimersByTimeAsync(SAVES_MS + 4999)
    expect(steps).toEqual(['show null', 'show check', 'new version in charge'])
    await vi.advanceTimersByTimeAsync(1)
    expect(steps.at(-1)).toBe('reload')
  })

  it('"Your answers are saved" keeps its 1.5 seconds', async () => {
    const { steps } = tapUpdateNow()
    await vi.advanceTimersByTimeAsync(1499)
    expect(steps).not.toContain('reload')
    await vi.advanceTimersByTimeAsync(1)
    expect(steps.at(-1)).toBe('reload')
  })

  it('a failed "Update now" still ends in one reload', async () => {
    const { steps } = tapUpdateNow({ takeOver: async () => { throw new Error('made-up failure') } })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(steps.filter((step) => step === 'reload')).toHaveLength(1)
  })

  it('so does one where the new version never takes over', async () => {
    const waiting = new FakeWorker('installed')
    waiting.takesOver = false
    const { container } = browserWith({ active: new FakeWorker('activated'), waiting })
    const offline = createOfflineSupport(container)
    const { steps } = tapUpdateNow({ takeOver: () => offline.takeOver('waiting') })
    await vi.advanceTimersByTimeAsync(TAKE_OVER_MS)
    expect(steps.filter((step) => step === 'reload')).toHaveLength(1)
  })

  it('and one where a save never finishes', async () => {
    const { steps } = tapUpdateNow({ write: () => new Promise(() => {}) })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(steps).toContain('show check') // never claims it was saved
    expect(steps.filter((step) => step === 'reload')).toHaveLength(1)
  })
})

describe('leaving for another version with a stuck save (D147)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('still ends in one reload when the reload screen was already showing', async () => {
    const gate = createWriteGate()
    void gate.run(() => new Promise(() => {}))
    void gate.close() // what the reload screen does first
    const steps: string[] = []
    void moveToNewVersion({
      db: { close: () => {} } as TrackerDatabase,
      gate,
      show: (outcome) => steps.push(`show ${outcome}`),
      takeOver: async () => {},
      reload: () => steps.push('reload'),
    })
    await vi.advanceTimersByTimeAsync(SAVES_MS + 5000)
    expect(steps).toEqual(['show null', 'show check', 'reload'])
  })
})

describe('an address ending in ?direct (D119)', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  function openedAt(search: string) {
    const location = { search, pathname: '/daily-record/', reload: vi.fn() }
    const history = { replaceState: vi.fn() }
    vi.stubGlobal('window', { location, history })
    tidyAddress()
    return { location, history }
  }

  it('loses that ending without a reload', () => {
    const { location, history } = openedAt('?direct')
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/daily-record/')
    expect(location.reload).not.toHaveBeenCalled()
  })

  it('any other address is left alone', () => {
    expect(openedAt('').history.replaceState).not.toHaveBeenCalled()
    expect(openedAt('?directions').history.replaceState).not.toHaveBeenCalled()
  })
})

describe('answers survive "Update now"', () => {
  it('an answer whose save was still in progress is there after the reload', async () => {
    globalThis.indexedDB = new IDBFactory()
    const db = await openTrackerDB()
    const gate = createWriteGate()
    void gate.run(() => saveRating(db, TEST_SCOPE, '2026-12-24', 'item01', 4 as RatingValue))
    const reload = vi.fn()
    await moveToNewVersion({ db, gate, show: () => {}, takeOver: async () => {}, reload })
    expect(reload).toHaveBeenCalledTimes(1)
    const reopened = await openTrackerDB()
    expect((await loadDayAnswers(reopened, TEST_SCOPE, '2026-12-24')).ratings).toEqual({ item01: 4 })
    reopened.close()
  })
})
