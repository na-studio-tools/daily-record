// Saving and reading ratings, bleeding and period starts.
//
// Every function takes a scope (which set of answers: test or real, and the
// instrumentId), so test answers and real answers never mix (D6).
//
// Every change writes the record AND its history entry in one database step
// (a "transaction"): either both are saved or neither is.
//
// Saving the same value again changes nothing and adds no history.
// Each save function takes `now` so tests can control the time; the app
// leaves it out and the current time is used.

import {
  isValidScope,
  type BleedingAnswers,
  type BleedingRecord,
  type CycleStartRecord,
  type Dataset,
  type HistoryRecord,
  type HistoryStoreName,
  type RatingRecord,
  type RatingValue,
  type Scope,
  type TrackerDatabase,
} from './db.ts'
import { isRatingValue, isValidDate, isValidItemId } from './validate.ts'

function checkDate(date: string): void {
  if (!isValidDate(date)) throw new Error('Not a valid date (expected YYYY-MM-DD).')
}

function checkScope(scope: Scope): void {
  if (!isValidScope(scope)) throw new Error('Not a valid set of answers (test or real).')
}

// The history key for one rating.
export function ratingKey(scope: Scope, date: string, itemId: string): string {
  return `${scope.instrumentId}|${date}|${itemId}`
}

// ---------- Ratings ----------

// Saves one rating. value is 1–6, or null to clear it (empty, never 0).
export async function saveRating(
  db: TrackerDatabase,
  scope: Scope,
  date: string,
  itemId: string,
  value: RatingValue | null,
  now: Date = new Date(),
): Promise<RatingRecord | undefined> {
  checkScope(scope)
  checkDate(date)
  if (!isValidItemId(itemId)) throw new Error('Unknown item id.')
  if (value !== null && !isRatingValue(value)) {
    throw new Error('A rating must be a whole number from 1 to 6, or empty.')
  }

  const at = now.toISOString()
  const tx = db.transaction(['ratings', 'history'], 'readwrite')
  const old = await tx.objectStore('ratings').get([scope.instrumentId, date, itemId])

  // Unchanged, or clearing a rating that was never saved: nothing to record.
  if ((old && old.value === value) || (!old && value === null)) {
    await tx.done
    return old
  }

  const record: RatingRecord = {
    instrumentId: scope.instrumentId,
    date,
    itemId,
    value,
    firstSavedAt: old ? old.firstSavedAt : at, // never changes once set (D10)
    lastEditedAt: at,
  }
  await tx.objectStore('ratings').put(record)
  await tx.objectStore('history').add({
    dataset: scope.dataset,
    instrumentId: scope.instrumentId,
    store: 'ratings',
    key: ratingKey(scope, date, itemId),
    oldValue: old ? old.value : null,
    newValue: value,
    at,
  })
  await tx.done
  return record
}

// One rating, or undefined if it was never answered.
export async function getRating(
  db: TrackerDatabase,
  scope: Scope,
  date: string,
  itemId: string,
): Promise<RatingRecord | undefined> {
  checkScope(scope)
  checkDate(date)
  return db.get('ratings', [scope.instrumentId, date, itemId])
}

// All ratings saved for ONE date, in this scope only. The check-in only ever
// asks for today's date, so other days' ratings are never shown (D16).
export async function getRatingsForDate(
  db: TrackerDatabase,
  scope: Scope,
  date: string,
): Promise<RatingRecord[]> {
  checkScope(scope)
  checkDate(date)
  return db.getAllFromIndex('ratings', 'by-instrument-date', [scope.instrumentId, date])
}

// ---------- Bleeding ----------
//
// One function per question. Each saves the day's bleeding answers, any
// change to cycleStarts, and history for both, in ONE step.
// Passing null clears that answer (tap-to-clear).
//
// Rules that keep the answers consistent:
// - Question 1 = No: question 2 becomes 'none', question 3 is cleared.
// - Question 1 = Yes again: questions 2 and 3 come back as they were when Yes
//   was last left on that day (D148), or stay empty if there is nothing to
//   bring back.
// - Question 1 cleared: all three are cleared.
// - Questions 2 and 3 can only be answered after a Yes to question 1.
// - Question 3 = Yes adds a confirmed period start for that date. Anything
//   else (No, cleared, or question 1 changed to No or cleared) removes it.

type BleedingChange =
  | { question: 'anyBleeding'; answer: boolean | null }
  | { question: 'value'; answer: 'spotting' | 'bleeding' | null }
  | { question: 'periodStart'; answer: boolean | null }

const NO_ANSWERS: BleedingAnswers = { anyBleeding: null, value: null, periodStart: null }

// Pure: works out the new answers from the old ones and one change.
export function applyBleedingChange(old: BleedingAnswers, change: BleedingChange): BleedingAnswers {
  switch (change.question) {
    case 'anyBleeding':
      if (change.answer === null) return { ...NO_ANSWERS }
      if (change.answer === false) return { anyBleeding: false, value: 'none', periodStart: null }
      return {
        anyBleeding: true,
        value: old.value === 'none' ? null : old.value,
        periodStart: old.anyBleeding === true ? old.periodStart : null,
      }
    case 'value':
      if (old.anyBleeding !== true) throw new Error('Spotting or bleeding is only asked after a Yes.')
      return { ...old, value: change.answer }
    case 'periodStart':
      if (old.anyBleeding !== true) throw new Error('The period start question is only asked after a Yes.')
      return { ...old, periodStart: change.answer }
  }
}

// Pure (D148): the follow-up answers as they were the last time "Yes" was left
// (changed to No, or cleared). Given one day's bleeding history from one set of
// answers, oldest first. Only that last time counts: a follow-up that was empty
// then stays empty, even if an older one had an answer.
export function followUpsWhenYesWasLeft(history: readonly HistoryRecord[]): Pick<BleedingAnswers, 'value' | 'periodStart'> {
  for (const { oldValue, newValue } of [...history].reverse()) {
    const before = oldValue as BleedingAnswers | null
    const after = newValue as BleedingAnswers | null
    if (before?.anyBleeding === true && after?.anyBleeding !== true) {
      return { value: before.value, periodStart: before.periodStart }
    }
  }
  return { value: null, periodStart: null }
}

function sameAnswers(a: BleedingAnswers, b: BleedingAnswers): boolean {
  return a.anyBleeding === b.anyBleeding && a.value === b.value && a.periodStart === b.periodStart
}

export function answersOf(record: BleedingRecord | undefined): BleedingAnswers {
  if (!record) return { ...NO_ANSWERS }
  return { anyBleeding: record.anyBleeding, value: record.value, periodStart: record.periodStart }
}

async function saveBleedingChange(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
  change: BleedingChange,
  now: Date,
): Promise<BleedingRecord | undefined> {
  if (dataset !== 'test' && dataset !== 'real') throw new Error('Not a valid set of answers (test or real).')
  checkDate(date)
  const at = now.toISOString()
  const tx = db.transaction(['bleeding', 'cycleStarts', 'history'], 'readwrite')
  const old = await tx.objectStore('bleeding').get([dataset, date])
  const oldAnswers = answersOf(old)

  let next: BleedingAnswers
  try {
    next = applyBleedingChange(oldAnswers, change)
  } catch (error) {
    tx.abort()
    await tx.done.catch(() => {})
    throw error
  }
  // "Yes" chosen again: bring that day's follow-up answers back (D148). A
  // period start comes back below, confirmed now.
  if (next.anyBleeding === true && oldAnswers.anyBleeding !== true) {
    const history = tx.objectStore('history').index('by-dataset-store-key')
    next = { ...next, ...followUpsWhenYesWasLeft(await history.getAll([dataset, 'bleeding', date])) }
  }

  // Unchanged, or clearing a day that was never recorded: nothing to save.
  if (sameAnswers(oldAnswers, next) || (!old && sameAnswers(next, NO_ANSWERS))) {
    await tx.done
    return old
  }

  const record: BleedingRecord = {
    dataset,
    date,
    ...next,
    firstSavedAt: old ? old.firstSavedAt : at,
    lastEditedAt: at,
  }
  await tx.objectStore('bleeding').put(record)
  await tx.objectStore('history').add({
    dataset,
    store: 'bleeding',
    key: date,
    oldValue: old ? oldAnswers : null,
    newValue: next,
    at,
  })

  // Keep cycleStarts in step with question 3.
  const start = await tx.objectStore('cycleStarts').get([dataset, date])
  if (next.periodStart === true && (!start || start.estimated)) {
    await tx.objectStore('cycleStarts').put({ dataset, date, confirmedAt: at, estimated: false })
    await tx.objectStore('history').add({
      dataset,
      store: 'cycleStarts',
      key: date,
      oldValue: start ? { estimated: start.estimated } : null,
      newValue: { estimated: false },
      at,
    })
  } else if (next.periodStart !== true && start) {
    await tx.objectStore('cycleStarts').delete([dataset, date])
    await tx.objectStore('history').add({
      dataset,
      store: 'cycleStarts',
      key: date,
      oldValue: { estimated: start.estimated },
      newValue: null,
      at,
    })
  }

  await tx.done
  return record
}

// "Did you have any bleeding or spotting today?" true = Yes, false = No.
export function answerAnyBleeding(
  db: TrackerDatabase, dataset: Dataset, date: string, answer: boolean | null, now: Date = new Date(),
) {
  return saveBleedingChange(db, dataset, date, { question: 'anyBleeding', answer }, now)
}

// "Spotting or bleeding?" (only after a Yes)
export function answerBleedingKind(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
  answer: 'spotting' | 'bleeding' | null,
  now: Date = new Date(),
) {
  if (answer !== null && answer !== 'spotting' && answer !== 'bleeding') {
    return Promise.reject(new Error('Must be spotting or bleeding, or empty.'))
  }
  return saveBleedingChange(db, dataset, date, { question: 'value', answer }, now)
}

// "Is this the start of your monthly period?" (only after a Yes)
export function answerPeriodStart(
  db: TrackerDatabase, dataset: Dataset, date: string, answer: boolean | null, now: Date = new Date(),
) {
  return saveBleedingChange(db, dataset, date, { question: 'periodStart', answer }, now)
}

// The bleeding answers for one date, or undefined if not recorded.
export async function getBleeding(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
): Promise<BleedingRecord | undefined> {
  checkDate(date)
  return db.get('bleeding', [dataset, date])
}

// ---------- Period starts ----------

// Records a period start on this date. estimated = true means not confirmed.
export async function saveCycleStart(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
  estimated: boolean,
  now: Date = new Date(),
): Promise<CycleStartRecord> {
  checkDate(date)
  if (typeof estimated !== 'boolean') throw new Error('estimated must be true or false.')

  const at = now.toISOString()
  const tx = db.transaction(['cycleStarts', 'history'], 'readwrite')
  const old = await tx.objectStore('cycleStarts').get([dataset, date])

  if (old && old.estimated === estimated) {
    await tx.done
    return old // unchanged
  }

  const record: CycleStartRecord = { dataset, date, confirmedAt: at, estimated }
  await tx.objectStore('cycleStarts').put(record)
  await tx.objectStore('history').add({
    dataset,
    store: 'cycleStarts',
    key: date,
    oldValue: old ? { estimated: old.estimated } : null,
    newValue: { estimated },
    at,
  })
  await tx.done
  return record
}

// Removes a period start (e.g. saved by mistake). The removal is kept in history.
export async function removeCycleStart(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
  now: Date = new Date(),
): Promise<void> {
  checkDate(date)
  const tx = db.transaction(['cycleStarts', 'history'], 'readwrite')
  const old = await tx.objectStore('cycleStarts').get([dataset, date])
  if (old) {
    await tx.objectStore('cycleStarts').delete([dataset, date])
    await tx.objectStore('history').add({
      dataset,
      store: 'cycleStarts',
      key: date,
      oldValue: { estimated: old.estimated },
      newValue: null,
      at: now.toISOString(),
    })
  }
  await tx.done
}

export async function getCycleStart(
  db: TrackerDatabase,
  dataset: Dataset,
  date: string,
): Promise<CycleStartRecord | undefined> {
  checkDate(date)
  return db.get('cycleStarts', [dataset, date])
}

// Every period start in this dataset, oldest first.
export async function getCycleStarts(db: TrackerDatabase, dataset: Dataset): Promise<CycleStartRecord[]> {
  return db.getAllFromIndex('cycleStarts', 'by-dataset', dataset)
}

// ---------- History ----------

// Every change to one record in this dataset, oldest first.
// For ratings, key is ratingKey(...); for bleeding and cycleStarts, the date.
export async function getHistory(
  db: TrackerDatabase,
  dataset: Dataset,
  store: HistoryStoreName,
  key: string,
): Promise<HistoryRecord[]> {
  return db.getAllFromIndex('history', 'by-dataset-store-key', [dataset, store, key])
}
