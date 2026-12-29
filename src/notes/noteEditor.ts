// The words of each day's note while the app is open, and when they are saved (D255, D256).
// No screen code here: NotePage.tsx shows it, and app.tsx connects it to the database.
//
// A note saves shortly after typing stops, now and then during non-stop typing, and at once
// when the person leaves the page or the app. It always goes to the day and the set (test
// or real) it was opened for.
//
// The words live here, not on the page, so they are never lost because a page closed. If a
// save fails they stay, and the app says so until it has worked.

import type { Dataset, NoteRecord } from '../storage/db.ts'
import { isBlank, NOTE_LIMIT } from '../storage/notes.ts'
import type { HeldNote, Rescue } from './rescue.ts'

export const PAUSE_MS = 800 // after the last key
export const LONGEST_WAIT_MS = 5000 // while someone types without a pause

export type NoteProblem =
  | { kind: 'not-saved' }
  | { kind: 'not-removed' } // the box is empty, but the note is still stored
  | { kind: 'too-long'; over: number }
  | { kind: 'changed-elsewhere'; words: string } // unsaved words from before a reload, see takeHeld

export interface Note {
  dataset: Dataset
  date: string
  text(): string
  hasWords(): boolean
  isLoaded(): boolean
  // Reads the note from the database. Words that aren't saved yet are never replaced.
  read(): Promise<void>
  typed(text: string): void
  save(): void // now, if there is anything to save. Also "Try again".
  leave(): void // the page closes, or the app is left: saves, and ends this visit
  settled(): Promise<void> // once every save in progress has ended
  isRunning(): boolean
  // What the page may say. 'saved': the words in the box are exactly the stored ones.
  // 'removed': the note was cleared during this visit, and that has really been stored.
  // null while other words are waiting next to it ('changed-elsewhere').
  line(): 'saved' | 'removed' | null
  problem(): NoteProblem | null
  addWords(): void // 'changed-elsewhere': put them below the note
  dropWords(): void
}

export interface NotesParts {
  read(dataset: Dataset, date: string): Promise<NoteRecord | undefined>
  save(dataset: Dataset, date: string, text: string, visitStartedAt: Date, now: Date): Promise<NoteRecord | undefined>
  cannotRead(): void
  changed(): void // draw again
  rescue: Rescue
  now?: () => Date
}

export interface Notes {
  of(dataset: Dataset, date: string): Note // the same one each time
  problems(dataset: Dataset): { date: string; problem: NoteProblem }[] // newest day first
  isRunning(): boolean
  saveAll(): void
  // Words that aren't stored yet, of any day.
  unsaved(): HeldNote[]
  // The app has to reload: keep those words over it. false: they can't be kept.
  hold(): boolean
  takeHeld(): void // after the reload: try to save them
  restored(): void // the real notes were replaced by a backup
}

const clean = (text: string) => (isBlank(text) ? '' : text)
const same = (one: string, other: string) => clean(one) === clean(other)

interface InnerNote extends Note {
  held(): HeldNote | null
  takeHeld(held: HeldNote): Promise<void>
  close(): void
}

export function createNotes(parts: NotesParts): Notes {
  const notes = new Map<string, InnerNote>()
  const all = () => [...notes.values()]
  const of = (dataset: Dataset, date: string): InnerNote => {
    const key = `${dataset}|${date}`
    const note = notes.get(key) ?? createNote(dataset, date, parts)
    notes.set(key, note)
    return note
  }
  const unsaved = () => all().map((note) => note.held()).filter((held) => held !== null)
  return {
    of,
    problems: (dataset) =>
      all().flatMap((note) => {
        const problem = note.dataset === dataset ? note.problem() : null
        return problem ? [{ date: note.date, problem }] : []
      }).sort((a, b) => (a.date < b.date ? 1 : -1)),
    isRunning: () => all().some((note) => note.isRunning()),
    saveAll: () => all().forEach((note) => note.leave()),
    unsaved,
    hold: () => parts.rescue.hold(unsaved()),
    takeHeld: () => parts.rescue.held().forEach((held) => void of(held.dataset, held.date).takeHeld(held)),
    restored() {
      parts.rescue.drop()
      for (const [key, note] of [...notes]) {
        if (note.dataset !== 'real') continue
        note.close()
        notes.delete(key)
      }
    },
  }
}

function createNote(dataset: Dataset, date: string, parts: NotesParts): InnerNote {
  const now = parts.now ?? (() => new Date())
  let text = ''
  let isLoaded = false
  let isClosed = false
  let stored: NoteRecord | undefined // as last known
  let visit: Date | null = null // when this visit to the page first saved: one history entry each
  let begun = 0 // saves begun
  let ended = 0 // the newest save that has worked
  let running = 0
  let newestText: string | null = null // what the newest save holds, while it is running
  let mine: { save: number; at: string }[] = [] // see HeldNote
  let failed = false // the newest save
  let removed = false
  let extra: HeldNote | null = null // words from before a reload, while they are looked at or left over
  let newest: Promise<void> = Promise.resolve()
  let pause: ReturnType<typeof setTimeout> | undefined
  let longest: ReturnType<typeof setTimeout> | undefined

  const storedText = () => stored?.text ?? ''
  // What will be stored once every save in progress has worked.
  const expected = () => newestText ?? storedText()
  const over = () => (isBlank(text) ? 0 : Math.max(0, text.length - NOTE_LIMIT))
  const stopWaiting = () => {
    clearTimeout(pause)
    clearTimeout(longest)
    pause = longest = undefined
  }
  const wait = () => {
    clearTimeout(pause)
    pause = setTimeout(save, PAUSE_MS)
    longest ??= setTimeout(save, LONGEST_WAIT_MS)
  }
  const release = () => parts.rescue.release(dataset, date)

  function save(): void {
    stopWaiting()
    if (isClosed || !isLoaded || over() > 0 || same(text, expected())) return
    const mySave = ++begun
    const words = clean(text)
    const at = now()
    visit ??= at
    newestText = words
    running++
    mine.push({ save: mySave, at: at.toISOString() })
    newest = parts.save(dataset, date, words, visit, at).then(
      (saved) => {
        if (mySave < ended) return
        ended = mySave
        stored = saved
        mine = mine.filter((other) => other.save > mySave)
        if (mySave !== begun) return
        failed = false
        removed = words === ''
      },
      () => { if (mySave === begun) failed = true },
    ).then(() => {
      running--
      if (mySave === begun) newestText = null
      if (isClosed) return
      if (extra === null && same(text, storedText())) release()
      // Typed back to an older text while it was saving.
      if (!failed && pause === undefined && !same(text, expected())) wait()
      parts.changed()
    })
    parts.changed()
  }

  return {
    dataset,
    date,
    text: () => text,
    hasWords: () => !isBlank(text),
    isLoaded: () => isLoaded,
    async read() {
      const before = begun
      const found = await parts.read(dataset, date)
      if (!isLoaded) await this.settled() // words from before a reload are being saved
      if (isClosed || before !== begun || running > 0) return
      if (isLoaded && (failed || !same(text, storedText()))) return // words that aren't saved yet
      stored = found
      text = storedText()
      isLoaded = true
    },
    typed(next) {
      text = next
      if (isBlank(text)) release()
      else removed = false
      if (same(text, expected())) {
        stopWaiting()
        if (running === 0) failed = false
      } else wait()
      parts.changed()
    },
    save,
    leave() {
      save()
      visit = null
      removed = false
    },
    async settled() {
      while (running > 0) await newest
    },
    isRunning: () => running > 0,
    line() {
      if (!isLoaded || running > 0 || failed || extra || !same(text, storedText())) return null
      if (!isBlank(text)) return 'saved'
      return removed ? 'removed' : null
    },
    problem() {
      if (over() > 0) return { kind: 'too-long', over: over() }
      if (failed) return { kind: isBlank(text) ? 'not-removed' : 'not-saved' }
      return extra && running === 0 ? { kind: 'changed-elsewhere', words: extra.text } : null
    },
    addWords() {
      if (!extra) return
      const words = extra.text
      extra = null
      this.typed(isBlank(text) ? words : `${text}\n\n${words}`)
      save()
    },
    dropWords() {
      extra = null
      release()
      parts.changed()
    },

    // ----- Over a reload (D256) -----
    held() {
      if (!isLoaded || same(text, storedText())) return extra
      const words = extra && !isBlank(text) ? `${text}\n\n${extra.text}` : text
      return { dataset, date, text: clean(words), basis: stored?.lastEditedAt ?? null, mine: mine.map(({ at }) => at) }
    },
    // The stored note is never overwritten if it was changed by anything but this app's
    // own saves. Then both are kept: the stored one in the box, and these words next to
    // it, for the person to add or leave out.
    takeHeld(held) {
      extra = held
      running++
      newest = parts.read(dataset, date).then(compare, parts.cannotRead).then(() => { running--; parts.changed() })
      return newest

      function compare(found: NoteRecord | undefined) {
        if (isClosed) return
        stored = found
        isLoaded = true
        text = storedText()
        const isOurs = !found || found.lastEditedAt === held.basis || held.mine.includes(found.lastEditedAt)
        if (same(held.text, text) || (!isOurs && isBlank(held.text))) {
          extra = null
          release()
        } else if (isOurs) {
          extra = null
          text = held.text
          save()
        }
      }
    },
    close() {
      isClosed = true
      stopWaiting()
    },
  }
}
