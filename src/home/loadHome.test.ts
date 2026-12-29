// What Home reads, from the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { placeholderQuestionnaire } from '../questions/placeholderItems.ts'
import type { Questionnaire } from '../questions/types.ts'
import { openTrackerDB, TEST_SCOPE, type Scope, type TrackerDatabase } from '../storage/db.ts'
import { saveNote } from '../storage/notes.ts'
import { answerAnyBleeding, answerPeriodStart, saveCycleStart, saveRating } from '../storage/records.ts'
import { changeHomeLayout, recordBackupMade } from '../storage/settings.ts'
import { NORMAL_LAYOUT } from './homeBlocks.ts'
import { loadHome } from './loadHome.ts'

const REAL: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const q: Questionnaire = { ...placeholderQuestionnaire, mode: 'licensed', instrumentId: 'instrument-a' }
const TODAY = '2026-12-23'

let db: TrackerDatabase
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())
const load = (today = TODAY) => loadHome(db, q, REAL, today)

describe("today's status", () => {
  it('no records, one answer today, and that answer cleared', async () => {
    expect((await load()).todayStatus).toBe('Not recorded')
    await saveRating(db, REAL, TODAY, 'item01', 5)
    expect((await load()).todayStatus).toBe('Partly answered')
    await saveRating(db, REAL, TODAY, 'item01', null)
    expect((await load()).todayStatus).toBe('Not recorded')
  })

  it('all answered', async () => {
    for (const item of q.items) await saveRating(db, REAL, TODAY, item.id, 1)
    expect((await load()).todayStatus).toBe('Partly answered')
    await answerAnyBleeding(db, 'real', TODAY, false)
    expect((await load()).todayStatus).toBe('All answered')
  })
})

describe('missed days', () => {
  it.each([['2026-12-20', false], ['2026-12-19', true]])('last recorded on %s: after a gap is %s', async (last, afterGap) => {
    await saveRating(db, REAL, last, 'item01', 5)
    expect((await load()).afterGap).toBe(afterGap)
  })
})

it('test and real answers never mix (D6)', async () => {
  await saveRating(db, TEST_SCOPE, '2026-12-01', 'item01', 6)
  await saveRating(db, TEST_SCOPE, TODAY, 'item01', 6)
  await answerAnyBleeding(db, 'test', TODAY, true)
  expect(await load()).toMatchObject({ todayStatus: 'Not recorded', afterGap: false })
  const test = await loadHome(db, placeholderQuestionnaire, TEST_SCOPE, TODAY)
  expect(test).toMatchObject({ todayStatus: 'Partly answered', afterGap: true })
})

describe('the calendar (D190)', () => {
  const start = async (date: string, dataset: 'test' | 'real' = 'real') => {
    await answerAnyBleeding(db, dataset, date, true)
    await answerPeriodStart(db, dataset, date, true)
  }

  it('has every day from the first recorded one to today, and the band from the last confirmed start', async () => {
    await start('2026-12-20')
    await saveRating(db, REAL, '2026-12-22', 'item01', 5)
    expect((await load()).calendar).toEqual({
      today: TODAY,
      days: [
        { date: '2026-12-20', status: 'Partly answered' },
        { date: '2026-12-21', status: 'Not recorded' },
        { date: '2026-12-22', status: 'Partly answered' },
        { date: TODAY, status: 'Not recorded' },
      ],
      band: { day: 4, from: '2026-12-20' },
    })
  })

  it('no band after a gap, by the same answer as the welcome (D194), and it is back once there is no gap', async () => {
    await start('2026-12-15')
    expect(await load('2026-12-18')).toMatchObject({ afterGap: false, calendar: { band: { day: 4 } } })
    expect(await load('2026-12-19')).toMatchObject({ afterGap: true, calendar: { band: null } })
    await saveRating(db, REAL, '2026-12-19', 'item01', 5)
    expect(await load('2026-12-19')).toMatchObject({ afterGap: true, calendar: { band: null } })
    expect(await load('2026-12-20')).toMatchObject({ afterGap: false, calendar: { band: { day: 6 } } })
  })

  it('no band without a confirmed start: a TEST one, or an estimated one, does not count (D6, D14)', async () => {
    await saveRating(db, REAL, '2026-12-22', 'item01', 5)
    await start('2026-12-21', 'test')
    await saveCycleStart(db, 'real', '2026-12-22', true)
    expect((await load()).calendar.band).toBeNull()
    expect((await loadHome(db, placeholderQuestionnaire, TEST_SCOPE, TODAY)).calendar).toMatchObject({ band: { day: 3 }, days: { length: 3 } })
  })
})

describe('"Last backup", or the reminder (D106, D190)', () => {
  const at = (day: number, hour = 20) => new Date(2026, 11, day, hour)
  const on = (now: Date) => loadHome(db, q, REAL, TODAY, now)

  it('no real answers: neither, whatever is in the TEST set or was backed up before', async () => {
    await saveRating(db, TEST_SCOPE, TODAY, 'item01', 2)
    expect(await on(at(23))).toMatchObject({ reminderDue: false, lastBackup: null })
    await recordBackupMade(db, at(20).toISOString(), at(20))
    expect(await on(at(23))).toMatchObject({ reminderDue: false, lastBackup: null })
  })

  it('a note alone counts like an answer (D255), a TEST note never', async () => {
    await saveNote(db, 'test', TODAY, 'Test note.', at(23), at(23))
    expect(await on(at(23))).toMatchObject({ reminderDue: false, lastBackup: null })
    await saveNote(db, 'real', TODAY, 'Made-up note.', at(23), at(23))
    expect(await on(at(23))).toMatchObject({ reminderDue: true, lastBackup: null })
    await recordBackupMade(db, at(22).toISOString(), at(22))
    expect(await on(at(23))).toMatchObject({ reminderDue: false, lastBackup: '2026-12-22' })
  })

  it('never backed up: the reminder', async () => {
    await saveRating(db, REAL, TODAY, 'item01', 2)
    expect(await on(at(23))).toMatchObject({ reminderDue: true, lastBackup: null })
  })

  it('backed up: its day, and from 7 days on the reminder in its place, never both', async () => {
    await saveRating(db, REAL, '2026-12-16', 'item01', 2)
    await recordBackupMade(db, at(16).toISOString(), at(16))
    expect(await on(at(23, 19))).toMatchObject({ reminderDue: false, lastBackup: '2026-12-16' })
    expect(await on(at(23, 20))).toMatchObject({ reminderDue: true, lastBackup: null })
  })
})

it('"Last 7 days" counts any answer, bleeding included, but not a cleared day', async () => {
  await answerAnyBleeding(db, 'real', '2026-12-22', false)
  await saveRating(db, REAL, '2026-12-21', 'item01', 3)
  await saveRating(db, REAL, '2026-12-21', 'item01', null)
  await saveRating(db, REAL, TODAY, 'item01', 3)
  expect((await load()).lastSevenDays).toBe('2 days recorded')
})

it('a note never changes a count, the welcome, the cycle day or a status, only which days can be opened (D256)', async () => {
  await answerAnyBleeding(db, 'real', '2026-12-18', true)
  await answerPeriodStart(db, 'real', '2026-12-18', true)
  await saveRating(db, REAL, '2026-12-19', 'item01', 3)
  const before = await load()
  expect(before).toMatchObject({ afterGap: true, todayStatus: 'Not recorded', lastSevenDays: null })
  for (const date of ['2026-12-10', '2026-12-20', '2026-12-21', '2026-12-22', TODAY]) await saveNote(db, 'real', date, 'Made-up note.', new Date(), new Date())
  const after = await load()
  expect(after.calendar.days[0]).toEqual({ date: '2026-12-10', status: 'Not recorded' })
  expect({ ...after, calendar: { ...after.calendar, days: after.calendar.days.slice(1) } }).toEqual(before)
  expect(JSON.stringify(after)).not.toContain('Made-up')
})

it('"Last 7 days" in the first week of a record stays the same with an older note (D256)', async () => {
  await saveRating(db, REAL, '2026-12-22', 'item01', 3)
  for (const day of [10, 11, 12, 13, 14, 15]) await saveNote(db, 'real', `2026-12-${day}`, 'Made-up note.', new Date(), new Date())
  expect((await load()).lastSevenDays).toBe('1 day recorded')
})

it('nothing it returns is a rating, only how much was answered (hard rule 4)', async () => {
  await saveRating(db, REAL, '2026-12-22', 'item01', 5)
  expect(JSON.stringify(await load())).not.toMatch(/item\d|ratings|"value"/)
})

describe("what's on Home (D196, D197)", () => {
  it('is read with everything else, and is the same for test and real answers', async () => {
    expect((await load()).layout).toEqual(NORMAL_LAYOUT)
    const changed = await changeHomeLayout(db, { block: 'calendar', shown: false })
    expect((await load()).layout).toEqual(changed)
    expect((await loadHome(db, placeholderQuestionnaire, TEST_SCOPE, TODAY)).layout).toEqual(changed)
  })

  it('if only that setting is damaged or can\'t be read, Home opens in the normal order', async () => {
    await saveRating(db, REAL, TODAY, 'item01', 5)
    await db.put('settings', { key: 'homeBlocks', value: { order: 7 } })
    expect(await load()).toMatchObject({ layout: NORMAL_LAYOUT, todayStatus: 'Partly answered' })

    const cannotRead = (what: string) => new Proxy(db, {
      get: (target, name) => {
        const value = Reflect.get(target, name, target)
        if (typeof value !== 'function') return value
        if (name !== 'get') return value.bind(target)
        return async (store: 'settings', key: string) => (key === what ? Promise.reject(new Error('made up')) : target.get(store, key))
      },
    })
    expect(await loadHome(cannotRead('homeBlocks'), q, REAL, TODAY)).toMatchObject({ layout: NORMAL_LAYOUT, todayStatus: 'Partly answered' })
    // Anything else that can't be read is still a problem (D147).
    await expect(loadHome(cannotRead('lastBackup'), q, REAL, TODAY)).rejects.toThrow('made up')
  })
})
