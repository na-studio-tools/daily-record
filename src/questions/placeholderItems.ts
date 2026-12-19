// Made-up questions, safe to publish. They have the same structure as the
// real questionnaire (11 symptom items, then 3 impact items, each rated 1–6)
// but none of its wording. The real questions are never bundled into the
// build; they are loaded onto the device while the app is running.

import type { Question, Questionnaire } from './types.ts'

const SYMPTOM_COUNT = 11
const IMPACT_COUNT = 3

function makeItem(n: number, group: Question['group']): Question {
  const id = 'item' + String(n).padStart(2, '0') // 1 -> "item01"
  return { id, text: `Placeholder ${group} question ${n}`, group }
}

const items: Question[] = []
for (let n = 1; n <= SYMPTOM_COUNT; n++) {
  items.push(makeItem(n, 'symptom'))
}
for (let n = SYMPTOM_COUNT + 1; n <= SYMPTOM_COUNT + IMPACT_COUNT; n++) {
  items.push(makeItem(n, 'impact'))
}

export const placeholderQuestionnaire: Questionnaire = {
  instrumentId: 'placeholder',
  mode: 'placeholder',
  scale: {
    min: 1,
    max: 6,
    labels: [1, 2, 3, 4, 5, 6].map((n) => `Placeholder label ${n}`),
  },
  items,
}
