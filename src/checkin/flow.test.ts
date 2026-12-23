import { describe, it, expect } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import {
  barFill, buildSteps, dayWording, emptySteps, EMPTY_DAY, firstUnansweredKey, isAnswered, SAVES_NOTE, sectionNames, sectionOf,
  questionList, RECALL_NOTE, showsBackupReminder, showsPastDaysLink, showsSavesNote, tapAnswer,
  type DayAnswers,
} from './flow.ts'

const q = placeholderQuestionnaire
const day = (changes: Partial<DayAnswers> = {}): DayAnswers => ({
  ratings: {}, bleeding: { ...EMPTY_DAY.bleeding }, ...changes,
})
const keys = (answers: DayAnswers) => buildSteps(q, answers).map((s) => s.key)

describe('buildSteps', () => {
  it('without a Yes: the first bleeding question, then the 14 items (15 screens)', () => {
    expect(keys(day())).toEqual(['anyBleeding', ...q.items.map((i) => i.id)])
    const no = day({ bleeding: { anyBleeding: false, value: 'none', periodStart: null } })
    expect(keys(no)).toHaveLength(15)
    expect(keys(no)).not.toContain('periodStart')
  })

  it('the period-start question only appears after a bleeding Yes, after "Spotting or bleeding?"', () => {
    expect(keys(day())).not.toContain('periodStart')
    const yes = day({ bleeding: { anyBleeding: true, value: null, periodStart: null } })
    expect(keys(yes).slice(0, 3)).toEqual(['anyBleeding', 'bleedingKind', 'periodStart'])
    expect(keys(yes)).toHaveLength(17)
  })

  it('asks the period-start question after spotting as well as bleeding', () => {
    const spotting = day({ bleeding: { anyBleeding: true, value: 'spotting', periodStart: null } })
    expect(keys(spotting)).toContain('periodStart')
  })
})

describe('tapAnswer: tap-to-clear', () => {
  it('tapping a new value chooses it', () => {
    expect(tapAnswer(undefined, 3)).toBe(3)
    expect(tapAnswer(2, 5)).toBe(5)
  })

  it('tapping the chosen value again clears it to empty (null), never 0', () => {
    const cleared = tapAnswer(4, 4)
    expect(cleared).toBeNull()
    expect(cleared).not.toBe(0)
  })

  it('works the same for Yes/No answers', () => {
    expect(tapAnswer(true, true)).toBeNull()
    expect(tapAnswer(false, true)).toBe(true)
  })

  it('a cleared rating counts as empty, not as answered', () => {
    const step = buildSteps(q, day())[1]
    expect(isAnswered(step, day({ ratings: { item01: null } }))).toBe(false)
    expect(isAnswered(step, day({ ratings: { item01: 1 } }))).toBe(true)
  })
})

describe('firstUnansweredKey and emptySteps', () => {
  it('a new day opens at the first screen', () => {
    expect(firstUnansweredKey(buildSteps(q, day()), day())).toBe('anyBleeding')
  })

  it('opens at the first gap, even if later screens are answered', () => {
    const answers = day({
      bleeding: { anyBleeding: false, value: 'none', periodStart: null },
      ratings: { item01: 2, item02: 3, item04: 5 },
    })
    const steps = buildSteps(q, answers)
    expect(firstUnansweredKey(steps, answers)).toBe('item03')
    expect(emptySteps(steps, answers).map((s) => s.key)).toEqual([
      'item03', 'item05', 'item06', 'item07', 'item08', 'item09', 'item10', 'item11', 'item12', 'item13', 'item14',
    ])
  })

  it('after a Yes with nothing else answered, opens at "Spotting or bleeding?"', () => {
    const answers = day({ bleeding: { anyBleeding: true, value: null, periodStart: null } })
    expect(firstUnansweredKey(buildSteps(q, answers), answers)).toBe('bleedingKind')
  })

  it('a fully answered day opens at "done" with nothing empty', () => {
    const ratings = Object.fromEntries(q.items.map((i) => [i.id, 1 as const]))
    const answers = day({ ratings, bleeding: { anyBleeding: false, value: 'none', periodStart: null } })
    const steps = buildSteps(q, answers)
    expect(firstUnansweredKey(steps, answers)).toBe('done')
    expect(emptySteps(steps, answers)).toEqual([])
  })
})

describe('showsBackupReminder: where the backup reminder may appear (D69)', () => {
  const steps = buildSteps(q, day())

  it('shows on the first screen of the check-in', () => {
    expect(steps[0].key).toBe('anyBleeding')
    expect(showsBackupReminder(steps, steps[0].key, false)).toBe(true)
  })

  it('shows on "Done for today"', () => {
    expect(showsBackupReminder(steps, 'done', false)).toBe(true)
  })

  it('never shows on any other question screen', () => {
    const others = steps.slice(1)
    expect(others.length).toBeGreaterThan(10)
    for (const step of others) expect(showsBackupReminder(steps, step.key, false)).toBe(false)
  })

  it('never shows on a past day, not even at its end (D96)', () => {
    for (const key of [...steps.map((s) => s.key), 'done']) expect(showsBackupReminder(steps, key, true)).toBe(false)
  })

  it('the first screen is the same after a Yes adds the extra bleeding questions', () => {
    const withYes = buildSteps(q, day({ bleeding: { anyBleeding: true, value: null, periodStart: null } }))
    expect(showsBackupReminder(withYes, 'anyBleeding', false)).toBe(true)
    expect(showsBackupReminder(withYes, withYes[1].key, false)).toBe(false)
  })
})

describe('progress: sections and bar (D63, D94)', () => {
  const yes = day({ bleeding: { anyBleeding: true, value: null, periodStart: null } })
  const no = day({ bleeding: { anyBleeding: false, value: 'none', periodStart: null } })

  it('every screen is in the right section, follow-up questions included', () => {
    const names = buildSteps(q, yes).map(sectionOf)
    expect(names).toEqual([
      ...Array(3).fill('Bleeding'), ...Array(11).fill('Symptoms'), ...Array(3).fill('Impact'),
    ])
  })

  it('lists each section once, in the order of the screens', () => {
    expect(sectionNames(buildSteps(q, day()))).toEqual(['Bleeding', 'Symptoms', 'Impact'])
    // If the bleeding questions are ever moved to the end, the names follow.
    const [first, ...items] = buildSteps(q, day())
    expect(sectionNames([...items, first])).toEqual(['Symptoms', 'Impact', 'Bleeding'])
  })

  it('leaves room for the two follow-up questions, asked or not (D94)', () => {
    expect(barFill(q, 'anyBleeding')).toBeCloseTo(1 / 17)
    expect(barFill(q, 'item01')).toBeCloseTo(4 / 17)
  })

  it('always moves forwards on Next, after a Yes and after a No', () => {
    for (const answers of [day(), yes, no]) {
      const fills = buildSteps(q, answers).map((s) => barFill(q, s.key)!)
      for (let i = 1; i < fills.length; i++) expect(fills[i]).toBeGreaterThan(fills[i - 1])
    }
  })

  it('is full on the last screen only', () => {
    const fills = buildSteps(q, yes).map((s) => barFill(q, s.key))
    expect(fills.at(-1)).toBe(1)
    expect(fills.filter((f) => f === 1)).toHaveLength(1)
  })

  it('there is no bar on "Done for today"', () => {
    expect(barFill(q, 'done')).toBeNull()
  })

  it('the note shows on the first screen only, word for word', () => {
    expect(SAVES_NOTE).toBe('Every answer saves as soon as you tap it. You can stop at any time.')
    const steps = buildSteps(q, yes)
    expect(steps.filter((s) => showsSavesNote(steps, s.key)).map((s) => s.key)).toEqual(['anyBleeding'])
    expect(showsSavesNote(steps, 'done')).toBe(false)
  })
})

describe('past days: wording and link (D96)', () => {
  const steps = buildSteps(q, day())

  it('today keeps its wording', () => {
    expect(dayWording(null)).toEqual({
      anyBleeding: 'Did you have any bleeding or spotting today?',
      listHeading: 'All questions for today',
      doneHeading: 'Done for today',
      allAnswered: 'Every question for today has an answer.',
    })
  })

  it('a past day never says "today", in the app\'s own words', () => {
    const past = dayWording('Tuesday 22 December')
    expect(past).toEqual({
      anyBleeding: 'Did you have any bleeding or spotting on this day?',
      listHeading: 'All questions for Tuesday 22 December',
      doneHeading: 'Done for Tuesday 22 December',
      allAnswered: 'Every question for this day has an answer.',
    })
    const titles = questionList(steps, day(), past).map((e) => e.title)
    expect(titles[0]).toBe(past.anyBleeding)
    expect(titles.slice(1)).toEqual(q.items.map((i) => i.text)) // item wording unchanged
  })

  it('the note for a day with no record, word for word', () => {
    expect(RECALL_NOTE).toBe("Only fill in what you remember. It's fine to leave this day empty.")
  })

  it('the "Past days" link is on today\'s first screen and on both "Done" screens only', () => {
    const shown = (past: boolean) => [...steps.map((s) => s.key), 'done'].filter((k) => showsPastDaysLink(steps, k, past))
    expect(shown(false)).toEqual(['anyBleeding', 'done'])
    expect(shown(true)).toEqual(['done'])
  })
})
