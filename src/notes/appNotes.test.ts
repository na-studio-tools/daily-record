// The notes connected to a real (stand-in) database, the write gate and the watch
// (D42, D147, D255, D256). All notes are made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWriteGate, type WriteGate } from '../storage/connection.ts'
import { openTrackerDB, type TrackerDatabase } from '../storage/db.ts'
import { getNote, saveNote } from '../storage/notes.ts'
import { createStuckWatch } from '../storage/stuck.ts'
import { createAppNotes } from './appNotes.ts'
import type { Notes } from './noteEditor.ts'
import { createRescue, heldKey } from './rescue.ts'

const DAY = '2026-12-29'
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

function tab(refuses = false) {
  const kept = new Map<string, string>()
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuses) throw new Error('full')
      kept.set(key, value)
    },
    removeItem: (key: string) => void kept.delete(key),
  }
}

let db: TrackerDatabase
let gate: WriteGate
let storage: ReturnType<typeof tab>
let watched: Promise<unknown>[]
let cannotRead: ReturnType<typeof vi.fn<() => void>>
const open = (from: () => TrackerDatabase | null = () => db): Notes => createAppNotes({
  db: from, gate, cannotRead, changed: () => {}, rescue: createRescue(() => storage, 'made-up'),
  watch: (work) => {
    watched.push(work)
    return () => {}
  },
})
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
  gate = createWriteGate()
  storage = tab()
  watched = []
  cannotRead = vi.fn()
})
afterEach(() => db.close())

describe('a note is protected in the same way as an answer', () => {
  it('saves in its own day and set, through the gate, and every read and save is watched', async () => {
    const run = vi.spyOn(gate, 'run')
    const note = open().of('test', DAY)
    await note.read()
    expect(watched).toHaveLength(1)
    note.typed('Made-up words.')
    note.save()
    expect(watched).toHaveLength(2)
    await note.settled()
    expect(run).toHaveBeenCalledTimes(1)
    expect((await getNote(db, 'test', DAY))?.text).toBe('Made-up words.')
    expect(await getNote(db, 'real', DAY)).toBeUndefined()
    expect(note.line()).toBe('saved')
  })

  it('the gate waits for a note that is being saved, and refuses one afterwards: the words stay', async () => {
    const note = open().of('real', DAY)
    await note.read()
    note.typed('First.')
    note.save()
    expect(await gate.close()).toBe(true)
    expect((await getNote(db, 'real', DAY))?.text).toBe('First.')
    note.typed('Second.')
    note.save()
    await note.settled()
    expect(note.problem()).toEqual({ kind: 'not-saved' })
    expect(note.text()).toBe('Second.')
    expect((await getNote(db, 'real', DAY))?.text).toBe('First.')
  })

  it('a save that never finishes sets off the 5 second alarm', async () => {
    const alarm = vi.fn()
    vi.useFakeTimers()
    try {
      const page = { visibilityState: 'visible' as const, addEventListener: () => {} }
      const stuck = { get: async () => undefined } as unknown as TrackerDatabase
      const notes = createAppNotes({
        db: () => stuck, gate: { run: () => new Promise(() => {}) }, watch: createStuckWatch(page, gate, alarm), cannotRead, changed: () => {},
        rescue: createRescue(() => storage, 'made-up'),
      })
      const note = notes.of('real', DAY)
      await note.read()
      note.typed('Made-up words.')
      note.save()
      await vi.advanceTimersByTimeAsync(4900)
      expect(alarm).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200)
      expect(alarm).toHaveBeenCalledTimes(1)
      expect(notes.isRunning()).toBe(true) // Home waits for it, as for an answer
    } finally {
      vi.useRealTimers()
    }
  })

  it('before the database is open, a read fails instead of waiting for ever', async () => {
    await expect(open(() => null).of('real', DAY).read()).rejects.toThrow('not open')
  })
})

describe('over a reload (D256)', () => {
  async function failOne(text = 'Made-up unsaved words.') {
    const notes = open()
    notes.takeHeld()
    const note = notes.of('real', DAY)
    await note.read()
    await gate.close()
    note.typed(text)
    note.save()
    await note.settled()
    return notes
  }

  it('nothing is written until the app has to reload. Afterwards the words are saved and the copy is gone', async () => {
    const notes = await failOne()
    expect(storage.kept.size).toBe(0)
    expect(notes.hold()).toBe(true)
    expect([...storage.kept.keys()]).toEqual([heldKey('made-up')])

    gate = createWriteGate()
    const after = open()
    after.takeHeld()
    await settle()
    expect((await getNote(db, 'real', DAY))?.text).toBe('Made-up unsaved words.')
    expect(await getNote(db, 'test', DAY)).toBeUndefined()
    expect(storage.kept.size).toBe(0)
  })

  it('a second reload before the words could be taken leaves the copy as it is', async () => {
    expect((await failOne()).hold()).toBe(true)
    const copy = storage.kept.get(heldKey('made-up'))
    const again = open()
    expect(again.hold()).toBe(true)
    expect(storage.kept.get(heldKey('made-up'))).toBe(copy)
  })

  it('says so if the copy can\'t be written', async () => {
    storage = tab(true)
    const notes = await failOne()
    expect(notes.hold()).toBe(false)
    expect(notes.unsaved()).toMatchObject([{ date: DAY, text: 'Made-up unsaved words.' }])
  })

  it('a note that was changed since is never overwritten, and the words are offered', async () => {
    ;(await failOne()).hold()
    const later = new Date(Date.now() + 1000)
    await saveNote(db, 'real', DAY, 'From another copy.', later, later)
    gate = createWriteGate()
    const after = open()
    after.takeHeld()
    await settle()
    expect((await getNote(db, 'real', DAY))?.text).toBe('From another copy.')
    expect(after.problems('real')).toEqual([{ date: DAY, problem: { kind: 'changed-elsewhere', words: 'Made-up unsaved words.' } }])
  })

  it('if the stored note can\'t be read then, the app is told, and the words are still there to keep', async () => {
    ;(await failOne()).hold()
    const broken = { get: async () => { throw new Error('made-up failure') } } as unknown as TrackerDatabase
    const after = open(() => broken)
    after.takeHeld()
    await settle()
    expect(cannotRead).toHaveBeenCalledTimes(1)
    expect(after.unsaved()).toMatchObject([{ text: 'Made-up unsaved words.' }])
  })
})
