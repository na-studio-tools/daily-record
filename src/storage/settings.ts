// Settings kept on the device: the loaded question file (Stage 4).
// Nothing here leaves the device.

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
