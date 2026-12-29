// The words of a note while the app is open (D255, D256). All words are made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Dataset, NoteRecord } from '../storage/db.ts'
import { openTrackerDB } from '../storage/db.ts'
import { getNote, NOTE_LIMIT, saveNote } from '../storage/notes.ts'
import { createNotes, LONGEST_WAIT_MS, PAUSE_MS, type Notes } from './noteEditor.ts'
import { createRescue, heldKey, type HeldNote } from './rescue.ts'

const DAY = '2026-12-18'
const NEXT = '2026-12-19'
const DB = 'made-up-db'

function tabStorage(works = true) {
  const kept = new Map<string, string>()
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { if (!works) throw new Error('full'); kept.set(key, value) },
    removeItem: (key: string) => { kept.delete(key) },
  }
}

// A made-up database whose saves end when the test says so.
function setUp(first: NoteRecord[] = [], tab = tabStorage()) {
  const stored = new Map(first.map((note) => [`${note.dataset}|${note.date}`, note]))
  const saves: { text: string; dataset: Dataset; date: string; visit: Date; at: string; works: () => Promise<void>; fails: () => Promise<void> }[] = []
  const cannotRead = vi.fn()
  const changed = vi.fn()
  let clock = 0
  const make = () => createNotes({
    read: async (dataset, date) => stored.get(`${dataset}|${date}`),
    save: (dataset, date, text, visit, now) => new Promise((resolve, reject) => {
      const settle = async (end: () => void) => { end(); for (let i = 0; i < 9; i++) await Promise.resolve() }
      const at = now.toISOString()
      const write = () => {
        const old = stored.get(`${dataset}|${date}`)
        if (text === '') stored.delete(`${dataset}|${date}`)
        else stored.set(`${dataset}|${date}`, { dataset, date, text, firstSavedAt: old?.firstSavedAt ?? at, lastEditedAt: at })
        resolve(stored.get(`${dataset}|${date}`))
      }
      saves.push({ text, dataset, date, visit, at, works: () => settle(write), fails: () => settle(() => reject(new Error('made-up'))) })
    }),
    cannotRead,
    changed,
    rescue: createRescue(() => tab, DB),
    now: () => new Date(Date.UTC(2026, 11, 18, 20, 0, clock++)),
  })
  return { notes: make(), reload: () => { vi.clearAllTimers(); return make() }, /* the old page is gone */ stored, saves, tab, cannotRead, changed, held: () => JSON.parse(tab.kept.get(heldKey(DB)) ?? 'null') as HeldNote[] | null }
}
const record = (text: string, lastEditedAt = '2026-12-18T10:00:00.000Z', dataset: Dataset = 'real', date = DAY): NoteRecord =>
  ({ dataset, date, text, firstSavedAt: '2026-12-18T09:00:00.000Z', lastEditedAt })

const open = async (notes: Notes, date = DAY, dataset: Dataset = 'real') => {
  const note = notes.of(dataset, date)
  await note.read()
  return note
}
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('when it saves', () => {
  it('shortly after typing stops, once', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    for (const text of ['S', 'Sl', 'Slept']) {
      note.typed(text)
      vi.advanceTimersByTime(PAUSE_MS - 1)
    }
    expect(saves).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(saves.map((save) => save.text)).toEqual(['Slept'])
  })

  it('now and then during typing without a pause', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    for (let ms = 0; ms < LONGEST_WAIT_MS; ms += 100) {
      note.typed(`typed for ${ms}`)
      vi.advanceTimersByTime(100)
    }
    expect(saves).toHaveLength(1)
  })

  it('at once on leaving, and not again if nothing has changed', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    note.typed('Slept badly')
    note.leave()
    expect(saves.map((save) => save.text)).toEqual(['Slept badly'])
    note.leave()
    vi.runAllTimers()
    expect(saves).toHaveLength(1)
    await saves[0].works()
    notes.saveAll()
    expect(saves).toHaveLength(1)
  })

  it('always for its own day and set, also after another day has opened', async () => {
    const { notes, saves } = setUp()
    const [one, two, test] = [await open(notes), await open(notes, NEXT), await open(notes, DAY, 'test')]
    one.typed('one')
    two.typed('two')
    test.typed('test')
    vi.runAllTimers()
    expect(saves.map(({ dataset, date, text }) => [dataset, date, text])).toEqual([['real', DAY, 'one'], ['real', NEXT, 'two'], ['test', DAY, 'test']])
  })

  it('words typed during a save are saved after it, and an older text typed back too', async () => {
    const { notes, saves, stored } = setUp([record('first')])
    const note = await open(notes)
    note.typed('second')
    note.save()
    note.typed('first') // back to what is stored now, but not once the save has ended
    expect(note.line()).toBeNull()
    await saves[0].works()
    expect(note.line()).toBeNull()
    vi.runAllTimers()
    await saves[1].works()
    expect(stored.get(`real|${DAY}`)?.text).toBe('first')
    expect(note.line()).toBe('saved')
  })

  it('one visit until the page is left', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    note.typed('one'); note.save(); await saves[0].works()
    note.typed('two'); note.save(); await saves[1].works()
    expect(saves[1].visit).toEqual(saves[0].visit)
    note.leave()
    note.typed('three'); note.save()
    expect(saves[2].visit > saves[0].visit).toBe(true)
  })
})

describe('"✓ Saved" (never before it has worked)', () => {
  it('shows only when the words in the box are exactly the stored ones', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    expect(note.line()).toBeNull() // no note: nothing is claimed
    note.typed('Slept')
    expect(note.line()).toBeNull()
    vi.runAllTimers()
    expect(note.line()).toBeNull() // still saving
    await saves[0].works()
    expect(note.line()).toBe('saved')
    note.typed('Slept b')
    expect(note.line()).toBeNull()
  })

  it('an older save that works says nothing about the newer words', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    note.typed('one'); note.save()
    note.typed('two'); note.save()
    await saves[0].works()
    expect(note.line()).toBeNull()
    await saves[1].works()
    expect(note.line()).toBe('saved')
  })

  it('"✓ Note removed" only after clearing, once that is stored, and only in this visit', async () => {
    const { notes, saves } = setUp([record('Slept badly')])
    const note = await open(notes)
    expect(note.line()).toBe('saved')
    note.typed('')
    expect(note.line()).toBeNull()
    note.save()
    expect(note.line()).toBeNull()
    await saves[0].works()
    expect(note.line()).toBe('removed')
    note.leave()
    expect(note.line()).toBeNull()
  })
})

describe('a save that fails never loses words', () => {
  it('they stay in the box, also after leaving and opening the page again', async () => {
    const { notes, saves } = setUp([record('old')])
    const note = await open(notes)
    note.typed('new words')
    note.save()
    await saves[0].fails()
    expect(note.problem()).toEqual({ kind: 'not-saved' })
    expect(note.line()).toBeNull()
    note.leave() // tries again
    await saves[1].fails()
    await note.read()
    expect(note.text()).toBe('new words')
    expect(notes.problems('real')).toEqual([{ date: DAY, problem: { kind: 'not-saved' } }])
    expect(notes.problems('test')).toEqual([])
    note.save() // "Try again"
    await saves[2].works()
    expect(note.problem()).toBeNull()
    expect(note.line()).toBe('saved')
  })

  it('the message stays while it tries again, until it has worked', async () => {
    const { notes, saves } = setUp()
    const note = await open(notes)
    note.typed('one'); note.save(); await saves[0].fails()
    note.typed('one two')
    expect(note.problem()).toEqual({ kind: 'not-saved' })
    vi.runAllTimers()
    expect(note.problem()).toEqual({ kind: 'not-saved' })
    await saves[1].works()
    expect(note.problem()).toBeNull()
  })

  it('clearing that fails says something else, and putting the words back is no problem', async () => {
    const { notes, saves } = setUp([record('old')])
    const note = await open(notes)
    note.typed(''); note.save(); await saves[0].fails()
    expect(note.problem()).toEqual({ kind: 'not-removed' })
    note.typed('old')
    expect(note.problem()).toBeNull()
    expect(note.line()).toBe('saved')
  })

  it('too long: says by how much, saves nothing, cuts nothing', async () => {
    const { notes, saves } = setUp([record('old')])
    const note = await open(notes)
    const long = 'a'.repeat(NOTE_LIMIT + 120)
    note.typed(long)
    expect(note.problem()).toEqual({ kind: 'too-long', over: 120 })
    note.leave()
    vi.runAllTimers()
    expect(saves).toHaveLength(0)
    expect(note.text()).toBe(long)
    note.typed(long.slice(120))
    vi.runAllTimers()
    await saves[0].works()
    expect(note.problem()).toBeNull()
  })

  it('a reading never replaces words that aren\'t saved, or that were typed meanwhile', async () => {
    const { notes, saves } = setUp([record('old')])
    const note = await open(notes)
    note.typed('new')
    const reading = note.read()
    await reading
    expect(note.text()).toBe('new')
    const again = note.read()
    note.save()
    await saves[0].works()
    await again
    expect(note.text()).toBe('new')
  })
})

describe('the temporary copy, over a reload (D256)', () => {
  it('is only written when the app has to reload with unsaved words', async () => {
    const { notes, saves, held, tab } = setUp()
    const setItem = vi.spyOn(tab, 'setItem')
    const note = await open(notes)
    note.typed('one'); note.save(); await saves[0].works()
    note.typed('two'); note.leave(); await saves[1].fails()
    expect(setItem).not.toHaveBeenCalled()
    expect(notes.hold()).toBe(true)
    expect(held()).toEqual([{ dataset: 'real', date: DAY, text: 'two', basis: saves[0].at, mine: [saves[1].at] }])
  })

  it('nothing unsaved: nothing is written', async () => {
    const { notes, saves, held, tab } = setUp()
    const note = await open(notes)
    note.typed('one'); note.save(); await saves[0].works()
    const setItem = vi.spyOn(tab, 'setItem')
    expect(notes.hold()).toBe(true)
    expect(setItem).not.toHaveBeenCalled()
    expect(held()).toBeNull()
  })

  it('after the reload the words are saved to their own day and set, and the copy is deleted only then', async () => {
    const it = setUp()
    ;(await open(it.notes)).typed('real words')
    ;(await open(it.notes, NEXT, 'test')).typed('test words')
    it.notes.hold()
    const after = it.reload()
    after.takeHeld()
    expect(after.isRunning()).toBe(true) // Home waits for it
    await flush()
    expect(it.saves.map(({ dataset, date, text }) => [dataset, date, text])).toEqual([['real', DAY, 'real words'], ['test', NEXT, 'test words']])
    expect(it.held()).toHaveLength(2)
    await it.saves[0].works()
    expect(it.held()?.map(({ dataset }) => dataset)).toEqual(['test'])
    await it.saves[1].works()
    expect(it.held()).toBeNull()
    expect(after.of('real', DAY).line()).toBe('saved')
    expect(after.isRunning()).toBe(false)
  })

  it('if that fails too, the words are in the box, the app says so, and the copy stays', async () => {
    const it = setUp()
    ;(await open(it.notes)).typed('words')
    it.notes.hold()
    const after = it.reload()
    after.takeHeld()
    await flush()
    await it.saves[0].fails()
    const note = after.of('real', DAY)
    expect([note.text(), note.problem()?.kind]).toEqual(['words', 'not-saved'])
    expect(it.held()).toHaveLength(1)
  })

  it('clearing the note deletes the copy at once', async () => {
    const it = setUp()
    ;(await open(it.notes)).typed('words')
    it.notes.hold()
    const after = it.reload()
    after.takeHeld()
    await flush()
    await it.saves[0].fails()
    after.of('real', DAY).typed('')
    expect(it.held()).toBeNull()
  })

  it('a stuck save of its own that worked after all is no surprise: the newer words are saved over it', async () => {
    const it = setUp([record('old')])
    const note = await open(it.notes)
    note.typed('one'); note.save()
    note.typed('one two')
    it.notes.hold()
    await it.saves[0].works()
    const after = it.reload()
    after.takeHeld()
    await flush()
    expect(it.saves[1].text).toBe('one two')
  })

  it('the same words are stored already: nothing is saved again', async () => {
    const it = setUp()
    const note = await open(it.notes)
    note.typed('one'); note.save()
    it.notes.hold()
    await it.saves[0].works()
    const after = it.reload()
    after.takeHeld()
    await flush()
    expect(it.saves).toHaveLength(1)
    expect(it.held()).toBeNull()
  })

  describe('the stored note has changed since', () => {
    const changed = async () => {
      const it = setUp([record('old')])
      ;(await open(it.notes)).typed('my words')
      it.notes.hold()
      it.stored.set(`real|${DAY}`, record('changed somewhere else', '2026-12-18T23:00:00.000Z'))
      const after = it.reload()
      after.takeHeld()
      await flush()
      return { ...it, after, note: after.of('real', DAY) }
    }

    it('it is never overwritten: both are kept, and the person chooses', async () => {
      const { saves, note, held } = await changed()
      vi.runAllTimers()
      expect(saves).toHaveLength(0)
      expect(note.text()).toBe('changed somewhere else')
      expect(note.problem()).toEqual({ kind: 'changed-elsewhere', words: 'my words' })
      expect(held()).toHaveLength(1)
    })

    it('"Add them" puts them below the note, and the copy goes once that is saved', async () => {
      const { saves, note, held } = await changed()
      note.addWords()
      expect(note.text()).toBe('changed somewhere else\n\nmy words')
      expect(held()).toHaveLength(1)
      await saves[0].works()
      expect(held()).toBeNull()
      expect(note.problem()).toBeNull()
    })

    it('"Leave them out" deletes them', async () => {
      const { saves, note, held } = await changed()
      note.dropWords()
      expect(held()).toBeNull()
      expect([note.text(), note.problem(), saves.length]).toEqual(['changed somewhere else', null, 0])
    })

    it('another reload before choosing keeps them, still marked', async () => {
      const { after, held } = await changed()
      const before = held()
      expect(after.hold()).toBe(true)
      expect(held()).toEqual(before)
    })
  })

  it('a note cleared before the reload is removed after it, but never one that changed since', async () => {
    const it = setUp([record('old')])
    ;(await open(it.notes)).typed('')
    it.notes.hold()
    expect(it.held()?.[0].text).toBe('')
    const after = it.reload()
    after.takeHeld()
    await flush()
    expect(it.saves[0].text).toBe('')

    it.stored.set(`real|${DAY}`, record('changed', '2026-12-18T23:00:00.000Z'))
    const later = it.reload()
    later.takeHeld()
    await flush()
    expect(it.saves).toHaveLength(1)
    expect(it.held()).toBeNull()
  })

  it('a restore drops it, and a real note that was open can never write again', async () => {
    const it = setUp()
    const real = await open(it.notes)
    const test = await open(it.notes, DAY, 'test')
    real.typed('real words')
    test.typed('test words')
    it.notes.hold()
    it.notes.restored()
    expect(it.held()).toBeNull()
    vi.runAllTimers()
    real.save()
    expect(it.saves.map(({ dataset }) => dataset)).toEqual(['test'])
    expect(it.notes.of('real', DAY).hasWords()).toBe(false)
  })

  it('can\'t be written, or is refused by the browser: says so', async () => {
    const it = setUp([], tabStorage(false))
    ;(await open(it.notes)).typed('words')
    expect(it.notes.hold()).toBe(false)
    expect(it.notes.unsaved().map(({ text }) => text)).toEqual(['words'])
    const refused = createRescue(() => { throw new Error('refused') }, DB)
    expect([refused.hold([{ dataset: 'real', date: DAY, text: 'x', basis: null, mine: [] }]), refused.held()]).toEqual([false, []])
  })

  it('ignores anything in it that isn\'t whole, and other databases\' copies', () => {
    const tab = tabStorage()
    const good = { dataset: 'real', date: DAY, text: 'x', basis: null, mine: [] }
    tab.kept.set(heldKey(DB), JSON.stringify([good, { ...good, dataset: 'other' }, { ...good, date: 'today' }, { ...good, text: 5 }, null]))
    expect(createRescue(() => tab, DB).held()).toEqual([good])
    expect(createRescue(() => tab, 'another-db').held()).toEqual([])
    tab.kept.set(heldKey(DB), 'not json')
    expect(createRescue(() => tab, DB).held()).toEqual([])
  })

  it('if the stored note can\'t be read, the words are kept for the next reload', async () => {
    const it = setUp()
    ;(await open(it.notes)).typed('words')
    it.notes.hold()
    const before = it.held()
    const cannotRead = vi.fn()
    const after = createNotes({
      read: async () => { throw new Error('made-up') }, save: vi.fn(), cannotRead, changed: () => {}, rescue: createRescue(() => it.tab, DB),
    })
    after.takeHeld()
    await flush()
    expect(cannotRead).toHaveBeenCalledOnce()
    after.hold()
    expect(it.held()).toEqual(before)
  })
})

it('with the real database: typed, saved, changed and cleared', async () => {
  vi.useRealTimers()
  globalThis.indexedDB = new IDBFactory()
  const db = await openTrackerDB()
  const notes = createNotes({
    read: (dataset, date) => getNote(db, dataset, date),
    save: (...note) => saveNote(db, ...note),
    cannotRead: () => {}, changed: () => {}, rescue: createRescue(() => tabStorage(), DB),
  })
  const note = await open(notes)
  note.typed('one'); note.save()
  note.typed('one two'); note.save()
  await note.settled()
  expect((await getNote(db, 'real', DAY))?.text).toBe('one two')
  expect(note.line()).toBe('saved')
  expect(await db.count('history')).toBe(1)
  note.leave()
  await new Promise((resolve) => setTimeout(resolve, 5))
  note.typed(' '); note.leave()
  await note.settled()
  expect(await getNote(db, 'real', DAY)).toBeUndefined()
  expect((await db.getAll('history')).map(({ newValue }) => newValue)).toEqual([{ hasNote: true }, null])
  db.close()
})
