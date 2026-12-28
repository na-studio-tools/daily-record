// D188: closing up the space around a question by just what is missing.

import { describe, expect, it } from 'vitest'
import { closeUp } from './spacing.ts'

const BAR = 700
const total = (answersEnd: number) => {
  const { above, below } = closeUp(answersEnd, BAR)
  return above + below
}

describe('closeUp', () => {
  it('fits: the full spacing', () => {
    expect(closeUp(638, BAR)).toEqual({ above: 0, below: 0 })
  })

  it('the limit is 12 above the bar: exactly 12 fits, a little less does not', () => {
    expect(total(688)).toBe(0)
    expect(total(689)).toBeCloseTo(1)
  })

  it('just misses: closes by just what is missing, so the last answer ends 12 above the bar', () => {
    for (const end of [690, 701.4, 720]) expect(end - total(end)).toBeCloseTo(BAR - 12)
  })

  it('80% is taken above the question and 20% below it', () => {
    const { above, below } = closeUp(698, BAR) // 10 missing
    expect(above).toBeCloseTo(8)
    expect(below).toBeCloseTo(2)
  })

  it('misses by more than 36: never closes more than that', () => {
    expect(total(724)).toBeCloseTo(36) // exactly 36 missing
    for (const end of [725, 733, 2000]) {
      expect(closeUp(end, BAR).above).toBeCloseTo(28.8)
      expect(closeUp(end, BAR).below).toBeCloseTo(7.2)
    }
  })
})
