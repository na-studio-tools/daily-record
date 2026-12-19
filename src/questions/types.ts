// The shapes of the questionnaire data. These are types only: they help
// TypeScript catch mistakes and produce no code in the built app.

// Which part of the questionnaire an item belongs to.
export type QuestionGroup = 'symptom' | 'impact'

// "placeholder" = the made-up items in this repository.
// "licensed" = the real questions, loaded onto the device while the app runs.
export type QuestionnaireMode = 'placeholder' | 'licensed'

// One question.
export interface Question {
  id: string
  text: string
  group: QuestionGroup
}

// The rating scale used by every item. Ratings are whole numbers from min to max.
// labels (optional, D36): the words shown for each value, in order from min to
// max, so labels[0] is for 1 and labels[5] is for 6.
export interface RatingScale {
  min: number
  max: number
  labels?: string[]
}

// The whole questionnaire.
export interface Questionnaire {
  instrumentId: string
  mode: QuestionnaireMode
  scale: RatingScale
  items: Question[]
}
