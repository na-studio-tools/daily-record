// The two fonts are chosen once, while "Loading…" shows, and never swapped later.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseFonts, FONT_WAIT_MS, FONTS } from './fonts.ts'

const [LITERATA, NANUM] = FONTS
const face = [{} as FontFace]

function set(load: (font: string) => Promise<FontFace[]>) {
  const marks: string[] = []
  const chosen = vi.fn()
  void chooseFonts({ load }, { add: (...names) => marks.push(...names) }).then(chosen)
  return { marks, chosen }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('chooseFonts', () => {
  it('uses both fonts, and carries on at once when they are ready', async () => {
    const { marks, chosen } = set(async () => face)
    await vi.advanceTimersByTimeAsync(0)
    expect(chosen).toHaveBeenCalled()
    expect(marks).toEqual([LITERATA.mark, NANUM.mark])
  })

  it('waits half a second at most, and never uses a font that arrives later', async () => {
    expect(FONT_WAIT_MS).toBe(500)
    let arrive: (faces: FontFace[]) => void = () => {}
    const { marks, chosen } = set((font) => (font === LITERATA.font ? new Promise((resolve) => { arrive = resolve }) : Promise.resolve(face)))
    await vi.advanceTimersByTimeAsync(499)
    expect(chosen).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(chosen).toHaveBeenCalled()
    arrive(face)
    await vi.advanceTimersByTimeAsync(1000)
    expect(marks).toEqual([NANUM.mark])
  })

  it('a missing font leaves only its own fallback, and never stops the app opening', async () => {
    const missing = [() => Promise.reject(new Error('made-up failure')), async () => [], () => { throw new Error('made-up failure') }]
    for (const fail of missing) {
      const { marks, chosen } = set((font) => (font === NANUM.font ? fail() : Promise.resolve(face)))
      await vi.advanceTimersByTimeAsync(0)
      expect(chosen).toHaveBeenCalled()
      expect(marks).toEqual([LITERATA.mark])
    }
  })

  it('a browser that cannot load fonts this way still opens the app', async () => {
    await expect(chooseFonts(undefined, { add: () => { throw new Error('not expected') } })).resolves.toBeUndefined()
  })
})
