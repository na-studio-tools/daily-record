// Gives the app a checked questionnaire.
//
// - "placeholder" mode returns the made-up items bundled with the app.
// - "licensed" mode needs the real list to be handed in while the app is
//   running (it is never bundled into the build). Without one, it refuses.
//
// This is a pure function: it only looks at what it is given, changes
// nothing else, and always returns a fresh copy.
//
// Error messages name items by position and id only. They never quote
// question text, so the real wording can't leak into an error report.

import { placeholderQuestionnaire } from './placeholderItems.ts'
import type { Question, QuestionGroup, Questionnaire, QuestionnaireMode } from './types.ts'

// Every rating in the app is stored as a whole number from 1 to 6.
export const SCALE_MIN = 1
export const SCALE_MAX = 6
// If labels are given, there must be one for each value: 6 labels.
export const LABEL_COUNT = SCALE_MAX - SCALE_MIN + 1

// Every questionnaire must have exactly these items, in this order:
// item01–item11 are "symptom", item12–item14 are "impact". Ratings are stored
// by item id and the report relies on these ids, so a list with different ids
// or groups is refused. Taken from the placeholder list so the two always match.
export const EXPECTED_ITEMS: ReadonlyArray<Pick<Question, 'id' | 'group'>> =
  placeholderQuestionnaire.items.map(({ id, group }) => ({ id, group }))

export type LoadResult =
  | { ok: true; questionnaire: Questionnaire }
  | { ok: false; errors: string[] }

export function loadQuestions(mode: QuestionnaireMode, provided?: unknown): LoadResult {
  if (mode === 'placeholder') {
    if (provided !== undefined) {
      return { ok: false, errors: ['Placeholder mode does not take a question list.'] }
    }
    return checkQuestionnaire(placeholderQuestionnaire, 'placeholder')
  }

  if (mode === 'licensed') {
    if (provided === undefined || provided === null) {
      return {
        ok: false,
        errors: ['Licensed mode needs a question list loaded onto the device, and none was provided.'],
      }
    }
    return checkQuestionnaire(provided, 'licensed')
  }

  return { ok: false, errors: ['Unknown questionnaire mode.'] }
}

// Checks something of unknown shape and, if it is valid, returns a clean copy
// holding only the expected fields. Collects every problem it finds.
function checkQuestionnaire(raw: unknown, expectedMode: QuestionnaireMode): LoadResult {
  const errors: string[] = []

  if (!isObject(raw)) {
    return { ok: false, errors: ['The question list is not in the expected format.'] }
  }

  // instrumentId
  const instrumentId = raw.instrumentId
  if (!isNonEmptyString(instrumentId)) {
    errors.push('instrumentId is missing or empty.')
  } else if (expectedMode === 'licensed' && instrumentId.trim().toLowerCase() === 'placeholder') {
    // 'placeholder' is kept for the TEST items, so real and test answers never mix (D6).
    errors.push('instrumentId "placeholder" is kept for the test items. Please use another name.')
  }

  // mode must match the mode that was asked for
  if (raw.mode !== expectedMode) {
    errors.push(`mode should be "${expectedMode}".`)
  }

  // scale must be exactly 1 to 6, because that is what the app stores
  const scale = raw.scale
  if (!isObject(scale) || scale.min !== SCALE_MIN || scale.max !== SCALE_MAX) {
    errors.push(`scale should be min ${SCALE_MIN}, max ${SCALE_MAX}.`)
  }

  // scale labels are optional (D36). If present: exactly 6 non-empty texts.
  // The error never quotes them, because they come from the licensed file.
  const labels = isObject(scale) ? scale.labels : undefined
  if (labels !== undefined) {
    if (!Array.isArray(labels) || labels.length !== LABEL_COUNT || !labels.every(isNonEmptyString)) {
      errors.push(`scale labels should be exactly ${LABEL_COUNT} non-empty pieces of text, one for each value ${SCALE_MIN} to ${SCALE_MAX}.`)
    }
  }

  // items
  const items: Question[] = []
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    errors.push('items is missing or empty.')
  } else {
    if (raw.items.length !== EXPECTED_ITEMS.length) {
      errors.push(`items should contain exactly ${EXPECTED_ITEMS.length} questions, but has ${raw.items.length}.`)
    }
    raw.items.forEach((item: unknown, index: number) => {
      const where = `Item ${index + 1}`
      const expected = EXPECTED_ITEMS[index] // undefined for extra items
      if (!isObject(item)) {
        errors.push(`${where} is not in the expected format.`)
        return
      }
      const { id, text, group } = item
      let itemOk = true
      if (!isNonEmptyString(id)) {
        errors.push(`${where} has a missing or empty id.`)
        itemOk = false
      } else if (expected && id !== expected.id) {
        // Checking each position's id also rules out repeated ids.
        errors.push(`${where} should have the id "${expected.id}".`)
        itemOk = false
      }
      if (!isNonEmptyString(text)) {
        errors.push(`${where} has missing or empty text.`)
        itemOk = false
      }
      if (!isGroup(group)) {
        errors.push(`${where} has a group that is not "symptom" or "impact".`)
        itemOk = false
      } else if (expected && group !== expected.group) {
        errors.push(`${where} should be in the "${expected.group}" group.`)
        itemOk = false
      }
      if (itemOk) {
        items.push({ id: id as string, text: (text as string).trim(), group: group as QuestionGroup })
      }
    })
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    questionnaire: {
      instrumentId: (instrumentId as string).trim(),
      mode: expectedMode,
      scale: {
        min: SCALE_MIN,
        max: SCALE_MAX,
        ...(labels !== undefined && { labels: (labels as string[]).map((l) => l.trim()) }),
      },
      items,
    },
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function isGroup(value: unknown): value is QuestionGroup {
  return value === 'symptom' || value === 'impact'
}
