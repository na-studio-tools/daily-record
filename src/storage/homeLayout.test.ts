// "What's on Home" and the colour (D199) in the settings store (D196, D197): saving a
// change, two quick changes, and that the backup, the spreadsheet and a restore don't
// know about them.
// Uses the in-memory stand-in database. All data is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupText, buildBackup, parseBackup } from '../export/backup.ts'
import { readSnapshot, restoreBackup } from '../export/restore.ts'
import { buildSpreadsheetRows, spreadsheetCsv } from '../export/spreadsheet.ts'
import { NORMAL_LAYOUT } from '../home/homeBlocks.ts'
import { DB_VERSION, openTrackerDB, type Scope, type TrackerDatabase } from './db.ts'
import { answerAnyBleeding, saveRating } from './records.ts'
import { changeHomeLayout, getHomeLayout, getTheme, saveTheme } from './settings.ts'

const REAL: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
const T = '2026-12-18T21:00:00.000Z'
const AT = new Date(T)

let db: TrackerDatabase
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTrackerDB()
})
afterEach(() => db.close())
const said = async () => (await getHomeLayout(db)).map((row) => (row.shown ? row.block : `(${row.block})`)).join(' ')

describe('saving a change', () => {
  it('nothing is stored until someone changes something', async () => {
    expect(await getHomeLayout(db)).toEqual(NORMAL_LAYOUT)
    expect(await db.count('settings')).toBe(0)
  })

  it('is one entry, returns what is stored, and is still there after opening again', async () => {
    expect(await changeHomeLayout(db, { block: 'calendar', shown: false })).toEqual(await getHomeLayout(db))
    await changeHomeLayout(db, { block: 'calendar', move: 'down' })
    expect(await db.count('settings')).toBe(1)
    db.close()
    db = await openTrackerDB()
    expect(await said()).toBe('lastSevenDays (calendar) lastBackup')
    expect(db.version).toBe(DB_VERSION)
  })

  it('quick changes, none waited for: all kept, in the order they were made (D197)', async () => {
    const results = await Promise.all([
      changeHomeLayout(db, { block: 'calendar', shown: false }),
      changeHomeLayout(db, { block: 'calendar', move: 'down' }),
      changeHomeLayout(db, { block: 'lastBackup', shown: false }),
      changeHomeLayout(db, { block: 'calendar', move: 'down' }),
      changeHomeLayout(db, { block: 'lastBackup', shown: true }),
    ])
    expect(await said()).toBe('lastSevenDays lastBackup (calendar)')
    expect(results.at(-1)).toEqual(await getHomeLayout(db))
  })

  it('two open copies: changes to different things are both kept, and the last one wins on the same thing', async () => {
    const second = await openTrackerDB()
    await changeHomeLayout(db, { block: 'calendar', shown: false })
    await changeHomeLayout(second, { block: 'lastBackup', move: 'up' })
    expect(await said()).toBe('(calendar) lastBackup lastSevenDays')
    await changeHomeLayout(second, { block: 'calendar', shown: true })
    second.close()
    expect(await said()).toBe('calendar lastBackup lastSevenDays')
  })

  it('a damaged entry reads as the normal order, and the next change repairs it', async () => {
    await db.put('settings', { key: 'homeBlocks', value: 'broken' })
    expect(await getHomeLayout(db)).toEqual(NORMAL_LAYOUT)
    await changeHomeLayout(db, { block: 'lastBackup', shown: false })
    expect(await said()).toBe('calendar lastSevenDays (lastBackup)')
  })

  it('a save that fails is reported, and changes nothing', async () => {
    await changeHomeLayout(db, { block: 'calendar', shown: false })
    const failing = new Proxy(db, {
      get: (target, name) => {
        const value = Reflect.get(target, name, target)
        if (name !== 'transaction') return typeof value === 'function' ? value.bind(target) : value
        return (...given: Parameters<TrackerDatabase['transaction']>) => {
          const tx = target.transaction(...given)
          tx.objectStore('settings').get('x').then(() => tx.abort(), () => {})
          return tx
        }
      },
    })
    await expect(changeHomeLayout(failing, { block: 'calendar', shown: true })).rejects.toBeTruthy()
    expect(await said()).toBe('(calendar) lastSevenDays lastBackup')
  })
})

describe('the colour (D199)', () => {
  it('is Lavender, with nothing stored, until someone chooses', async () => {
    expect(await getTheme(db)).toBe('lavender')
    expect(await db.count('settings')).toBe(0)
  })

  it('is one entry, still there after opening again, and leaves "What\'s on Home" alone', async () => {
    await changeHomeLayout(db, { block: 'calendar', shown: false })
    await Promise.all([saveTheme(db, 'cocoa'), saveTheme(db, 'blueberry')]) // the last one wins
    db.close()
    db = await openTrackerDB()
    expect(await getTheme(db)).toBe('blueberry')
    expect(await said()).toBe('(calendar) lastSevenDays lastBackup')
    expect([await db.count('settings'), db.version]).toEqual([2, DB_VERSION])
  })

  it('damaged: Lavender', async () => {
    await db.put('settings', { key: 'colour', value: { name: 'cocoa' } })
    expect(await getTheme(db)).toBe('lavender')
  })
})

describe('the backup, the spreadsheet and a restore', () => {
  const files = async () => {
    const snapshot = await readSnapshot(db)
    return { backup: backupText(buildBackup(snapshot, AT)), spreadsheet: spreadsheetCsv(buildSpreadsheetRows({ ratings: snapshot.ratings, bleeding: snapshot.bleeding }, '2026-12-19')) }
  }

  it('the backup holds them (D255), the answers in it don\'t change, and the spreadsheet is exactly the same', async () => {
    await saveRating(db, REAL, '2026-12-18', 'item01', 4, AT)
    await answerAnyBleeding(db, 'real', '2026-12-18', false, AT)
    const before = await files()
    await changeHomeLayout(db, { block: 'calendar', shown: false })
    await changeHomeLayout(db, { block: 'lastBackup', move: 'up' })
    await saveTheme(db, 'cocoa')
    expect(await db.count('settings')).toBe(2)
    const after = await files()
    expect(after.spreadsheet).toBe(before.spreadsheet)
    const [one, other] = [JSON.parse(before.backup), JSON.parse(after.backup)]
    expect(one.stores.settings).toMatchObject({ homeBlocks: null, colour: null })
    expect(other.stores.settings).toMatchObject({
      colour: 'cocoa',
      homeBlocks: [{ block: 'calendar', shown: false }, { block: 'lastBackup', shown: true }, { block: 'lastSevenDays', shown: true }],
    })
    delete one.stores.settings
    delete other.stores.settings
    expect(other).toEqual(one)
    expect(before.backup).toContain('item01')
    expect(before.spreadsheet).toContain('item01')
  })

  // The text of a backup file made by version e851f7b2, before this setting existed.
  const OLD_FILE = '{"format":"daily-record-backup","formatVersion":1,"databaseVersion":2,"exportedAt":"2026-12-18T21:00:00.000Z","counts":{"ratings":1,"bleeding":0,"cycleStarts":0,"history":1,"notes":0},"stores":{"ratings":[{"instrumentId":"instrument-a","date":"2026-12-18","itemId":"item01","value":4,"firstSavedAt":"2026-12-18T21:00:00.000Z","lastEditedAt":"2026-12-18T21:00:00.000Z"}],"bleeding":[],"cycleStarts":[],"history":[{"id":1,"dataset":"real","instrumentId":"instrument-a","store":"ratings","key":"instrument-a|2026-12-18|item01","oldValue":null,"newValue":4,"at":"2026-12-18T21:00:00.000Z"}],"notes":[],"settings":{"questionnaire":null,"lastRealInstrumentId":null,"persistentStorage":null}}}'

  it('a backup made before this change still restores, and leaves the settings alone', async () => {
    const parsed = parseBackup(OLD_FILE)
    if (!parsed.ok) throw new Error(parsed.errors.join(' '))
    await changeHomeLayout(db, { block: 'calendar', shown: false })
    await saveTheme(db, 'cocoa')
    await saveRating(db, REAL, '2026-12-01', 'item02', 6, AT)

    expect(await restoreBackup(db, parsed.backup, { replace: true })).toBe('restored')
    expect((await db.getAll('ratings')).map((r) => [r.date, r.itemId, r.value])).toEqual([['2026-12-18', 'item01', 4]])
    expect(await getTheme(db)).toBe('cocoa')
    expect(await said()).toBe('(calendar) lastSevenDays lastBackup')
  })
})
