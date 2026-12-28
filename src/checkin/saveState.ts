// What the check-in may say about each question's save (D186, D187).
//
// "✓ Saved" may show only when the answer on screen is the one in storage: not
// while a save is running, and not after one has failed, until the day has
// been read again. Each save is followed on its own, so going Next and then
// Back during a slow save never shows "Saved" too early.
//
// The three bleeding questions count as one here, because an answer to the first
// can change the other two (D148).
//
// No screen code and no storage here: the check-in tells it what happens.

import type { DayAnswers } from './flow.ts'

const BLEEDING_KEYS = ['anyBleeding', 'bleedingKind', 'periodStart']
const groupOf = (key: string) => (BLEEDING_KEYS.includes(key) ? 'bleeding' : key)

export type StatusLine = 'not-answered' | 'saved' | 'empty'

// The line in the bottom bar after a failed save. 'here': it is the question on
// screen, so the answer can be tapped again. 'earlier': it is another question,
// and tapping the line opens it.
export type FailedLine = { kind: 'here' } | { kind: 'earlier'; key: string }

interface Group {
  newest: number // the number of its newest save
  running: boolean // that newest save hasn't ended
  unread: boolean // it failed, and the day hasn't been read again: the answer on screen may not be saved
  showFailed: boolean // it failed, and the question hasn't been opened again
}

export interface SaveState {
  begin(key: string): number // a save starts. Returns its number.
  worked(save: number): void
  failed(save: number): void
  isNewest(save: number): boolean // no newer save for the same question (or the bleeding three) has started
  isRunning(): boolean // any save at all
  opened(key: string): void // the person went to this question
  // After a failure the day is read again. Give it the number of saves begun when
  // that reading started. Returns the questions to leave as they are on screen,
  // because they have a newer save.
  readAgain(savesBegun: number): (key: string) => boolean
  savesBegun(): number
  statusLine(key: string, isAnswered: boolean): StatusLine
  notSaved(): string[] // questions with a failed save, for the box on "Done"
  // The same questions, for the bottom bar. order: today's questions. With
  // several, the first in that order. null = no line.
  failedLine(currentKey: string, order: string[]): FailedLine | null
}

export function createSaveState(): SaveState {
  let count = 0
  const running = new Map<number, string>() // save number -> question
  const groups = new Map<string, Group>()
  const newestWorked = new Map<string, number>()
  const newestBegun = new Map<string, number>()
  const notSaved = new Set<string>()

  return {
    begin(key) {
      count++
      running.set(count, key)
      newestBegun.set(key, count)
      groups.set(groupOf(key), { newest: count, running: true, unread: false, showFailed: false })
      return count
    },
    worked(save) {
      const key = running.get(save)
      if (key === undefined) return
      running.delete(save)
      newestWorked.set(key, save)
      // "A newer save for it has worked." An older one says nothing about a newer failure.
      if (newestBegun.get(key) === save) notSaved.delete(key)
      const group = groups.get(groupOf(key))!
      if (group.newest === save) group.running = false
    },
    failed(save) {
      const key = running.get(save)
      if (key === undefined) return
      running.delete(save)
      if ((newestWorked.get(key) ?? 0) < save) notSaved.add(key)
      const group = groups.get(groupOf(key))!
      if (group.newest === save) Object.assign(group, { running: false, unread: true, showFailed: true })
    },
    isNewest: (save) => [...groups.values()].some((group) => group.newest === save),
    isRunning: () => running.size > 0,
    opened(key) {
      notSaved.delete(key)
      const group = groups.get(groupOf(key))
      if (group) group.showFailed = false
    },
    savesBegun: () => count,
    readAgain(savesBegun) {
      const keep = new Set<string>()
      for (const [name, group] of groups) {
        if (group.running || group.newest > savesBegun) keep.add(name)
        else group.unread = false
      }
      return (key) => keep.has(groupOf(key))
    },
    statusLine(key, isAnswered) {
      const group = groups.get(groupOf(key))
      if (group && (group.running || group.unread || group.showFailed)) return 'empty'
      return isAnswered ? 'saved' : 'not-answered'
    },
    notSaved: () => [...notSaved],
    failedLine(currentKey, order) {
      // While the answer is being saved again, its own line is hidden.
      if (notSaved.has(currentKey) && !groups.get(groupOf(currentKey))!.running) return { kind: 'here' }
      const key = order.find((each) => each !== currentKey && notSaved.has(each))
      return key === undefined ? null : { kind: 'earlier', key }
    },
  }
}

// The day as it was read again, except for the questions to leave alone.
export function takeStored(shown: DayAnswers, stored: DayAnswers, keep: (key: string) => boolean): DayAnswers {
  const ratings = { ...stored.ratings }
  for (const key of new Set([...Object.keys(shown.ratings), ...Object.keys(stored.ratings)])) {
    if (keep(key)) ratings[key] = shown.ratings[key] ?? null
  }
  return { ratings, bleeding: keep('anyBleeding') ? shown.bleeding : stored.bleeding }
}
