import { describe, it, expect } from 'vitest'
import { loadQuestions } from './loadQuestions.ts'
import { placeholderQuestionnaire } from './placeholderItems.ts'

// A made-up "licensed" list for testing. It is NOT the real questionnaire.
// It has the required structure: item01–item11 "symptom", item12–item14 "impact".
function fakeLicensedList() {
  const items = []
  for (let n = 1; n <= 14; n++) {
    items.push({
      id: 'item' + String(n).padStart(2, '0'),
      text: `Test question ${n}`,
      group: n <= 11 ? 'symptom' : 'impact',
    })
  }
  return {
    instrumentId: 'test-instrument',
    mode: 'licensed',
    scale: { min: 1, max: 6 },
    items,
  }
}

function expectFailure(result: ReturnType<typeof loadQuestions>): string[] {
  expect(result.ok).toBe(false)
  return result.ok ? [] : result.errors
}

describe('placeholder items', () => {
  it('has 14 items: item01–item11 are symptom items, item12–item14 are impact items', () => {
    const items = placeholderQuestionnaire.items
    expect(items).toHaveLength(14)
    expect(items.map((i) => i.id)).toEqual([
      'item01', 'item02', 'item03', 'item04', 'item05', 'item06', 'item07',
      'item08', 'item09', 'item10', 'item11', 'item12', 'item13', 'item14',
    ])
    expect(items.slice(0, 11).every((i) => i.group === 'symptom')).toBe(true)
    expect(items.slice(11).every((i) => i.group === 'impact')).toBe(true)
  })

  it('uses placeholder mode and a 1–6 scale with 6 neutral placeholder labels', () => {
    expect(placeholderQuestionnaire.mode).toBe('placeholder')
    expect(placeholderQuestionnaire.scale).toEqual({
      min: 1,
      max: 6,
      labels: [
        'Placeholder label 1', 'Placeholder label 2', 'Placeholder label 3',
        'Placeholder label 4', 'Placeholder label 5', 'Placeholder label 6',
      ],
    })
  })
})

describe('loadQuestions in placeholder mode', () => {
  it('returns the placeholder questionnaire', () => {
    const result = loadQuestions('placeholder')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.questionnaire).toEqual(placeholderQuestionnaire)
    }
  })

  it('returns a copy, so changing the result cannot change the placeholders', () => {
    const result = loadQuestions('placeholder')
    if (!result.ok) throw new Error('expected success')
    result.questionnaire.items[0].text = 'changed'
    expect(placeholderQuestionnaire.items[0].text).not.toBe('changed')
  })

  it('refuses a list handed to it', () => {
    const errors = expectFailure(loadQuestions('placeholder', fakeLicensedList()))
    expect(errors[0]).toMatch(/does not take a question list/)
  })
})

describe('loadQuestions in licensed mode', () => {
  it('refuses when no list is provided', () => {
    const errors = expectFailure(loadQuestions('licensed'))
    expect(errors[0]).toMatch(/none was provided/)
  })

  it('refuses null', () => {
    expectFailure(loadQuestions('licensed', null))
  })

  it('accepts a valid list and returns a clean copy', () => {
    const raw = { ...fakeLicensedList(), extraField: 'ignored' }
    const result = loadQuestions('licensed', raw)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.questionnaire).toEqual(fakeLicensedList())
      expect('extraField' in result.questionnaire).toBe(false)
    }
  })

  it('refuses something that is not an object', () => {
    expectFailure(loadQuestions('licensed', 'not a list'))
    expectFailure(loadQuestions('licensed', []))
  })

  it('refuses a list whose mode is not "licensed"', () => {
    const raw = { ...fakeLicensedList(), mode: 'placeholder' }
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toContain('mode should be "licensed".')
  })

  it('refuses a missing instrumentId', () => {
    const raw = { ...fakeLicensedList(), instrumentId: '  ' }
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toContain('instrumentId is missing or empty.')
  })

  it('refuses "placeholder" as the instrumentId of a real file, in any capitals (D6)', () => {
    for (const instrumentId of ['placeholder', 'Placeholder', ' PLACEHOLDER ']) {
      const errors = expectFailure(loadQuestions('licensed', { ...fakeLicensedList(), instrumentId }))
      expect(errors).toContain('instrumentId "placeholder" is kept for the test items. Please use another name.')
    }
  })

  it('refuses a scale other than 1–6', () => {
    for (const scale of [{ min: 0, max: 6 }, { min: 1, max: 5 }, undefined]) {
      const raw = { ...fakeLicensedList(), scale }
      const errors = expectFailure(loadQuestions('licensed', raw))
      expect(errors).toContain('scale should be min 1, max 6.')
    }
  })

  it('accepts a list without scale labels, and adds none (labels are optional)', () => {
    const result = loadQuestions('licensed', fakeLicensedList())
    if (!result.ok) throw new Error('expected success')
    expect('labels' in result.questionnaire.scale).toBe(false)
  })

  it('accepts 6 scale labels and keeps them in order, trimmed', () => {
    const labels = ['  Label one', 'Label two', 'Label three', 'Label four', 'Label five', 'Label six  ']
    const raw = { ...fakeLicensedList(), scale: { min: 1, max: 6, labels } }
    const result = loadQuestions('licensed', raw)
    if (!result.ok) throw new Error('expected success: ' + result.errors.join(' '))
    expect(result.questionnaire.scale.labels).toEqual([
      'Label one', 'Label two', 'Label three', 'Label four', 'Label five', 'Label six',
    ])
  })

  it('refuses scale labels that are not exactly 6 non-empty pieces of text', () => {
    const six = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6']
    const badLabels = [
      six.slice(0, 5), // too few
      [...six, 'L7'], // too many
      ['L1', 'L2', '  ', 'L4', 'L5', 'L6'], // one empty
      ['L1', 'L2', 3, 'L4', 'L5', 'L6'], // one not text
      'L1 L2 L3 L4 L5 L6', // not a list
      null,
    ]
    for (const labels of badLabels) {
      const raw = { ...fakeLicensedList(), scale: { min: 1, max: 6, labels } }
      const errors = expectFailure(loadQuestions('licensed', raw))
      expect(errors).toContain(
        'scale labels should be exactly 6 non-empty pieces of text, one for each value 1 to 6.',
      )
    }
  })

  it('never quotes label text in error messages', () => {
    const raw = { ...fakeLicensedList(), scale: { min: 1, max: 6, labels: ['Secret label', ''] } }
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors.join(' ')).not.toContain('Secret label')
  })

  it('refuses an empty item list', () => {
    const raw = { ...fakeLicensedList(), items: [] }
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toContain('items is missing or empty.')
  })

  it('refuses too few items', () => {
    const raw = fakeLicensedList()
    raw.items.pop() // now 13 items
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual(['items should contain exactly 14 questions, but has 13.'])
  })

  it('refuses too many items', () => {
    const raw = fakeLicensedList()
    raw.items.push({ id: 'item15', text: 'Test question 15', group: 'impact' })
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual(['items should contain exactly 14 questions, but has 15.'])
  })

  it('refuses a wrong id', () => {
    const raw = fakeLicensedList()
    raw.items[2].id = 'q3'
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual(['Item 3 should have the id "item03".'])
  })

  it('refuses a repeated id', () => {
    const raw = fakeLicensedList()
    raw.items[1].id = 'item01'
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual(['Item 2 should have the id "item02".'])
  })

  it('refuses items in the wrong order', () => {
    const raw = fakeLicensedList()
    ;[raw.items[0], raw.items[1]] = [raw.items[1], raw.items[0]]
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual([
      'Item 1 should have the id "item01".',
      'Item 2 should have the id "item02".',
    ])
  })

  it('refuses a symptom item marked as impact', () => {
    const raw = fakeLicensedList()
    raw.items[10].group = 'impact' // item11 should be symptom
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual(['Item 11 should be in the "symptom" group.'])
  })

  it('refuses an impact item marked as symptom', () => {
    const raw = fakeLicensedList()
    raw.items[11].group = 'symptom' // item12 should be impact
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual(['Item 12 should be in the "impact" group.'])
  })

  it('refuses empty text and unknown groups, and reports every problem', () => {
    const raw = fakeLicensedList()
    raw.items[0].text = ''
    raw.items[1].group = 'other'
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors).toEqual([
      'Item 1 has missing or empty text.',
      'Item 2 has a group that is not "symptom" or "impact".',
    ])
  })

  it('never quotes question text in error messages', () => {
    const raw = fakeLicensedList()
    raw.items[0].group = 'other'
    raw.items[1].id = ''
    raw.items[2].id = 'wrong'
    raw.items[12].group = 'symptom'
    const errors = expectFailure(loadQuestions('licensed', raw))
    expect(errors.join(' ')).not.toContain('Test question')
  })
})
