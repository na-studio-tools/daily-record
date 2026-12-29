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

const FOLLOW_UPS = ['bleedingKind', 'periodStart']
const BLEEDING_KEYS = ['anyBleeding', ...FOLLOW_UPS]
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
  // A save starts. Returns its number. saysNo: the day's first bleeding answer is "No".
  begin(key: string, saysNo?: boolean): number
  worked(save: number): void
  failed(save: number): void
  isNewest(save: number): boolean // no newer save for the same question (or the bleeding three) has started
  isRunning(): boolean // any save at all
  opened(key: string): void // the person went to this question
  // After a failure the day is read again. Give it the number of saves begun when
  // that reading started. Returns the questions to leave as they are on screen,
  // because they have a newer save. stored: the day as it was read.
  readAgain(savesBegun: number, stored?: DayAnswers): (key: string) => boolean
  savesBegun(): number
  statusLine(key: string, isAnswered: boolean): StatusLine
  notSaved(): string[] // questions with a failed save
  // The questions to open to check those, in order: for "Done", "Carry on" and opening a
  // day. asked: the day's questions now. A follow-up that isn't asked, because no "Yes" is
  // stored, leads to the first bleeding question (D253).
  toCheck(asked: string[]): string[]
  // The same questions, for the bottom bar. With several, the first. null = no line.
  failedLine(currentKey: string, asked: string[]): FailedLine | null
}

export function createSaveState(): SaveState {
  let count = 0
  const running = new Map<number, string>() // save number -> question
  const noes = new Set<number>() // saves of a "No" to the first bleeding question
  const groups = new Map<string, Group>()
  const newestWorked = new Map<string, number>()
  const newestBegun = new Map<string, number>()
  const notSaved = new Set<string>()

  // A "No" is really stored, so the follow-ups aren't asked any more, and an earlier
  // failure of theirs doesn't matter (D253). save: that "No", or the newest save before
  // the day was read.
  const noIsStored = (save: number) => {
    for (const key of FOLLOW_UPS) {
      newestWorked.set(key, Math.max(newestWorked.get(key) ?? 0, save))
      if ((newestBegun.get(key) ?? 0) <= save) notSaved.delete(key)
    }
  }
  const toCheck = (asked: string[]) => {
    const keys = [...notSaved].map((key) => (asked.includes(key) ? key : 'anyBleeding'))
    return asked.filter((key) => keys.includes(key))
  }

  return {
    begin(key, saysNo = false) {
      count++
      if (key === 'anyBleeding' && saysNo) noes.add(count)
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
      if (noes.has(save)) noIsStored(save)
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
    readAgain(savesBegun, stored) {
      const keep = new Set<string>()
      for (const [name, group] of groups) {
        if (group.running || group.newest > savesBegun) keep.add(name)
        else group.unread = false
      }
      if (stored?.bleeding.anyBleeding === false && !keep.has('bleeding')) noIsStored(savesBegun)
      return (key) => keep.has(groupOf(key))
    },
    statusLine(key, isAnswered) {
      const group = groups.get(groupOf(key))
      if (group && (group.running || group.unread || group.showFailed)) return 'empty'
      return isAnswered ? 'saved' : 'not-answered'
    },
    notSaved: () => [...notSaved],
    toCheck,
    failedLine(currentKey, asked) {
      // While the answer is being saved again, its own line is hidden.
      if (notSaved.has(currentKey) && !groups.get(groupOf(currentKey))!.running) return { kind: 'here' }
      const key = toCheck(asked).find((each) => each !== currentKey)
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
