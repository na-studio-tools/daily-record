// Tests for building and checking backup files. Pure functions, no database.
// All data here is made up.

import { describe, expect, it } from 'vitest'
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  MAX_BACKUP_BYTES,
  backupFileName,
  backupText,
  buildBackup,
  isIsoTime,
  parseBackup,
  shouldPromptBackup,
  type ReminderFacts,
  summarizeBackup,
  type Snapshot,
} from './backup.ts'
import { DB_VERSION, type RatingRecord } from '../storage/db.ts'

const T = '2026-12-18T20:00:00.000Z'
const T2 = '2026-12-19T09:30:00.000Z'
const NOW = new Date('2026-12-20T18:00:00.000Z')
// Stands in for licensed wording: it must never appear in a backup.
const SECRET = 'MADE-UP-WORDING-ZEBRA'

const realRating = (date: string, itemId: string, value: RatingRecord['value'], instrumentId = 'instrument-a'): RatingRecord => ({
  instrumentId, date, itemId, value, firstSavedAt: T, lastEditedAt: T2,
})

function snapshot(): Snapshot {
  return {
    ratings: [
      realRating('2026-12-18', 'item01', 3),
      realRating('2026-12-18', 'item02', null), // cleared: empty, never 0
      realRating('2026-12-19', 'item14', 6, 'instrument-b'),
      { instrumentId: 'placeholder', date: '2026-12-18', itemId: 'item01', value: 5, firstSavedAt: T, lastEditedAt: T },
    ],
    bleeding: [
      { dataset: 'real', date: '2026-12-18', anyBleeding: true, value: 'bleeding', periodStart: true, firstSavedAt: T, lastEditedAt: T },
      { dataset: 'test', date: '2026-12-18', anyBleeding: false, value: 'none', periodStart: null, firstSavedAt: T, lastEditedAt: T },
    ],
    cycleStarts: [
      { dataset: 'real', date: '2026-12-18', confirmedAt: T, estimated: false },
      { dataset: 'test', date: '2026-12-10', confirmedAt: T, estimated: false },
    ],
    history: [
      { id: 7, dataset: 'real', store: 'cycleStarts', key: '2026-12-18', oldValue: null, newValue: { estimated: false }, at: T },
      { id: 3, dataset: 'real', instrumentId: 'instrument-a', store: 'ratings', key: 'instrument-a|2026-12-18|item01', oldValue: null, newValue: 3, at: T },
      { id: 4, dataset: 'test', instrumentId: 'placeholder', store: 'ratings', key: 'placeholder|2026-12-18|item01', oldValue: null, newValue: 5, at: T },
    ],
    settings: [
      {
        key: 'questionnaire',
        value: {
          loadedAt: T,
          questionnaire: {
            instrumentId: 'instrument-a',
            mode: 'licensed',
            scale: { min: 1, max: 6, labels: [1, 2, 3, 4, 5, 6].map((n) => `${SECRET} label ${n}`) },
            items: [{ id: 'item01', text: `${SECRET} question 1`, group: 'symptom' }],
          },
        },
      },
      { key: 'lastRealInstrumentId', value: 'instrument-a' },
      { key: 'persistentStorage', value: { result: 'granted', askedAt: T } },
      { key: 'lastBackup', value: { at: T } },
      { key: 'someFutureSetting', value: SECRET },
    ],
  }
}

describe('buildBackup', () => {
  const backup = buildBackup(snapshot(), NOW)
  const text = backupText(backup)

  it('says what it is and when it was made', () => {
    expect(backup.format).toBe(BACKUP_FORMAT)
    expect(backup.formatVersion).toBe(BACKUP_FORMAT_VERSION)
    expect(backup.databaseVersion).toBe(DB_VERSION)
    expect(backup.exportedAt).toBe(NOW.toISOString())
  })

  it('holds the real record only: no test answers or test history (D6)', () => {
    expect(backup.stores.ratings.map((r) => r.instrumentId)).toEqual(['instrument-a', 'instrument-a', 'instrument-b'])
    expect(backup.stores.bleeding.map((b) => b.dataset)).toEqual(['real'])
    expect(backup.stores.cycleStarts.map((c) => c.dataset)).toEqual(['real'])
    expect(backup.stores.history.every((h) => h.dataset === 'real')).toBe(true)
    expect(text).not.toContain('placeholder')
    expect(text).not.toContain('"test"')
  })

  it('keeps every save time, and an empty rating stays empty (never 0)', () => {
    expect(backup.stores.ratings[0]).toEqual(realRating('2026-12-18', 'item01', 3))
    expect(backup.stores.ratings[1].value).toBeNull()
    expect(backup.stores.bleeding[0].firstSavedAt).toBe(T)
    expect(backup.stores.cycleStarts[0].confirmedAt).toBe(T)
  })

  it('keeps history oldest first, with its times', () => {
    expect(backup.stores.history.map((h) => h.id)).toEqual([3, 7])
    expect(backup.stores.history.map((h) => h.at)).toEqual([T, T])
  })

  it('never holds the question wording or scale labels (D4, D36), only the instrumentId and load time', () => {
    expect(text).not.toContain(SECRET)
    expect(backup.stores.settings).toEqual({
      questionnaire: { instrumentId: 'instrument-a', loadedAt: T },
      lastRealInstrumentId: 'instrument-a',
      persistentStorage: { result: 'granted', askedAt: T },
    })
  })

  it('copies only known fields, so nothing unexpected is carried along', () => {
    const snap = snapshot()
    ;(snap.ratings[0] as unknown as Record<string, unknown>).extra = SECRET
    expect(backupText(buildBackup(snap, NOW))).not.toContain(SECRET)
  })

  it('counts match the lists, and notes is an empty list (store not built yet)', () => {
    expect(backup.counts).toEqual({ ratings: 3, bleeding: 1, cycleStarts: 1, history: 2, notes: 0 })
    expect(backup.stores.notes).toEqual([])
  })

  it('works with an empty database', () => {
    const empty = buildBackup({ ratings: [], bleeding: [], cycleStarts: [], history: [], settings: [] }, NOW)
    expect(empty.counts).toEqual({ ratings: 0, bleeding: 0, cycleStarts: 0, history: 0, notes: 0 })
    expect(empty.stores.settings).toEqual({ questionnaire: null, lastRealInstrumentId: null, persistentStorage: null })
  })
})

describe('parseBackup', () => {
  const good = () => JSON.parse(backupText(buildBackup(snapshot(), NOW)))
  const parse = (value: unknown) => parseBackup(JSON.stringify(value))
  const errorsOf = (value: unknown) => {
    const result = parse(value)
    expect(result.ok).toBe(false)
    return result.ok ? [] : result.errors
  }

  it('reads back exactly what was written', () => {
    const backup = buildBackup(snapshot(), NOW)
    const result = parseBackup(backupText(backup))
    expect(result).toEqual({ ok: true, backup })
  })

  it('refuses a file that is too big, empty or not readable', () => {
    expect(parseBackup('{}', MAX_BACKUP_BYTES + 1).ok).toBe(false)
    expect(parseBackup('   ').ok).toBe(false)
    expect(parseBackup('{"format": ').ok).toBe(false)
  })

  it('refuses a question file or anything else that is not a backup', () => {
    expect(errorsOf({ instrumentId: 'x', mode: 'licensed', items: [] })).toEqual(["This file isn't a backup from this app."])
    expect(errorsOf([1, 2, 3])).toEqual(["This file isn't a backup from this app."])
  })

  it('refuses a backup made by a newer version of the app', () => {
    const b = good()
    b.formatVersion = BACKUP_FORMAT_VERSION + 1
    expect(errorsOf(b)[0]).toContain('newer version')
  })

  it('refuses a broken format version', () => {
    for (const v of [0, 1.5, '1', null]) {
      const b = good()
      b.formatVersion = v
      expect(parse(b).ok).toBe(false)
    }
  })

  it.each([
    ['a rating of 0', (b: any) => { b.stores.ratings[0].value = 0 }],
    ['a rating of 7', (b: any) => { b.stores.ratings[0].value = 7 }],
    ['a rating of 2.5', (b: any) => { b.stores.ratings[0].value = 2.5 }],
    ['an unknown item', (b: any) => { b.stores.ratings[0].itemId = 'item15' }],
    ['a date that does not exist', (b: any) => { b.stores.ratings[0].date = '2026-02-30' }],
    ['a save time that is not a time', (b: any) => { b.stores.ratings[0].firstSavedAt = 'yesterday' }],
    ['a test rating', (b: any) => { b.stores.ratings[0].instrumentId = 'placeholder' }],
    ['a test bleeding answer', (b: any) => { b.stores.bleeding[0].dataset = 'test' }],
    ['a made-up bleeding answer', (b: any) => { b.stores.bleeding[0].value = 'heavy' }],
    ['a test period start', (b: any) => { b.stores.cycleStarts[0].dataset = 'test' }],
    ['test history', (b: any) => { b.stores.history[0].dataset = 'test' }],
    ['history whose key does not match its instrumentId', (b: any) => { b.stores.history[0].key = 'other|2026-12-18|item01' }],
    ['history with a rating of 0', (b: any) => { b.stores.history[0].newValue = 0 }],
    ['two copies of the same rating', (b: any) => { b.stores.ratings.push({ ...b.stores.ratings[0] }); b.counts.ratings++ }],
    ['two copies of the same day of bleeding answers', (b: any) => { b.stores.bleeding.push({ ...b.stores.bleeding[0] }); b.counts.bleeding++ }],
    ['a count that does not match', (b: any) => { b.counts.ratings = 99 }],
    ['notes (this version cannot restore them)', (b: any) => { b.stores.notes = [{ date: '2026-12-18' }] }],
    ['a missing list', (b: any) => { delete b.stores.history }],
    ['broken settings', (b: any) => { b.stores.settings.lastRealInstrumentId = 5 }],
  ])('refuses %s, and nothing is restored', (_name, breakIt) => {
    const b = good()
    breakIt(b)
    expect(errorsOf(b).length).toBeGreaterThan(0)
  })

  it('never quotes the file in its messages, only positions', () => {
    const b = good()
    b.stores.ratings[1].itemId = SECRET
    b.stores.bleeding[0].value = SECRET
    const errors = errorsOf(b)
    expect(errors).toEqual(['Rating 2 is not valid.', 'Bleeding answer 1 is not valid.'])
    expect(errors.join(' ')).not.toContain(SECRET)
  })

  it('lists at most 10 problems', () => {
    const b = good()
    b.stores.ratings = Array.from({ length: 30 }, () => ({ value: 0 }))
    b.counts.ratings = 30
    expect(errorsOf(b)).toHaveLength(10)
  })

  it('takes nothing but the instrumentId and load time from the questionnaire setting', () => {
    const b = good()
    b.stores.settings.questionnaire.items = [{ text: SECRET }]
    const result = parse(b)
    expect(result.ok).toBe(true)
    if (result.ok) expect(JSON.stringify(result.backup)).not.toContain(SECRET)
  })
})

describe('summarizeBackup', () => {
  it('counts the days with any saved answer and names the question files', () => {
    expect(summarizeBackup(buildBackup(snapshot(), NOW))).toEqual({
      exportedAt: NOW.toISOString(),
      dayCount: 2,
      firstDate: '2026-12-18',
      lastDate: '2026-12-19',
      instrumentIds: ['instrument-a', 'instrument-b'],
    })
  })

  it('says 0 days and no dates for an empty backup', () => {
    const empty = buildBackup({ ratings: [], bleeding: [], cycleStarts: [], history: [], settings: [] }, NOW)
    expect(summarizeBackup(empty)).toMatchObject({ dayCount: 0, firstDate: null, lastDate: null, instrumentIds: [] })
  })
})

describe('shouldPromptBackup (R1, D106)', () => {
  // The phone's own clock: Monday 21 December, 21:00, and so on.
  const on = (day: number, hour = 21, minute = 0) => new Date(2026, 11, day, hour, minute)
  const backup = (saved: Date, made = saved) => ({ savedAt: saved.toISOString(), fileMadeAt: made.toISOString() })
  const MONDAY = backup(on(21))
  const facts = (changes: Partial<ReminderFacts> = {}): ReminderFacts => ({
    hasRealAnswers: true, lastBackup: MONDAY, lastChangeAt: on(22).toISOString(), ...changes,
  })
  const both = ['first', 'done'] as const

  it.each(both)('%s: never without real answers, always if there has never been a backup', (place) => {
    expect(shouldPromptBackup(place, facts({ hasRealAnswers: false, lastBackup: null }), on(30))).toBe(false)
    expect(shouldPromptBackup(place, facts({ lastBackup: null }), on(30))).toBe(true)
  })

  it('first screen: stays hidden for 7 days after a backup, changes or not, then shows', () => {
    for (const lastChangeAt of [null, on(20).toISOString(), on(27).toISOString()]) {
      expect(shouldPromptBackup('first', facts({ lastChangeAt }), on(21, 22))).toBe(false)
      expect(shouldPromptBackup('first', facts({ lastChangeAt }), on(28, 20, 59))).toBe(false)
      expect(shouldPromptBackup('first', facts({ lastChangeAt }), on(28, 21))).toBe(true)
    }
  })

  it('"Done": backed up on Monday, it shows on Thursday, by date and not by hours', () => {
    expect(shouldPromptBackup('done', facts(), on(23, 23, 59))).toBe(false) // Wednesday night
    expect(shouldPromptBackup('done', facts(), on(24, 2, 59))).toBe(false) // still Wednesday's check-in (D28)
    expect(shouldPromptBackup('done', facts(), on(24, 3))).toBe(true) // Thursday, only 54 hours later
    expect(shouldPromptBackup('done', facts(), on(30))).toBe(true)
  })

  it('"Done": a backup at 01:00 on Tuesday belongs to Monday\'s check-in', () => {
    expect(shouldPromptBackup('done', facts({ lastBackup: backup(on(22, 1)) }), on(24, 9))).toBe(true)
  })

  it('"Done": only if something changed since the file was made', () => {
    expect(shouldPromptBackup('done', facts({ lastChangeAt: on(21, 20).toISOString() }), on(30))).toBe(false)
    expect(shouldPromptBackup('done', facts({ lastChangeAt: null }), on(30))).toBe(false)
  })

  it('"Done": an answer given after the file was made, but before Save was tapped, is a change', () => {
    const lastBackup = backup(on(21, 21), on(21, 20))
    expect(shouldPromptBackup('done', facts({ lastBackup, lastChangeAt: on(21, 20, 30).toISOString() }), on(24))).toBe(true)
  })

  it.each(both)('%s: a backup dated in the future counts as due, changes or not', (place) => {
    const nothingNew = { lastChangeAt: on(1).toISOString() }
    expect(shouldPromptBackup(place, facts({ ...nothingNew, lastBackup: backup(new Date(2027, 5, 1)) }), on(22))).toBe(true)
    expect(shouldPromptBackup(place, facts({ ...nothingNew, lastBackup: backup(on(21), new Date(2027, 5, 1)) }), on(22))).toBe(true)
  })

  it.each(both)('%s: so does a time that cannot be read', (place) => {
    const nothingNew = { lastChangeAt: on(1).toISOString() }
    expect(shouldPromptBackup(place, facts({ ...nothingNew, lastBackup: { ...MONDAY, savedAt: 'not a time' } }), on(22))).toBe(true)
    expect(shouldPromptBackup(place, facts({ ...nothingNew, lastBackup: { ...MONDAY, fileMadeAt: 'not a time' } }), on(22))).toBe(true)
  })
})

describe('backupFileName', () => {
  it("uses the phone's own date and says nothing personal", () => {
    const local = new Date(2026, 11, 20, 23, 30) // 20 Dec, 23:30 on this computer
    expect(backupFileName(local)).toBe('daily-record-backup-2026-12-20.json')
    expect(backupFileName(local, 'safety')).toBe('daily-record-backup-2026-12-20-before-restore.json')
  })
  it('is never named like a question file (D44 scan rule)', () => {
    expect(backupFileName(NOW)).not.toMatch(/question/i)
  })
})

describe('isIsoTime', () => {
  it('accepts times exactly as the app saves them', () => {
    expect(isIsoTime(T)).toBe(true)
  })
  it('refuses anything else', () => {
    for (const v of ['2026-12-18', '2026-12-18T20:00:00Z', '2026-02-30T20:00:00.000Z', 5, null]) {
      expect(isIsoTime(v)).toBe(false)
    }
  })
})
