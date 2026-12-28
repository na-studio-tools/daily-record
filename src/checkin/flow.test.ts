import { describe, it, expect } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import {
  buildSteps, dayWording, doneScreen, emptySteps, EMPTY_DAY, firstUnansweredKey, isAnswered, SAVES_NOTE, sectionBars, sectionOf,
  questionList, RECALL_NOTE, reminderPlace, showsPastDaysLink, showsSavesNote, tapAnswer,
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

describe('reminderPlace: where the backup reminder may appear (D69, D106)', () => {
  const steps = buildSteps(q, day())

  it('shows on the first screen of the check-in', () => {
    expect(steps[0].key).toBe('anyBleeding')
    expect(reminderPlace(steps, steps[0].key, false)).toBe('first')
  })

  it('shows on "Done for today"', () => {
    expect(reminderPlace(steps, 'done', false)).toBe('done')
  })

  it('never shows on any other question screen', () => {
    const others = steps.slice(1)
    expect(others.length).toBeGreaterThan(10)
    for (const step of others) expect(reminderPlace(steps, step.key, false)).toBeNull()
  })

  it('never shows on a past day, not even at its end (D96)', () => {
    for (const key of [...steps.map((s) => s.key), 'done']) expect(reminderPlace(steps, key, true)).toBeNull()
  })

  it('the first screen is the same after a Yes adds the extra bleeding questions', () => {
    const withYes = buildSteps(q, day({ bleeding: { anyBleeding: true, value: null, periodStart: null } }))
    expect(reminderPlace(withYes, 'anyBleeding', false)).toBe('first')
    expect(reminderPlace(withYes, withYes[1].key, false)).toBeNull()
  })
})

describe('progress: the three section bars (D63, D94, D186)', () => {
  const yes = day({ bleeding: { anyBleeding: true, value: null, periodStart: null } })
  const no = day({ bleeding: { anyBleeding: false, value: 'none', periodStart: null } })

  it('every screen is in the right section, follow-up questions included', () => {
    const names = buildSteps(q, yes).map(sectionOf)
    expect(names).toEqual([
      ...Array(3).fill('Bleeding'), ...Array(11).fill('Symptoms'), ...Array(3).fill('Impact'),
    ])
  })

  const fills = (key: string) => sectionBars(q, key)!.map((bar) => bar.fill)

  it('one bar for each section, in the order of the screens', () => {
    for (const step of buildSteps(q, yes)) {
      expect(sectionBars(q, step.key)!.map((bar) => bar.name)).toEqual(['Bleeding', 'Symptoms', 'Impact'])
    }
  })

  it('passed sections are full, later ones empty, and the current one is marked', () => {
    expect(sectionBars(q, 'item02')).toEqual([
      { name: 'Bleeding', fill: 1, isCurrent: false },
      { name: 'Symptoms', fill: 2 / 11, isCurrent: true },
      { name: 'Impact', fill: 0, isCurrent: false },
    ])
    expect(fills('item12')).toEqual([1, 1, 1 / 3])
  })

  it('leaves room for the two follow-up questions, asked or not (D94)', () => {
    expect(fills('anyBleeding')).toEqual([1 / 3, 0, 0])
    expect(fills('item01')).toEqual([1, 1 / 11, 0])
  })

  it('on Next, one bar always moves forwards and none moves back, after a Yes and after a No', () => {
    const total = (key: string) => fills(key).reduce((sum, fill) => sum + fill)
    for (const answers of [day(), yes, no]) {
      const all = buildSteps(q, answers).map((s) => s.key)
      for (let i = 1; i < all.length; i++) {
        expect(total(all[i])).toBeGreaterThan(total(all[i - 1]))
        fills(all[i]).forEach((fill, bar) => expect(fill).toBeGreaterThanOrEqual(fills(all[i - 1])[bar]))
      }
    }
  })

  it('all three are full on the last screen only', () => {
    const full = buildSteps(q, yes).filter((s) => fills(s.key).every((fill) => fill === 1))
    expect(full.map((s) => s.key)).toEqual(['item14'])
  })

  it('there are no bars on "Done"', () => {
    expect(sectionBars(q, 'done')).toBeNull()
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
    })
  })

  it('a past day never says "today", in the app\'s own words', () => {
    const past = dayWording('Tuesday 22 December')
    expect(past).toEqual({
      anyBleeding: 'Did you have any bleeding or spotting on this day?',
      listHeading: 'All questions for Tuesday 22 December',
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

describe('the words on "Done" (D186, D187)', () => {
  const ratings = Object.fromEntries(q.items.map((i) => [i.id, 1 as const]))
  const full = day({ ratings, bleeding: { anyBleeding: false, value: 'none', periodStart: null } })
  const without = (...ids: string[]) => day({ ...full, ratings: Object.fromEntries(Object.entries(ratings).filter(([id]) => !ids.includes(id))) })
  const no = day({ bleeding: { anyBleeding: false, value: 'none', periodStart: null } })
  const done = (answers: DayAnswers, notSaved: string[] = [], past = false) => doneScreen(buildSteps(q, answers), answers, notSaved, past)

  it('everything answered', () => {
    expect(done(full)).toMatchObject({ greeting: 'All done', allDone: true, line: 'Your answers for today are saved.', notSavedLine: null, emptyHeading: null })
    expect(done(full, [], true)).toMatchObject({ greeting: 'All done', line: 'Your answers for this day are saved.' })
  })

  it('some empty: listed, never "All done"', () => {
    const one = done(without('item03'))
    expect(one).toMatchObject({ greeting: "That's it for today", allDone: false, line: 'Your answers are saved. Partial days still count.', emptyHeading: 'One question is still empty' })
    expect(one.empty.map((s) => s.key)).toEqual(['item03'])
    expect(done(without('item03', 'item14')).emptyHeading).toBe('2 questions are still empty')
    expect(done(without('item03'), [], true).greeting).toBe("That's it for this day")
  })

  it('nothing answered: never says that answers are saved', () => {
    for (const past of [false, true]) {
      const nothing = done(day(), [], past)
      expect(nothing.greeting).toBe(past ? "That's it for this day" : "That's it for today")
      expect(nothing.line).toBe("Nothing is answered yet. It's fine to leave this day empty.")
      expect(nothing.emptyHeading).toBe('15 questions are still empty')
    }
    // One answer is enough to be something, bleeding included.
    expect(done(day({ ratings: { item05: 1 } })).line).toContain('Your answers are saved.')
    expect(done(no).line).toContain('Your answers are saved.')
  })

  it('a failed save: the box takes the place of "saved", and never "All done"', () => {
    const one = done(full, ['item14'])
    expect(one).toMatchObject({ greeting: "That's it for today", allDone: false, line: null, notSavedLine: "An answer wasn't saved. Tap the question to check it.", emptyHeading: null })
    expect(one.notSaved.map((s) => s.key)).toEqual(['item14'])
    expect(done(full, ['item14'], true).greeting).toBe("That's it for this day")
    const two = done(full, ['item14', 'item02'])
    expect(two.notSavedLine).toBe("2 answers weren't saved. Tap each question to check it.")
    expect(two.notSaved.map((s) => s.key)).toEqual(['item02', 'item14']) // in the order of the screens
  })

  it('a question in the box is not listed again as empty', () => {
    const both = done(without('item03', 'item14'), ['item14'])
    expect(both.empty.map((s) => s.key)).toEqual(['item03'])
    expect(both.emptyHeading).toBe('One question is still empty')
    expect(done(day(), ['item14']).line).toBeNull()
  })

  it('a follow-up question that is no longer asked is not in the box', () => {
    expect(done(full, ['periodStart'])).toMatchObject({ allDone: true, notSaved: [] })
  })
})
