// Tests for backing up from the database and restoring into it. They use
// fake-indexeddb, a stand-in database in memory, and the app's own save
// functions to fill it. All data here is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupText, parseBackup, type Backup, type Snapshot } from './backup.ts'
import { countRealRecords, hasAnyRealRecord, hasSomethingToBackUp, makeBackup, readSnapshot, restoreBackup } from './restore.ts'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import type { Questionnaire } from '../questions/types.ts'
import { DB_VERSION, TEST_SCOPE, openTrackerDB, type Scope, type TrackerDatabase } from '../storage/db.ts'
import { getNote, saveNote } from '../storage/notes.ts'
import {
  answerAnyBleeding, answerBleedingKind, answerPeriodStart, removeCycleStart, saveCycleStart, saveRating,
} from '../storage/records.ts'
import {
  changeHomeLayout, getHomeLayout, getLastBackup, getPersistenceRecord, getTheme, saveTheme, getStoredQuestionnaire, recordBackupMade, requestPersistenceOnce,
  storeQuestionnaire,
} from '../storage/settings.ts'

const A: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const B: Scope = { dataset: 'real', instrumentId: 'instrument-b' }
const t = (n: number) => new Date(Date.UTC(2026, 11, 18, 20, n)) // 18 Dec, 20:00 + n minutes
// Stands in for licensed wording: it must never appear in a backup.
const SECRET = 'MADE-UP-WORDING-ZEBRA'
// Words of a note that were changed or cleared later.
const DELETED = 'MADE-UP-DELETED-WORDS'

const madeUpRealFile: Questionnaire = {
  ...placeholderQuestionnaire,
  instrumentId: 'instrument-a',
  mode: 'licensed',
  scale: { min: 1, max: 6, labels: [1, 2, 3, 4, 5, 6].map((n) => `${SECRET} label ${n}`) },
  items: placeholderQuestionnaire.items.map((item) => ({ ...item, text: `${SECRET} ${item.id}` })),
}

let phone: TrackerDatabase // where the backup is made
let other: TrackerDatabase // where it is restored

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  phone = await openTrackerDB('phone')
  other = await openTrackerDB('other')
})

afterEach(() => {
  phone.close()
  other.close()
})

// Real answers: two question files, bleeding with a period start, a cleared
// rating, an edited rating, and a period start that was removed.
async function fillReal(db: TrackerDatabase) {
  await saveRating(db, A, '2026-12-18', 'item01', 3, t(1))
  await saveRating(db, A, '2026-12-18', 'item01', 4, t(2)) // edited
  await saveRating(db, A, '2026-12-18', 'item02', 5, t(3))
  await saveRating(db, A, '2026-12-18', 'item02', null, t(4)) // cleared
  await saveRating(db, B, '2026-12-19', 'item14', 6, t(5))
  await answerAnyBleeding(db, 'real', '2026-12-18', true, t(6))
  await answerBleedingKind(db, 'real', '2026-12-18', 'bleeding', t(7))
  await answerPeriodStart(db, 'real', '2026-12-18', true, t(8))
  await saveCycleStart(db, 'real', '2026-11-20', false, t(9))
  await removeCycleStart(db, 'real', '2026-11-20', t(10))
  await saveNote(db, 'real', '2026-12-18', 'Made-up note.\n"Slept" badly 🙂', t(11), t(11))
  await saveNote(db, 'real', '2026-12-19', DELETED, t(12), t(12))
  await saveNote(db, 'real', '2026-12-19', 'Another.', t(13), t(13)) // changed
  await saveNote(db, 'real', '2026-12-17', DELETED, t(14), t(14))
  await saveNote(db, 'real', '2026-12-17', '', t(15), t(15)) // cleared
}

// Test answers (placeholder items).
async function fillTest(db: TrackerDatabase) {
  await saveRating(db, TEST_SCOPE, '2026-12-17', 'item01', 2, t(11))
  await answerAnyBleeding(db, 'test', '2026-12-17', true, t(12))
  await answerPeriodStart(db, 'test', '2026-12-17', true, t(13))
  await saveNote(db, 'test', '2026-12-18', 'Made-up test note.', t(14), t(14))
}

// The real part of a snapshot, with history ids left out (a restore gives
// history entries new ids but keeps their order and times).
function realPart(s: Snapshot) {
  return {
    ratings: s.ratings.filter((r) => r.instrumentId !== 'placeholder'),
    bleeding: s.bleeding.filter((b) => b.dataset === 'real'),
    cycleStarts: s.cycleStarts.filter((c) => c.dataset === 'real'),
    history: s.history.filter((h) => h.dataset === 'real').map(({ id: _id, ...h }) => h),
    notes: s.notes.filter((n) => n.dataset === 'real'),
  }
}

function testPart(s: Snapshot) {
  return {
    ratings: s.ratings.filter((r) => r.instrumentId === 'placeholder'),
    bleeding: s.bleeding.filter((b) => b.dataset === 'test'),
    cycleStarts: s.cycleStarts.filter((c) => c.dataset === 'test'),
    history: s.history.filter((h) => h.dataset === 'test'),
    notes: s.notes.filter((n) => n.dataset === 'test'),
  }
}

// Backup through the file text and back, as on a real phone.
async function backupThroughFile(db: TrackerDatabase): Promise<Backup> {
  const result = parseBackup(backupText(await makeBackup(db)))
  if (!result.ok) throw new Error(result.errors.join(' '))
  return result.backup
}

describe('a full round trip', () => {
  it('restores the real record exactly: every answer, save time and history entry', async () => {
    await fillReal(phone)
    await fillTest(phone)
    const backup = await backupThroughFile(phone)

    expect(await restoreBackup(other, backup, { replace: false })).toBe('restored')

    const before = realPart(await readSnapshot(phone))
    const after = realPart(await readSnapshot(other))
    expect(after).toEqual(before)
    expect(after.ratings).toHaveLength(3)
    expect(after.history.length).toBeGreaterThan(5)
    expect(after.notes.map((n) => [n.date, n.text])).toEqual([['2026-12-18', 'Made-up note.\n"Slept" badly 🙂'], ['2026-12-19', 'Another.']])
  })

  it('brings no test answers across (D6)', async () => {
    await fillReal(phone)
    await fillTest(phone)
    await restoreBackup(other, await backupThroughFile(phone), { replace: false })
    expect(testPart(await readSnapshot(other))).toEqual({ ratings: [], bleeding: [], cycleStarts: [], history: [], notes: [] })
  })

  it('keeps an empty (cleared) rating empty, never 0', async () => {
    await fillReal(phone)
    await restoreBackup(other, await backupThroughFile(phone), { replace: false })
    const cleared = (await readSnapshot(other)).ratings.find((r) => r.itemId === 'item02')
    expect(cleared?.value).toBeNull()
  })

  it('never puts the question wording or labels in the backup file (D4, D36)', async () => {
    await storeQuestionnaire(phone, madeUpRealFile, t(0))
    await fillReal(phone)
    const text = backupText(await makeBackup(phone))
    expect(text).not.toContain(SECRET)
    expect(JSON.parse(text).stores.settings.questionnaire).toEqual({ instrumentId: 'instrument-a', loadedAt: t(0).toISOString() })
  })

  it("never puts this phone's last-backup time in the backup", async () => {
    await fillReal(phone)
    await recordBackupMade(phone, t(29).toISOString(), t(30))
    expect(backupText(await makeBackup(phone))).not.toMatch(/lastBackup|fileMadeAt/)
  })
})

describe('notes in a backup (D255, D256)', () => {
  it('words that were changed or cleared are not in it, and history never has a word of a note', async () => {
    await fillReal(phone)
    const text = backupText(await makeBackup(phone))
    expect(text).not.toContain(DELETED)
    const history = JSON.parse(text).stores.history.filter((h: { store: string }) => h.store === 'notes')
    expect(history.map((h: { key: string; newValue: unknown }) => [h.key, h.newValue])).toEqual([
      ['2026-12-18', { hasNote: true }], ['2026-12-19', { hasNote: true }], ['2026-12-19', { hasNote: true }],
      ['2026-12-17', { hasNote: true }], ['2026-12-17', null],
    ])
  })

  it('a phone with only a note is blocked too, and nothing changes', async () => {
    await fillReal(phone)
    await saveNote(other, 'real', '2026-12-20', 'Only here.', t(20), t(20))
    await other.clear('history')
    const before = await readSnapshot(other)
    expect(hasAnyRealRecord(await countRealRecords(other))).toBe(true)
    expect(await restoreBackup(other, await backupThroughFile(phone), { replace: false })).toBe('blocked')
    expect(await readSnapshot(other)).toEqual(before)
  })

  it('"Replace everything" replaces real notes too, and leaves test notes alone', async () => {
    await fillReal(phone)
    await fillTest(other)
    await saveNote(other, 'real', '2026-12-20', 'Only here.', t(20), t(20))
    await saveNote(other, 'real', '2026-12-18', 'Another version.', t(20), t(20))
    expect(await restoreBackup(other, await backupThroughFile(phone), { replace: true })).toBe('restored')
    expect(await getNote(other, 'real', '2026-12-20')).toBeUndefined()
    expect((await getNote(other, 'real', '2026-12-18'))?.text).toContain('Slept')
    expect((await getNote(other, 'test', '2026-12-18'))?.text).toBe('Made-up test note.')
  })

  it('if a note fails part-way, nothing changes', async () => {
    await fillReal(phone)
    await fillReal(other)
    await saveTheme(other, 'matcha')
    const before = await readSnapshot(other)
    const backup = await backupThroughFile(phone)
    const broken: Backup = { ...backup, stores: { ...backup.stores, notes: [...backup.stores.notes, backup.stores.notes[0]] } }
    await expect(restoreBackup(other, broken, { replace: true })).rejects.toBeTruthy()
    expect(await readSnapshot(other)).toEqual(before)
  })
})

describe('the two Customise choices (D255)', () => {
  it('come back with the backup, also over the phone\'s own', async () => {
    await fillReal(phone)
    await saveTheme(phone, 'cocoa')
    const layout = await changeHomeLayout(phone, { block: 'calendar', shown: false })
    await saveTheme(other, 'matcha')
    await restoreBackup(other, await backupThroughFile(phone), { replace: false })
    expect(await getTheme(other)).toBe('cocoa')
    expect(await getHomeLayout(other)).toEqual(layout)
  })

  it('a backup without them leaves the phone\'s own alone', async () => {
    await fillReal(phone)
    await saveTheme(other, 'matcha')
    const layout = await changeHomeLayout(other, { block: 'calendar', shown: false })
    await restoreBackup(other, await backupThroughFile(phone), { replace: false })
    expect(await getTheme(other)).toBe('matcha')
    expect(await getHomeLayout(other)).toEqual(layout)
  })
})

describe('restoring onto a phone that already has data', () => {
  it('works onto a phone with only test answers, and leaves them untouched (D6)', async () => {
    await fillReal(phone)
    await fillTest(other)
    const testBefore = testPart(await readSnapshot(other))

    expect(await restoreBackup(other, await backupThroughFile(phone), { replace: false })).toBe('restored')

    expect(testPart(await readSnapshot(other))).toEqual(testBefore) // test history keeps its ids too
    expect(realPart(await readSnapshot(other))).toEqual(realPart(await readSnapshot(phone)))
  })

  it('is blocked onto a phone with real answers, and nothing changes', async () => {
    await fillReal(phone)
    await saveRating(other, A, '2026-12-20', 'item05', 2, t(20))
    await fillTest(other)
    const before = await readSnapshot(other)

    expect(await restoreBackup(other, await backupThroughFile(phone), { replace: false })).toBe('blocked')
    expect(await readSnapshot(other)).toEqual(before)
  })

  it('is blocked even if the phone only has real history (e.g. a period start saved and removed)', async () => {
    await fillReal(phone)
    await saveCycleStart(other, 'real', '2026-12-01', false, t(20))
    await removeCycleStart(other, 'real', '2026-12-01', t(21))
    expect(await restoreBackup(other, await backupThroughFile(phone), { replace: false })).toBe('blocked')
  })

  it('"Replace everything" swaps the real record for the backup in one step, and leaves test answers alone', async () => {
    await fillReal(phone)
    await saveRating(other, A, '2026-12-20', 'item05', 2, t(20))
    await answerAnyBleeding(other, 'real', '2026-12-20', false, t(21))
    await fillTest(other)
    const testBefore = testPart(await readSnapshot(other))

    expect(await restoreBackup(other, await backupThroughFile(phone), { replace: true })).toBe('restored')

    expect(realPart(await readSnapshot(other))).toEqual(realPart(await readSnapshot(phone)))
    expect(testPart(await readSnapshot(other))).toEqual(testBefore)
  })

  it('never merges: answers only on the phone are gone after "Replace everything"', async () => {
    await fillReal(phone)
    await saveRating(other, A, '2026-12-20', 'item05', 2, t(20))
    await restoreBackup(other, await backupThroughFile(phone), { replace: true })
    const ratings = (await readSnapshot(other)).ratings
    expect(ratings.find((r) => r.date === '2026-12-20')).toBeUndefined()
  })
})

describe('all or nothing', () => {
  it('if anything fails part-way, nothing changes, even when replacing', async () => {
    await fillReal(phone)
    await saveRating(other, A, '2026-12-20', 'item05', 2, t(20))
    await fillTest(other)
    const before = await readSnapshot(other)

    // A broken backup that the file check would have refused: the same
    // rating twice. The second copy fails part-way through the restore.
    const backup = await backupThroughFile(phone)
    const broken: Backup = {
      ...backup,
      stores: { ...backup.stores, ratings: [...backup.stores.ratings, backup.stores.ratings[0]] },
    }

    await expect(restoreBackup(other, broken, { replace: true })).rejects.toBeTruthy()
    expect(await readSnapshot(other)).toEqual(before)
  })
})

describe('settings after a restore', () => {
  it("leaves the loaded question file and this phone's storage answer (D46) alone", async () => {
    await fillReal(phone)
    await storeQuestionnaire(other, { ...madeUpRealFile, instrumentId: 'instrument-c' }, t(0))
    await requestPersistenceOnce(other, madeUpRealFile, { persist: async () => false }, t(1))

    await restoreBackup(other, await backupThroughFile(phone), { replace: false })

    expect((await getStoredQuestionnaire(other))?.questionnaire.instrumentId).toBe('instrument-c')
    expect(await getPersistenceRecord(other)).toEqual({ result: 'not granted', askedAt: t(1).toISOString() })
  })

  it('remembers which question file the restored answers were used with, so loading a different one still warns', async () => {
    await storeQuestionnaire(phone, madeUpRealFile, t(0))
    await fillReal(phone)
    await restoreBackup(other, await backupThroughFile(phone), { replace: false })

    const loaded = await storeQuestionnaire(other, { ...madeUpRealFile, instrumentId: 'instrument-z' }, t(40))
    expect(loaded.previousDifferentId).toBe('instrument-a')
  })

  it("doesn't overwrite a question file id the phone already knows", async () => {
    await storeQuestionnaire(phone, madeUpRealFile, t(0))
    await fillReal(phone)
    await storeQuestionnaire(other, { ...madeUpRealFile, instrumentId: 'instrument-c' }, t(1))

    await restoreBackup(other, await backupThroughFile(phone), { replace: false })

    const loaded = await storeQuestionnaire(other, { ...madeUpRealFile, instrumentId: 'instrument-c' }, t(40))
    expect(loaded.previousDifferentId).toBeNull()
  })
})

describe('counting real records', () => {
  it('ignores test answers', async () => {
    await fillTest(phone)
    const counts = await countRealRecords(phone)
    expect(counts).toEqual({ ratings: 0, bleeding: 0, cycleStarts: 0, history: 0, notes: 0 })
    expect(hasSomethingToBackUp(counts)).toBe(false)
    expect(hasAnyRealRecord(counts)).toBe(false)
  })

  it('counts real answers and real history', async () => {
    await fillReal(phone)
    const counts = await countRealRecords(phone)
    expect(counts.ratings).toBe(3)
    expect(counts.bleeding).toBe(1)
    expect(counts.cycleStarts).toBe(1)
    expect(counts.history).toBeGreaterThan(5)
    expect(counts.notes).toBe(2)
    expect(hasSomethingToBackUp(counts)).toBe(true)
  })

  it('history alone is a real record, but not a real answer (no backup reminder for it)', () => {
    const counts = { ratings: 0, bleeding: 0, cycleStarts: 0, history: 2, notes: 0 }
    expect(hasSomethingToBackUp(counts)).toBe(false)
    expect(hasAnyRealRecord(counts)).toBe(true)
    // A note alone is both (D255).
    expect(hasSomethingToBackUp({ ...counts, history: 0, notes: 1 })).toBe(true)
  })
})

it('after a restore, "Yes" chosen again still brings the follow-up answers back (D148)', async () => {
  await fillReal(phone)
  await answerAnyBleeding(phone, 'real', '2026-12-18', false, t(20))
  const checked = parseBackup(backupText(await makeBackup(phone, t(21))))
  if (!checked.ok) throw new Error('made-up backup refused')
  expect(await restoreBackup(other, checked.backup, { replace: false })).toBe('restored')
  const saved = await answerAnyBleeding(other, 'real', '2026-12-18', true, t(30))
  expect(saved).toMatchObject({ anyBleeding: true, value: 'bleeding', periodStart: true })
})

describe('last backup time', () => {
  it('is null until a backup is saved, then when it was saved and when its file was made (D106)', async () => {
    expect(await getLastBackup(phone)).toBeNull()
    await recordBackupMade(phone, t(25).toISOString(), t(30))
    expect(await getLastBackup(phone)).toEqual({ savedAt: t(30).toISOString(), fileMadeAt: t(25).toISOString() })
  })

  it('from before D106 only the time of saving is known, so it stands in for both', async () => {
    await phone.put('settings', { key: 'lastBackup', value: { at: t(30).toISOString() } })
    expect(await getLastBackup(phone)).toEqual({ savedAt: t(30).toISOString(), fileMadeAt: t(30).toISOString() })
  })
})

describe('D62', () => {
  it('backup and restore leave the database version unchanged', () => {
    expect(DB_VERSION).toBe(3)
  })
})
