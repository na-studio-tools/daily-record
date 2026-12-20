import { describe, it, expect } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import {
  buildSteps, emptySteps, EMPTY_DAY, firstUnansweredKey, isAnswered, showsBackupReminder, tapAnswer,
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
    expect(showsBackupReminder(steps, steps[0].key)).toBe(true)
  })

  it('shows on "Done for today"', () => {
    expect(showsBackupReminder(steps, 'done')).toBe(true)
  })

  it('never shows on any other question screen', () => {
    const others = steps.slice(1)
    expect(others.length).toBeGreaterThan(10)
    for (const step of others) expect(showsBackupReminder(steps, step.key)).toBe(false)
  })

  it('the first screen is the same after a Yes adds the extra bleeding questions', () => {
    const withYes = buildSteps(q, day({ bleeding: { anyBleeding: true, value: null, periodStart: null } }))
    expect(showsBackupReminder(withYes, 'anyBleeding')).toBe(true)
    expect(showsBackupReminder(withYes, withYes[1].key)).toBe(false)
  })
})
