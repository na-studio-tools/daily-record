// Settings kept on the device: the loaded question file (Stage 4), and a few others below.
// Nothing here leaves the device.

import { changeLayout, readLayout, type HomeLayout, type LayoutChange } from '../home/homeBlocks.ts'
import { readTheme, type Theme } from '../look/themes.ts'
import { loadQuestions } from '../questions/loadQuestions.ts'
import type { Questionnaire } from '../questions/types.ts'
import type { TrackerDatabase } from './db.ts'

const QUESTIONNAIRE_KEY = 'questionnaire'
const LAST_REAL_ID_KEY = 'lastRealInstrumentId'

export interface StoredQuestionnaire {
  questionnaire: Questionnaire
  loadedAt: string
}

// Keeps a checked questionnaire on the device so it survives a reload.
// Returns the instrumentId of the file loaded before, if it was different,
// so the app can warn that ratings under the old id won't show (D6).
export async function storeQuestionnaire(
  db: TrackerDatabase,
  questionnaire: Questionnaire,
  now: Date = new Date(),
): Promise<{ previousDifferentId: string | null }> {
  if (questionnaire.mode !== 'licensed') throw new Error('Only a real question file is stored.')
  const tx = db.transaction('settings', 'readwrite')
  const last = await tx.store.get(LAST_REAL_ID_KEY)
  const stored: StoredQuestionnaire = { questionnaire, loadedAt: now.toISOString() }
  await tx.store.put({ key: QUESTIONNAIRE_KEY, value: stored })
  await tx.store.put({ key: LAST_REAL_ID_KEY, value: questionnaire.instrumentId })
  await tx.done
  const lastId = typeof last?.value === 'string' ? last.value : null
  return { previousDifferentId: lastId && lastId !== questionnaire.instrumentId ? lastId : null }
}

// The stored questionnaire, checked again by the loader every time, or null
// if none is stored (or what is stored no longer passes the checks).
export async function getStoredQuestionnaire(db: TrackerDatabase): Promise<StoredQuestionnaire | null> {
  const record = await db.get('settings', QUESTIONNAIRE_KEY)
  const stored = record?.value as Partial<StoredQuestionnaire> | undefined
  if (!stored || typeof stored.loadedAt !== 'string') return null
  const checked = loadQuestions('licensed', stored.questionnaire)
  return checked.ok ? { questionnaire: checked.questionnaire, loadedAt: stored.loadedAt } : null
}

// Removes the stored questionnaire. Answers are NOT deleted: they stay saved
// under their instrumentId and come back if the same file is loaded again.
export async function unloadQuestionnaire(db: TrackerDatabase): Promise<void> {
  await db.delete('settings', QUESTIONNAIRE_KEY)
}

// ----- Keeping this app's data (D46) -----
// Browsers, iOS in particular, may clear a website's stored data to free up
// space (R1). Asking navigator.storage.persist() makes that less likely.
// It is asked ONCE, the first time the app runs with the real question file
// loaded, and the answer is kept in settings. Nothing is shown to the person.
// This only talks to the browser on this device; nothing leaves it.

const PERSISTENCE_KEY = 'persistentStorage'

// 'granted' / 'not granted': the browser's answer.
// 'unavailable': this browser can't be asked, or asking failed.
export type PersistenceResult = 'granted' | 'not granted' | 'unavailable'

export interface PersistenceRecord {
  result: PersistenceResult
  askedAt: string
}

// The one part of navigator.storage used here. Tests pass a made-up one.
export interface PersistAsker {
  persist?: () => Promise<boolean>
}

// Asks once and saves the answer. Returns what was saved, or null if nothing
// was asked (TEST items in use, or asked before).
export async function requestPersistenceOnce(
  db: TrackerDatabase,
  questionnaire: Questionnaire,
  storage: PersistAsker | undefined,
  now: Date = new Date(),
): Promise<PersistenceRecord | null> {
  if (questionnaire.mode !== 'licensed') return null
  if (await db.get('settings', PERSISTENCE_KEY)) return null

  let result: PersistenceResult = 'unavailable'
  if (storage && typeof storage.persist === 'function') {
    try {
      result = (await storage.persist()) ? 'granted' : 'not granted'
    } catch {
      result = 'unavailable'
    }
  }
  const record: PersistenceRecord = { result, askedAt: now.toISOString() }
  await db.put('settings', { key: PERSISTENCE_KEY, value: record })
  return record
}

// What was saved, or null if the browser hasn't been asked yet.
export async function getPersistenceRecord(db: TrackerDatabase): Promise<PersistenceRecord | null> {
  const record = await db.get('settings', PERSISTENCE_KEY)
  return (record?.value as PersistenceRecord | undefined) ?? null
}

// ----- Last backup (R1) -----
// When a backup file was last handed to the phone's share sheet (and not
// cancelled), or downloaded on a laptop, and when that file was made (D106).
// The file is made ready when "Back up and export" opens, so answers given
// between the two times are not in it. Kept on this phone only: never put in a
// backup and never restored.

const LAST_BACKUP_KEY = 'lastBackup'

export interface LastBackup {
  savedAt: string
  fileMadeAt: string
}

export async function recordBackupMade(db: TrackerDatabase, fileMadeAt: string, now: Date = new Date()): Promise<void> {
  await db.put('settings', { key: LAST_BACKUP_KEY, value: { at: now.toISOString(), fileMadeAt } })
}

// The last backup, or null if there has never been one. Before D106 only the
// time of saving was kept, so then that stands in for the other one.
export async function getLastBackup(db: TrackerDatabase): Promise<LastBackup | null> {
  const record = await db.get('settings', LAST_BACKUP_KEY)
  const { at, fileMadeAt } = (record?.value ?? {}) as { at?: unknown; fileMadeAt?: unknown }
  if (typeof at !== 'string') return null
  return { savedAt: at, fileMadeAt: typeof fileMadeAt === 'string' ? fileMadeAt : at }
}

// ----- What's on Home (D196, D197) -----
// Which blocks Home shows, and their order. It holds no answers, so the TEST items
// and a real question file share it. For now it is not in a backup (backup.ts copies
// only the settings it knows), and a restore leaves it alone.

const HOME_BLOCKS_KEY = 'homeBlocks'

// Damaged or missing: the normal order (see readLayout).
export async function getHomeLayout(db: TrackerDatabase): Promise<HomeLayout> {
  return readLayout((await db.get('settings', HOME_BLOCKS_KEY))?.value)
}

// Applies one change to what is stored at that moment, in one step, so two quick
// changes are both kept, in the order they were made. Returns what is stored now.
export async function changeHomeLayout(db: TrackerDatabase, change: LayoutChange): Promise<HomeLayout> {
  const tx = db.transaction('settings', 'readwrite')
  const work = async () => {
    const next = changeLayout(readLayout((await tx.store.get(HOME_BLOCKS_KEY))?.value), change)
    await tx.store.put({ key: HOME_BLOCKS_KEY, value: next })
    return next
  }
  const [next] = await Promise.all([work(), tx.done])
  return next
}

// ----- The colour of the app (D199) -----
// Holds no answers, so the TEST items and a real question file share it. Like "What's on
// Home", it is not in a backup for now, and a restore leaves it alone.

const COLOUR_KEY = 'colour'

// Damaged or missing: Lavender (see readTheme).
export async function getTheme(db: TrackerDatabase): Promise<Theme> {
  return readTheme((await db.get('settings', COLOUR_KEY))?.value)
}

export async function saveTheme(db: TrackerDatabase, theme: Theme): Promise<void> {
  const tx = db.transaction('settings', 'readwrite')
  const put = async () => { await tx.store.put({ key: COLOUR_KEY, value: theme }) }
  await Promise.all([put(), tx.done])
}
