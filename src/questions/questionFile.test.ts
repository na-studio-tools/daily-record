import { describe, it, expect } from 'vitest'
import { MAX_FILE_BYTES, readQuestionFile } from './questionFile.ts'

// A made-up file in the same shape as the template. NOT the real questionnaire.
function fileText(changes: Record<string, unknown> = {}): string {
  const items = []
  for (let n = 1; n <= 14; n++) {
    items.push({ id: 'item' + String(n).padStart(2, '0'), group: n <= 11 ? 'symptom' : 'impact', text: `Secret wording ${n}` })
  }
  return JSON.stringify({
    instrumentId: 'instrument-a',
    mode: 'licensed',
    scale: { min: 1, max: 6, labels: ['Secret label 1', 'L2', 'L3', 'L4', 'L5', 'L6'] },
    items,
    ...changes,
  }, null, 2)
}

const neverQuotes = (errors: string[]) => {
  const all = errors.join(' ')
  expect(all).not.toContain('Secret')
}

describe('readQuestionFile', () => {
  it('accepts a valid file and returns the checked questionnaire', () => {
    const result = readQuestionFile(fileText())
    if (!result.ok) throw new Error(result.errors.join(' '))
    expect(result.questionnaire.instrumentId).toBe('instrument-a')
    expect(result.questionnaire.items).toHaveLength(14)
    expect(result.questionnaire.scale.labels?.[0]).toBe('Secret label 1')
  })

  it('refuses text that is not valid JSON, without quoting it', () => {
    const broken = fileText().replace('"items"', 'items').replace(/,\n\s*"scale"/, '\n"scale"')
    const result = readQuestionFile(broken)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors[0]).toContain('could not be read as a question file')
      neverQuotes(result.errors)
    }
  })

  it('explains curly quote marks from a word processor', () => {
    const result = readQuestionFile(fileText().replace('"Secret wording 3"', '“Secret wording 3”'))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors[0]).toContain('curly quote marks')
      neverQuotes(result.errors)
    }
  })

  it('refuses an empty file and a file that is far too big', () => {
    expect(readQuestionFile('   ')).toEqual({ ok: false, errors: ['This file is empty.'] })
    expect(readQuestionFile(fileText(), MAX_FILE_BYTES + 1)).toEqual({
      ok: false, errors: ['This file is too big to be a question file.'],
    })
  })

  it('refuses a file with the wrong shape, naming problems by position only', () => {
    const items = JSON.parse(fileText()).items
    items[4].group = 'impact'
    items[7].text = ''
    const result = readQuestionFile(fileText({ items, mode: 'placeholder' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('mode should be "licensed".')
      expect(result.errors).toContain('Item 5 should be in the "symptom" group.')
      expect(result.errors).toContain('Item 8 has missing or empty text.')
      neverQuotes(result.errors)
    }
  })

  it('refuses bad labels without quoting them', () => {
    const result = readQuestionFile(fileText({ scale: { min: 1, max: 6, labels: ['Secret label', ''] } }))
    expect(result.ok).toBe(false)
    if (!result.ok) neverQuotes(result.errors)
  })
})
