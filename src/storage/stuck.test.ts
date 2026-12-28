// D147: the 5 second watch. Every save here is made up.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWriteGate } from './connection.ts'
import { createStuckWatch, STUCK_AFTER_MS } from './stuck.ts'

const never = () => new Promise<void>(() => {})

function set() {
  const listeners: (() => void)[] = []
  const page = { visibilityState: 'visible', addEventListener: (_: string, run: () => void) => listeners.push(run) }
  const become = (state: string) => {
    page.visibilityState = state
    for (const run of listeners) run()
  }
  const gate = createWriteGate()
  const alarm = vi.fn()
  const watch = createStuckWatch(page as unknown as Document, gate, alarm)
  return { page, become, gate, alarm, watch }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('a save or read that never finishes', () => {
  it('sets off the alarm once, at 5 seconds and not before', async () => {
    const { watch, alarm } = set()
    watch(never())
    expect(STUCK_AFTER_MS).toBe(5000)
    await pass(4999)
    expect(alarm).not.toHaveBeenCalled()
    await pass(1)
    expect(alarm).toHaveBeenCalledTimes(1)
    await pass(60_000)
    expect(alarm).toHaveBeenCalledTimes(1)
  })

  it('one that finishes or fails in time never does', async () => {
    const { watch, alarm } = set()
    watch(new Promise<void>((resolve) => setTimeout(resolve, 4900)))
    watch(new Promise<void>((_, reject) => setTimeout(() => reject(new Error('made-up failure')), 4900)))
    await pass(60_000)
    expect(alarm).not.toHaveBeenCalled()
  })

  it('nor does one that is no longer watched', async () => {
    const { watch, alarm } = set()
    const stop = watch(never())
    await pass(3000)
    stop()
    await pass(60_000)
    expect(alarm).not.toHaveBeenCalled()
  })
})

describe('only time on screen counts', () => {
  it('nothing counts while the app is in the background', async () => {
    const { watch, alarm, become } = set()
    watch(never())
    become('hidden')
    await pass(60_000)
    expect(alarm).not.toHaveBeenCalled()
  })

  it('coming back starts again from zero', async () => {
    const { watch, alarm, become } = set()
    watch(never())
    await pass(4500)
    become('hidden')
    await pass(20_000)
    become('visible')
    await pass(4900)
    expect(alarm).not.toHaveBeenCalled()
    await pass(1000)
    expect(alarm).toHaveBeenCalledTimes(1)
  })

  it('also when the phone froze the app, so that no timer ran in the background', async () => {
    const { watch, alarm, become } = set()
    watch(never())
    await pass(4500)
    become('hidden')
    become('visible') // hours later, but not one timer ran in between
    await pass(4900)
    expect(alarm).not.toHaveBeenCalled()
  })
})

describe('a restore has no limit', () => {
  it('a long one never sets off the alarm, nor does an answer waiting behind it', async () => {
    const { watch, alarm, gate } = set()
    let endRestore = () => {}
    const restore = gate.run(() => new Promise<void>((resolve) => { endRestore = resolve }), 'long')
    watch(never()) // an answer tapped, or a day opened, during the restore
    await pass(10 * 60_000)
    expect(alarm).not.toHaveBeenCalled()

    endRestore()
    await restore
    await pass(4500)
    expect(alarm).not.toHaveBeenCalled() // its own 5 seconds start only now
    await pass(1000)
    expect(alarm).toHaveBeenCalledTimes(1)
  })

  it('the same if the restore fails', async () => {
    const { watch, alarm, gate } = set()
    gate.run(() => new Promise((_, reject) => setTimeout(() => reject(new Error('made-up failure')), 20_000)), 'long').catch(() => {})
    watch(never())
    await pass(24_000)
    expect(alarm).not.toHaveBeenCalled()
    await pass(2000)
    expect(alarm).toHaveBeenCalledTimes(1)
  })

  it('a save that got stuck before the restore began still counts', async () => {
    const { watch, alarm, gate } = set()
    watch(never())
    void gate.run(never, 'long')
    await pass(5000)
    expect(alarm).toHaveBeenCalledTimes(1)
  })
})

it('after the alarm has closed the gate, no new save starts, even once the stuck one finishes', async () => {
  const gate = createWriteGate()
  const page = { visibilityState: 'visible', addEventListener: () => {} } as unknown as Document
  const watch = createStuckWatch(page, gate, () => void gate.close())
  let finish = () => {}
  watch(gate.run(() => new Promise<void>((resolve) => { finish = resolve })))
  await pass(5000)
  finish()
  await pass(0)
  const write = vi.fn(async () => {})
  await expect(gate.run(write)).rejects.toThrow()
  expect(write).not.toHaveBeenCalled()
})
