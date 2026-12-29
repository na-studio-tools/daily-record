// D236: when "Daily reminder" has its button, the address it opens, and what a tap does.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createAdding, isIPhoneOrIPad, MESSAGE_MS, NO_TIME, NOT_ADDED, offerButton, OPENING_MS, reminderAddress,
} from './dailyReminder.ts'
import { createWriteGate } from './storage/connection.ts'

const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 }
const IPAD = { userAgent: 'Mozilla/5.0 (iPad; CPU OS 15_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 }
const IPAD_AS_MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 }
const MAC = { ...IPAD_AS_MAC, maxTouchPoints: 0 }
const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143 Mobile', maxTouchPoints: 5 }
const WINDOWS = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143', maxTouchPoints: 10 }

describe('when the button shows', () => {
  it('on an iPhone or iPad only, also an iPad that says it is a Mac', () => {
    expect([IPHONE, IPAD, IPAD_AS_MAC].map(isIPhoneOrIPad)).toEqual([true, true, true])
    expect([MAC, ANDROID, WINDOWS].map(isIPhoneOrIPad)).toEqual([false, false, false])
  })

  it('only if the worker says yes', async () => {
    expect(await offerButton(IPHONE, async () => true, true)).toBe(true)
    expect(await offerButton(IPHONE, async () => false, true)).toBe(false)
    expect(await offerButton(IPHONE, () => Promise.reject(new Error('no worker')), true)).toBe(false)
  })

  it('anywhere else, or switched off, the answer is known at once and the worker is never asked', () => {
    const ask = vi.fn(async () => true)
    for (const device of [MAC, ANDROID, WINDOWS]) expect(offerButton(device, ask, true)).toBe(false)
    expect(offerButton(IPHONE, ask, false)).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('the address', () => {
  const at = (time: string, ...now: [number, number, number, number?, number?, number?]) => reminderAddress(time, new Date(...now))
  const address = (time: string, start: string) => `./daily-check-in.ics?time=${time}&start=${start}`

  it('starts today if the time is still to come, otherwise tomorrow', () => {
    expect(at('20:00', 2027, 0, 5, 19, 59, 59)).toBe(address('2000', '20270105'))
    expect(at('20:00', 2027, 0, 5, 20, 0, 0)).toBe(address('2000', '20270106'))
    expect(at('20:00', 2027, 0, 5, 23, 0)).toBe(address('2000', '20270106'))
  })

  it('goes by the phone\'s own date, not the 03:00 rule', () => {
    expect(at('20:00', 2027, 0, 5, 1, 30)).toBe(address('2000', '20270105'))
  })

  it('00:00 is always tomorrow, and 23:59 is today until then', () => {
    expect(at('00:00', 2027, 0, 5, 0, 0)).toBe(address('0000', '20270106'))
    expect(at('00:00', 2027, 0, 5, 12)).toBe(address('0000', '20270106'))
    expect(at('23:59', 2027, 0, 5, 23, 58)).toBe(address('2359', '20270105'))
    expect(at('23:59', 2027, 0, 5, 23, 59)).toBe(address('2359', '20270106'))
  })

  it('29 February and 31 December', () => {
    expect(at('08:00', 2028, 1, 28, 9)).toBe(address('0800', '20280229'))
    expect(at('08:00', 2028, 1, 29, 7)).toBe(address('0800', '20280229'))
    expect(at('08:00', 2028, 1, 29, 9)).toBe(address('0800', '20280301'))
    expect(at('08:00', 2027, 1, 28, 9)).toBe(address('0800', '20270301'))
    expect(at('08:00', 2027, 11, 31, 9)).toBe(address('0800', '20280101'))
  })

  it.each(['', '8:00', '24:00', '12:60', '20:00:00', '20.00', ' 20:00', 'x'])('"%s" is not a real time', (time) => {
    expect(at(time, 2027, 0, 5, 12)).toBeNull()
  })
})

describe('a tap on "Add to my calendar"', () => {
  let steps: string[]
  let worker: boolean[] // its answers, in order
  let clock: number
  let gate: ReturnType<typeof createWriteGate>
  let adding: ReturnType<typeof createAdding>

  beforeEach(() => {
    steps = []
    worker = []
    clock = 10_000
    gate = createWriteGate()
    adding = createAdding({
      savesDone: gate.savesDone,
      canMakeFile: async () => {
        steps.push('ask')
        return worker.shift() ?? true
      },
      open: (address) => steps.push(`open ${address}`),
      show: (message) => { if (message) steps.push(message) },
      now: () => new Date(2027, 0, 5, 12),
      clock: () => clock,
    })
  })
  const OPENED = 'open ./daily-check-in.ics?time=2000&start=20270105'

  it('asks the worker again, then opens the address', async () => {
    await adding.tap('20:00')
    expect(steps).toEqual(['ask', OPENED])
  })

  it('without a time: says so, and asks and opens nothing', async () => {
    await adding.tap('')
    expect(steps).toEqual([NO_TIME])
  })

  it('the worker went away since the page opened: the page stays, and says so', async () => {
    expect(await offerButton(IPHONE, async () => true, true)).toBe(true)
    worker = [false]
    await adding.tap('20:00')
    expect(steps).toEqual(['ask', NOT_ADDED])
  })

  it('two quick taps open it once', async () => {
    await Promise.all([adding.tap('20:00'), adding.tap('20:00')])
    clock += 300
    await adding.tap('20:00')
    expect(steps).toEqual(['ask', OPENED])
  })

  it('works again on coming back to the page, or after a short while', async () => {
    await adding.tap('20:00')
    adding.cameBack()
    await adding.tap('20:00')
    clock += OPENING_MS
    await adding.tap('20:00')
    expect(steps.filter((step) => step === OPENED)).toHaveLength(3)
  })

  it('a double tap says a message once, and a later tap says it again', async () => {
    await adding.tap('')
    clock += MESSAGE_MS - 1
    await adding.tap('')
    expect(steps).toEqual([NO_TIME])
    clock += 1
    await adding.tap('')
    expect(steps).toEqual([NO_TIME, NO_TIME])
  })

  it('waits for a save in progress, whether it works or fails, and the gate stays open', async () => {
    for (const end of ['works', 'fails'] as const) {
      steps.length = 0
      adding.cameBack()
      let finish = () => {}
      const saving = gate.run(() => new Promise<void>((resolve, reject) => { finish = end === 'works' ? resolve : () => reject(new Error('no')) }))
      saving.catch(() => {})
      const tapped = adding.tap('20:00')
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(steps, end).toEqual([]) // not even asked yet
      finish()
      await tapped
      expect(steps, end).toEqual(['ask', OPENED])
    }
    expect(await gate.run(async () => 'saved')).toBe('saved')
  })

  it('does nothing if the page was left meanwhile', async () => {
    const tapped = adding.tap('20:00')
    adding.close()
    await tapped
    expect(steps).toEqual(['ask'])
  })

  it('"now" is the moment of the tap', async () => {
    let now = new Date(2027, 0, 5, 19, 59, 59)
    const opened: string[] = []
    const slow = createAdding({
      savesDone: async () => { now = new Date(2027, 0, 5, 20, 0, 2) },
      canMakeFile: async () => true, open: (address) => opened.push(address), show: () => {}, now: () => now, clock: () => clock,
    })
    await slow.tap('20:00')
    expect(opened).toEqual(['./daily-check-in.ics?time=2000&start=20270105'])
  })
})
