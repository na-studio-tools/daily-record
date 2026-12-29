// Reading the database for a backup, and restoring a backup into it.
// Everything here stays on the device.
//
// Restore rules:
// - Only the REAL record is restored, and only the real record is replaced.
//   Test answers and test notes on the phone are never touched (D6).
// - If the phone already holds real records, a restore is refused unless the
//   caller asks to replace them. (The screen only asks for that after a
//   safety backup and a second confirmation.) Backups are never merged.
// - The two Customise choices come back too, if the backup has them. If not, the
//   phone keeps its own (D255).
// - The whole restore is one database step: either all of it is saved, or
//   nothing changes.
// - The database version doesn't change (D62).

import { buildBackup, type Backup, type Snapshot } from './backup.ts'
import { PLACEHOLDER_INSTRUMENT_ID, type TrackerDatabase } from '../storage/db.ts'
import { COLOUR_KEY, HOME_BLOCKS_KEY } from '../storage/settings.ts'

// Reads every store in one read-only step, so the copy is consistent.
export async function readSnapshot(db: TrackerDatabase): Promise<Snapshot> {
  const tx = db.transaction(['ratings', 'bleeding', 'cycleStarts', 'history', 'notes', 'settings'], 'readonly')
  const [ratings, bleeding, cycleStarts, history, notes, settings] = await Promise.all([
    tx.objectStore('ratings').getAll(),
    tx.objectStore('bleeding').getAll(),
    tx.objectStore('cycleStarts').getAll(),
    tx.objectStore('history').getAll(),
    tx.objectStore('notes').getAll(),
    tx.objectStore('settings').getAll(),
  ])
  await tx.done
  return { ratings, bleeding, cycleStarts, history, notes, settings }
}

// Reads the database and builds a backup of the real record.
export async function makeBackup(db: TrackerDatabase, now: Date = new Date()): Promise<Backup> {
  return buildBackup(await readSnapshot(db), now)
}

export interface RealRecordCounts {
  ratings: number
  bleeding: number
  cycleStarts: number
  history: number
  notes: number
}

// How many real records the phone holds (test records aren't counted).
export async function countRealRecords(db: TrackerDatabase): Promise<RealRecordCounts> {
  const tx = db.transaction(['ratings', 'bleeding', 'cycleStarts', 'history', 'notes'], 'readonly')
  const [ratings, bleeding, cycleStarts, history, notes] = await Promise.all([
    tx.objectStore('ratings').getAll(),
    tx.objectStore('bleeding').getAll(),
    tx.objectStore('cycleStarts').index('by-dataset').count('real'),
    tx.objectStore('history').getAll(),
    tx.objectStore('notes').getAllKeys(), // [dataset, date]
  ])
  await tx.done
  return {
    ratings: ratings.filter((r) => r.instrumentId !== PLACEHOLDER_INSTRUMENT_ID).length,
    bleeding: bleeding.filter((b) => b.dataset === 'real').length,
    cycleStarts,
    history: history.filter((h) => h.dataset === 'real').length,
    notes: notes.filter(([dataset]) => dataset === 'real').length,
  }
}

// True if there is something to back up: a real answer (a rating, bleeding answer or
// period start) or a real note (D255).
export function hasSomethingToBackUp(counts: RealRecordCounts): boolean {
  return counts.ratings + counts.bleeding + counts.cycleStarts + counts.notes > 0
}

// True if the phone holds any real record at all, history included.
export function hasAnyRealRecord(counts: RealRecordCounts): boolean {
  return hasSomethingToBackUp(counts) || counts.history > 0
}

export type RestoreResult = 'restored' | 'blocked'

// Restores a checked backup (from parseBackup) in one step.
// replace = false: refused ('blocked') if the phone holds any real record.
// replace = true: the phone's real records are removed and the backup's
// written in their place, in the same step.
export async function restoreBackup(
  db: TrackerDatabase,
  backup: Backup,
  options: { replace: boolean },
): Promise<RestoreResult> {
  const tx = db.transaction(['ratings', 'bleeding', 'cycleStarts', 'history', 'notes', 'settings'], 'readwrite')
  const ratings = tx.objectStore('ratings')
  const bleeding = tx.objectStore('bleeding')
  const cycleStarts = tx.objectStore('cycleStarts')
  const history = tx.objectStore('history')
  const notes = tx.objectStore('notes')
  const settings = tx.objectStore('settings')

  try {
    // What real records are on the phone now (checked inside this step, so
    // nothing can be saved in between).
    const [oldRatings, oldBleeding, oldStarts, oldHistory, oldNotes] = await Promise.all([
      ratings.getAll(),
      bleeding.getAll(),
      cycleStarts.index('by-dataset').getAll('real'),
      history.getAll(),
      notes.getAllKeys(),
    ])
    const realRatings = oldRatings.filter((r) => r.instrumentId !== PLACEHOLDER_INSTRUMENT_ID)
    const realBleeding = oldBleeding.filter((b) => b.dataset === 'real')
    const realHistory = oldHistory.filter((h) => h.dataset === 'real')
    const realNotes = oldNotes.filter(([dataset]) => dataset === 'real')
    const phoneHasRealRecords =
      realRatings.length + realBleeding.length + oldStarts.length + realHistory.length + realNotes.length > 0

    if (phoneHasRealRecords && !options.replace) {
      tx.abort()
      await tx.done.catch(() => {})
      return 'blocked'
    }

    // Remove the phone's real records (only when replacing; otherwise there are none).
    await Promise.all([
      ...realRatings.map((r) => ratings.delete([r.instrumentId, r.date, r.itemId])),
      ...realBleeding.map((b) => bleeding.delete([b.dataset, b.date])),
      ...oldStarts.map((c) => cycleStarts.delete([c.dataset, c.date])),
      ...realHistory.map((h) => history.delete(h.id!)),
      ...realNotes.map((key) => notes.delete(key)),
    ])

    // Write the backup's records. add (not put) fails on a repeated key, which
    // cancels the whole step instead of silently keeping one of two copies.
    // History entries get new ids (the phone's test history may already use
    // the old numbers) but keep their order and their original times.
    const { stores } = backup
    await Promise.all([
      ...stores.ratings.map((r) => ratings.add({ ...r })),
      ...stores.bleeding.map((b) => bleeding.add({ ...b })),
      ...stores.cycleStarts.map((c) => cycleStarts.add({ ...c })),
      ...stores.notes.map((n) => notes.add({ ...n })),
    ])
    // The requests are made in order (oldest first) and run in that order.
    const ordered = [...stores.history].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    await Promise.all(
      ordered.map(({ id: _oldId, ...entry }) => history.add(entry)),
    )

    // Remember which question file the restored answers were last used with,
    // so loading a different one still warns (D6). Only if the phone doesn't
    // know one already. The loaded question file and this phone's own storage
    // answer (D46) are never changed by a restore.
    const lastId = stores.settings.lastRealInstrumentId ?? stores.settings.questionnaire?.instrumentId ?? null
    if (lastId && !(await settings.get('lastRealInstrumentId'))) {
      await settings.put({ key: 'lastRealInstrumentId', value: lastId })
    }

    const { homeBlocks, colour } = stores.settings
    if (homeBlocks) await settings.put({ key: HOME_BLOCKS_KEY, value: homeBlocks })
    if (colour) await settings.put({ key: COLOUR_KEY, value: colour })

    await tx.done
    return 'restored'
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // already ended
    }
    await tx.done.catch(() => {})
    throw error
  }
}
