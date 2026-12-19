// Which set of answers a questionnaire's check-in uses (D6).
// The placeholder TEST items -> the test set. A real question file -> the
// real set, under that file's instrumentId.

import type { Questionnaire } from '../questions/types.ts'
import { TEST_SCOPE, type Scope } from './db.ts'

export function scopeFor(questionnaire: Questionnaire): Scope {
  if (questionnaire.mode === 'placeholder') return TEST_SCOPE
  return { dataset: 'real', instrumentId: questionnaire.instrumentId }
}

// The TEST ITEMS banner is shown only while the placeholder items are in use.
export function showsTestBanner(questionnaire: Questionnaire): boolean {
  return questionnaire.mode === 'placeholder'
}
