import { describe, it, expect } from 'vitest'
import { isBleedingValue, isRatingValue, isValidDate, isValidItemId } from './validate.ts'

describe('isValidDate', () => {
  it('accepts real dates written as YYYY-MM-DD, including 29 Feb in a leap year', () => {
    expect(isValidDate('2026-12-18')).toBe(true)
    expect(isValidDate('2028-02-29')).toBe(true)
  })

  it('refuses impossible dates and other formats', () => {
    for (const bad of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-1-5', '18/12/2026', '', 20261218, null]) {
      expect(isValidDate(bad)).toBe(false)
    }
  })
})

describe('isValidItemId', () => {
  it('accepts item01 to item14 only', () => {
    expect(isValidItemId('item01')).toBe(true)
    expect(isValidItemId('item14')).toBe(true)
    for (const bad of ['item00', 'item15', 'item1', 'ITEM01', '', 1]) {
      expect(isValidItemId(bad)).toBe(false)
    }
  })
})

describe('isRatingValue', () => {
  it('accepts whole numbers 1 to 6', () => {
    for (const v of [1, 2, 3, 4, 5, 6]) expect(isRatingValue(v)).toBe(true)
  })

  it('refuses 0 and everything else', () => {
    for (const bad of [0, 7, -1, 2.5, '3', null, undefined, NaN]) {
      expect(isRatingValue(bad)).toBe(false)
    }
  })
})

describe('isBleedingValue', () => {
  it('accepts none, spotting and bleeding only', () => {
    for (const v of ['none', 'spotting', 'bleeding']) expect(isBleedingValue(v)).toBe(true)
    for (const bad of ['', 'period', 0, null]) expect(isBleedingValue(bad)).toBe(false)
  })
})
