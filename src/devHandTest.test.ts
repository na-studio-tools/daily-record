// The pretend clock and pretend trouble for hand tests (D48, D147). Dev only, never in the build.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDayAnswers } from './checkin/loadDay.ts'
import { isBackupReminderDue } from './export/reminderDue.ts'
import { addMadeUpBackup, addMadeUpRecord, changeHeldNotes, clockNote, hasHeldNotes, readHandTestOptions, startPretendClock, startPretendTextSize, tabStorage, withTrouble, type HandTestOptions } from './devHandTest.ts'
import { DB_NAME, openTrackerDB, TEST_SCOPE, type TrackerDatabase } from './storage/db.ts'
import { getNote, saveNote } from './storage/notes.ts'
import { saveRating } from './storage/records.ts'
import { createRescue } from './notes/rescue.ts'
import { getStoredQuestionnaire } from './storage/settings.ts'

const RealDate = globalThis.Date

// A stand-in for the page: only what "coming back" needs.
function madeUpPage() {
  const listeners: (() => void)[] = []
  const page = { visibilityState: 'visible', addEventListener: (_: string, run: () => void) => listeners.push(run) }
  const become = (state: string) => {
    page.visibilityState = state
    for (const run of listeners) run()
  }
  return { page: page as unknown as Document, leave: () => become('hidden'), comeBack: () => become('visible'), listeners }
}

const options = (search: string) => readHandTestOptions(search) as HandTestOptions

describe('the pretend text size (D260)', () => {
  const sizes = (search: string) => {
    const { page, leave, comeBack } = madeUpPage()
    const set: number[] = []
    startPretendTextSize(readHandTestOptions(search), page, (base) => set.push(base))
    for (let i = 0; i < 2; i++) { leave(); comeBack() }
    return set
  }
  it('is set at once, and with two sizes it changes each time you come back', () => {
    expect(sizes('?handtest=a1&text=135')).toEqual([24.3])
    expect(sizes('?handtest=a1&text=100-165')).toEqual([18, 29.7, 18])
  })
  it('stays within what the phone can ask for', () => {
    expect(sizes('?handtest=a1&text=82')).toEqual([(18 * 14) / 17])
    expect(sizes('?handtest=a1&text=200')).toEqual([36])
  })
  it('does nothing without the switch, or with one it does not understand', () => {
    for (const search of ['', '?text=135', '?handtest=a1', '?handtest=a1&text=', '?handtest=a1&text=300', '?handtest=a1&text=50', '?handtest=a1&text=big', '?handtest=a1&text=100-', '?handtest=a1&text=100-900']) expect(sizes(search), search).toEqual([])
  })
})

describe('the pretend clock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new RealDate(2026, 11, 18, 14, 30) })
  })
  afterEach(() => {
    vi.useRealTimers()
    globalThis.Date = RealDate
  })

  it('starts at the time given, and moves on only when you come back', () => {
    const { page, leave, comeBack } = madeUpPage()
    startPretendClock(options('?handtest=a1&clock=2200&away=3'), page)
    expect(new Date()).toEqual(new RealDate(2026, 11, 18, 22))
    leave()
    expect(new Date().getHours()).toBe(22)
    comeBack()
    expect(new Date()).toEqual(new RealDate(2026, 11, 19, 1))
    expect(Date.now()).toBe(new RealDate(2026, 11, 19, 1).getTime())
    expect(new Date(2026, 0, 2).getDate()).toBe(2) // a date that is given stays as given
  })

  it('leaves the clock alone without the switches, or with ones it does not understand', () => {
    for (const search of ['?handtest=a1', '?handtest=a1&clock=2560&away=0', '?handtest=a1&clock=9&away=x']) {
      const { page, listeners } = madeUpPage()
      const before = globalThis.Date
      startPretendClock(options(search), page)
      expect(globalThis.Date).toBe(before)
      expect(listeners).toHaveLength(0)
      expect(clockNote(options(search))).toBe('')
    }
  })

  it('refuses any database that is not for hand tests', () => {
    const real = { ...options('?handtest=a1&clock=2200'), dbName: DB_NAME }
    expect(() => startPretendClock(real, madeUpPage().page)).toThrow('Only for a hand test database.')
  })
})

describe('pretend trouble: two good saves, then', () => {
  const DAY = '2026-12-18'
  // How a promise ends within a moment.
  const ending = (work: Promise<unknown>) =>
    Promise.race([work.then(() => 'done', () => 'failed'), new Promise((resolve) => setTimeout(() => resolve('stuck'), 50))])

  async function afterTwoSaves(trouble: string) {
    globalThis.indexedDB = new IDBFactory()
    const chosen = options(`?handtest=c1&${trouble}`)
    const db = withTrouble(await openTrackerDB(chosen.dbName), chosen)
    await saveRating(db, TEST_SCOPE, DAY, 'item01', 1)
    await saveRating(db, TEST_SCOPE, DAY, 'item02', 2)
    const save = await ending(saveRating(db, TEST_SCOPE, DAY, 'item03', 3))
    return { save, read: await ending(loadDayAnswers(db, TEST_SCOPE, DAY)), db }
  }

  it.each([
    ['stuck', 'stuck', 'stuck'],
    ['failing', 'failed', 'done'],
    ['broken', 'failed', 'failed'],
  ])('%s: a save is %s, a read is %s', async (trouble, save, read) => {
    expect(await afterTwoSaves(trouble)).toMatchObject({ save, read })
  })

  it('late: only the third save fails, after 3 seconds, and leaves nothing behind (D195)', async () => {
    const { save, db } = await afterTwoSaves('late')
    expect(save).toBe('stuck') // still running after a moment
    const start = performance.now()
    await saveRating(db, TEST_SCOPE, DAY, 'item04', 4) // waits for the one before it, then works
    expect(performance.now() - start).toBeGreaterThan(2500)
    expect((await loadDayAnswers(db, TEST_SCOPE, DAY)).ratings).toEqual({ item01: 1, item02: 2, item04: 4 })
  }, 10_000)

  it('refuses any database that is not for hand tests, and is off without a switch', () => {
    const db = {} as TrackerDatabase
    expect(() => withTrouble(db, { ...options('?handtest=c1&stuck'), dbName: DB_NAME })).toThrow('Only for a hand test database.')
    expect(withTrouble(db, options('?handtest=c1'))).toBe(db)
  })
})

describe('the made-up long record (D190)', () => {
  it('fills an empty hand test database once, only with TEST answers, and leaves the gap empty', async () => {
    const NOW = new RealDate(2026, 11, 18, 20)
    const switches = options('?handtest=e1&record=30&gap=4')
    const db = await openTrackerDB(switches.dbName)
    await addMadeUpRecord(db, switches, NOW)
    const dates = [...new Set((await db.getAll('ratings')).map((r) => r.date))].sort()
    expect(dates[0]).toBe('2026-11-18')
    expect(dates.at(-1)).toBe('2026-12-13')
    expect(new Set((await db.getAll('history')).map((h) => h.dataset))).toEqual(new Set(['test']))
    expect((await db.getAll('cycleStarts')).map((s) => s.date)).toEqual(['2026-12-06'])
    const before = await db.count('history')
    await addMadeUpRecord(db, switches, NOW)
    expect(await db.count('history')).toBe(before)
    db.close()

    const real = await openTrackerDB()
    await expect(addMadeUpRecord(real, switches, NOW)).rejects.toThrow('Only for a hand test database.')
    expect(await real.count('ratings')).toBe(0)
    real.close()
  })
})

describe('the made-up backup (D106)', () => {
  const NOW = new RealDate(2026, 11, 18, 20)
  const REAL = { dataset: 'real', instrumentId: 'handtest-made-up' } as const

  it.each([[2, false], [3, true]])('%i days ago: after a new answer, due on "Done" is %s', async (days, due) => {
    globalThis.indexedDB = new IDBFactory()
    const chosen = options(`?handtest=d1&backedup=${days}`)
    const db = await openTrackerDB(chosen.dbName)
    await addMadeUpBackup(db, chosen, NOW)
    expect((await getStoredQuestionnaire(db))?.questionnaire.items[0].text).toBe('Hand test question 1')
    expect(await isBackupReminderDue(db, 'done', NOW)).toBe(false) // nothing changed since
    await saveRating(db, REAL, '2026-12-18', 'item14', 2, NOW)
    expect(await isBackupReminderDue(db, 'done', NOW)).toBe(due)
    expect(await isBackupReminderDue(db, 'home', NOW)).toBe(false)
    const before = await db.count('history')
    await addMadeUpBackup(db, chosen, NOW) // a reload adds nothing
    expect(await db.count('history')).toBe(before)
    db.close()
  })

  it('refuses any database that is not for hand tests', async () => {
    globalThis.indexedDB = new IDBFactory()
    const db = await openTrackerDB()
    await expect(addMadeUpBackup(db, options('?handtest=d1&backedup=3'), NOW)).rejects.toThrow('Only for a hand test database.')
    db.close()
  })
})

describe('trouble with a note only (D255, D256)', () => {
  const DAY = '2026-12-29'
  const now = new Date(2026, 11, 29, 20)
  const kept = new Map<string, string>()
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key),
  } as unknown as Storage
  let db: TrackerDatabase
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory()
    kept.clear()
    db = await openTrackerDB(`${DB_NAME}-handtest-n`)
  })
  afterEach(() => db.close())
  const save = (to: TrackerDatabase) => saveNote(to, 'test', DAY, 'Made-up note.', now, now)
  const holdOne = () => createRescue(() => storage, db.name).hold([{ dataset: 'test', date: DAY, text: 'Made-up unsaved words.', basis: null, mine: [] }])

  it('&notefailing: no note can be saved, but answers can, and the note can be read', async () => {
    const trouble = withTrouble(db, options('?handtest=n&notefailing'))
    await expect(save(trouble)).rejects.toThrow('made-up failure')
    await saveRating(trouble, TEST_SCOPE, DAY, 'item01', 2)
    expect(await getNote(trouble, 'test', DAY)).toBeUndefined()
  })

  it.each(['notestuck', 'notechanged'])('&%s: a note never finishes saving, and after the reload it works', async (name) => {
    const trouble = withTrouble(db, options(`?handtest=n&${name}`), hasHeldNotes(options('?handtest=n'), storage))
    let done = false
    save(trouble).then(() => { done = true }, () => {})
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(done).toBe(false)
    db.close()

    globalThis.indexedDB = new IDBFactory() // what the reload does to the step that hangs
    db = await openTrackerDB(`${DB_NAME}-handtest-n`)
    holdOne()
    expect(hasHeldNotes(options('?handtest=n'), storage)).toBe(true)
    expect((await save(withTrouble(db, options(`?handtest=n&${name}`), true)))?.text).toBe('Made-up note.')
  })

  it('&notechanged: only after such a reload, the stored note has other words', async () => {
    await changeHeldNotes(db, options('?handtest=n&notechanged'), storage)
    expect(await db.count('notes')).toBe(0)
    holdOne()
    await changeHeldNotes(db, options('?handtest=n'), storage)
    expect(await db.count('notes')).toBe(0)
    await changeHeldNotes(db, options('?handtest=n&notechanged'), storage)
    expect((await getNote(db, 'test', DAY))?.text).toBe('Made-up words from another copy of the app.')
  })

  it('&nocopy: the browser refuses to keep anything', () => {
    expect(() => tabStorage(options('?handtest=n&nocopy'))).toThrow('made-up failure')
    expect(options('?handtest=n').noCopy).toBe(false)
  })

  it('refuses any database that is not for hand tests', async () => {
    const normal = { ...options('?handtest=n&notechanged'), dbName: DB_NAME }
    expect(() => withTrouble(db, normal)).toThrow('Only for a hand test database.')
  })
})
