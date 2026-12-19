import { describe, it, expect } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import type { Questionnaire } from '../questions/types.ts'
import { scopeFor, showsTestBanner } from './scope.ts'

const realFile: Questionnaire = { ...placeholderQuestionnaire, instrumentId: 'instrument-a', mode: 'licensed' }

describe('scopeFor and showsTestBanner', () => {
  it('placeholder items: test answers, and the TEST ITEMS banner shows', () => {
    expect(scopeFor(placeholderQuestionnaire)).toEqual({ dataset: 'test', instrumentId: 'placeholder' })
    expect(showsTestBanner(placeholderQuestionnaire)).toBe(true)
  })

  it('a real file: real answers under its instrumentId, and no banner', () => {
    expect(scopeFor(realFile)).toEqual({ dataset: 'real', instrumentId: 'instrument-a' })
    expect(showsTestBanner(realFile)).toBe(false)
  })
})
