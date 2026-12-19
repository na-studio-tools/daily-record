// Pure checks used before anything is saved. They never change anything.

import { EXPECTED_ITEMS } from '../questions/loadQuestions.ts'
import type { BleedingValue, RatingValue } from './db.ts'

// True for a real calendar date written as "YYYY-MM-DD", e.g. "2026-12-18".
// False for "2026-02-30", "2026-1-5" or anything else.
export function isValidDate(text: unknown): text is string {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [y, m, d] = text.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

const ITEM_IDS = new Set(EXPECTED_ITEMS.map((item) => item.id))

// True only for the 14 known item ids, item01 to item14.
export function isValidItemId(text: unknown): text is string {
  return typeof text === 'string' && ITEM_IDS.has(text)
}

// True for a whole number from 1 to 6. 0 is never a rating.
export function isRatingValue(value: unknown): value is RatingValue {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6
}

export function isBleedingValue(value: unknown): value is BleedingValue {
  return value === 'none' || value === 'spotting' || value === 'bleeding'
}
