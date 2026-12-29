// Tests for the readable spreadsheet (D7, D68 rules 4–6, D72).
// All data here is made up.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { readSnapshot } from './restore.ts'
import {
  BLEEDING_QUESTION_IDS,
  SPREADSHEET_COLUMNS,
  buildSpreadsheetRows,
  csvCell,
  datesFrom,
  spreadsheetCsv,
  spreadsheetFileName,
  spreadsheetRange,
  type SpreadsheetRow,
  type SpreadsheetSource,
} from './spreadsheet.ts'
import { TEST_SCOPE, openTrackerDB, type BleedingRecord, type RatingRecord, type Scope } from '../storage/db.ts'
import { saveNote } from '../storage/notes.ts'
import { answerAnyBleeding, answerBleedingKind, answerPeriodStart, saveRating } from '../storage/records.ts'

const T1 = '2026-12-18T20:00:00.000Z'
const T2 = '2026-12-18T20:05:00.000Z'
// Stands in for licensed wording: it must never appear in the spreadsheet.
const SECRET = 'MADE-UP-WORDING-ZEBRA'
const ITEM_IDS = Array.from({ length: 14 }, (_, i) => `item${String(i + 1).padStart(2, '0')}`)

const rating = (date: string, itemId: string, value: RatingRecord['value'], instrumentId = 'instrument-a'): RatingRecord => ({
  instrumentId, date, itemId, value, firstSavedAt: T1, lastEditedAt: T2,
})
const bleed = (date: string, answers: Pick<BleedingRecord, 'anyBleeding' | 'value' | 'periodStart'>, dataset: 'real' | 'test' = 'real'): BleedingRecord => ({
  dataset, date, ...answers, firstSavedAt: T1, lastEditedAt: T2,
})
const snap = (parts: Partial<SpreadsheetSource>): SpreadsheetSource => ({ ratings: [], bleeding: [], ...parts })
const find = (rows: SpreadsheetRow[], date: string, questionId: string, instrumentId = '') =>
  rows.find((r) => r.date === date && r.questionId === questionId && r.instrumentId === (questionId.startsWith('item') ? instrumentId || 'instrument-a' : ''))!

describe('which days and rows', () => {
  it('has no rows when there are no real answers', () => {
    expect(buildSpreadsheetRows(snap({}), '2026-12-20')).toEqual([])
  })

  it('never includes test answers, and they never stretch the dates (D6)', () => {
    const rows = buildSpreadsheetRows(
      snap({
        ratings: [rating('2026-12-18', 'item01', 3), rating('2026-12-01', 'item01', 5, 'placeholder')],
        bleeding: [bleed('2026-12-02', { anyBleeding: true, value: 'spotting', periodStart: true }, 'test')],
      }),
      '2026-12-18',
    )
    expect(rows.every((r) => r.instrumentId !== 'placeholder')).toBe(true)
    expect(new Set(rows.map((r) => r.date))).toEqual(new Set(['2026-12-18']))
    expect(find(rows, '2026-12-18', 'bleeding_any').status).toBe('not answered')
  })

  it('has no rows when there are only test answers', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3, 'placeholder')] }), '2026-12-20')
    expect(rows).toEqual([])
  })

  it('covers every date from the first recorded day to the export day', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3)] }), '2026-12-21')
    expect([...new Set(rows.map((r) => r.date))]).toEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'])
    expect(spreadsheetRange(rows)).toEqual({ dayCount: 4, firstDate: '2026-12-18', lastDate: '2026-12-21' })
  })

  it('has 17 rows a day with one question file, in D40 order: 3 bleeding questions, then item01–item14', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3)] }), '2026-12-18')
    expect(rows.map((r) => r.questionId)).toEqual([...BLEEDING_QUESTION_IDS, ...ITEM_IDS])
  })

  it('gives sections from the code groups: bleeding, symptom (items 1–11), impact (items 12–14)', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3)] }), '2026-12-18')
    expect(rows.map((r) => r.section)).toEqual([
      ...Array(3).fill('bleeding'), ...Array(11).fill('symptom'), ...Array(3).fill('impact'),
    ])
  })
})

describe('missing is never 0', () => {
  const rows = buildSpreadsheetRows(
    snap({
      ratings: [rating('2026-12-18', 'item01', 3), rating('2026-12-18', 'item02', null), rating('2026-12-20', 'item14', 6)],
    }),
    '2026-12-21',
  )

  it('a gap day is in the spreadsheet: every row blank, "day not recorded", no times', () => {
    const gap = rows.filter((r) => r.date === '2026-12-19')
    expect(gap).toHaveLength(17)
    for (const r of gap) {
      expect(r).toMatchObject({ answer: '', status: 'day not recorded', firstSavedAtUtc: '', lastEditedAtUtc: '' })
    }
    expect(rows.filter((r) => r.date === '2026-12-21').every((r) => r.status === 'day not recorded')).toBe(true)
  })

  it('a question left empty on a recorded day is blank, "not answered", with no times', () => {
    expect(find(rows, '2026-12-18', 'item03')).toMatchObject({ answer: '', status: 'not answered', firstSavedAtUtc: '' })
  })

  it('a rating answered then cleared is blank, "cleared", with its save times (D72)', () => {
    expect(find(rows, '2026-12-18', 'item02')).toMatchObject({ answer: '', status: 'cleared', firstSavedAtUtc: T1, lastEditedAtUtc: T2 })
  })

  it('an answered rating shows its value and UTC save times exactly as stored', () => {
    expect(find(rows, '2026-12-18', 'item01')).toMatchObject({ answer: '3', status: 'answered', firstSavedAtUtc: T1, lastEditedAtUtc: T2 })
  })

  it('no answer anywhere is 0', () => {
    expect(rows.some((r) => r.answer === '0')).toBe(false)
    const csv = spreadsheetCsv(rows)
    for (const line of csv.trim().split('\r\n').slice(1)) {
      expect(line.split(',')[4]).not.toBe('0')
    }
  })
})

describe('bleeding questions (D39)', () => {
  const day = (answers: Pick<BleedingRecord, 'anyBleeding' | 'value' | 'periodStart'>) =>
    buildSpreadsheetRows(snap({ bleeding: [bleed('2026-12-18', answers)] }), '2026-12-18').slice(0, 3)

  it('after a No, the two follow-ups are blank and "not asked" (D72)', () => {
    expect(day({ anyBleeding: false, value: 'none', periodStart: null })).toEqual([
      { instrumentId: '', date: '2026-12-18', section: 'bleeding', questionId: 'bleeding_any', answer: 'no', status: 'answered', firstSavedAtUtc: T1, lastEditedAtUtc: T2 },
      { instrumentId: '', date: '2026-12-18', section: 'bleeding', questionId: 'bleeding_type', answer: '', status: 'not asked', firstSavedAtUtc: '', lastEditedAtUtc: '' },
      { instrumentId: '', date: '2026-12-18', section: 'bleeding', questionId: 'period_start', answer: '', status: 'not asked', firstSavedAtUtc: '', lastEditedAtUtc: '' },
    ])
  })

  it('after a Yes, the follow-ups show their answers', () => {
    const rows = day({ anyBleeding: true, value: 'spotting', periodStart: true })
    expect(rows.map((r) => [r.answer, r.status])).toEqual([['yes', 'answered'], ['spotting', 'answered'], ['yes', 'answered']])
  })

  it('after a Yes, an unanswered follow-up is "not answered"', () => {
    const rows = day({ anyBleeding: true, value: null, periodStart: null })
    expect(rows.map((r) => r.status)).toEqual(['answered', 'not answered', 'not answered'])
  })

  it('"period start: No" is shown as no', () => {
    expect(day({ anyBleeding: true, value: 'bleeding', periodStart: false })[2].answer).toBe('no')
  })

  it('the first question answered then cleared is "cleared", and the follow-ups "not asked"', () => {
    const rows = day({ anyBleeding: null, value: null, periodStart: null })
    expect(rows.map((r) => r.status)).toEqual(['cleared', 'not asked', 'not asked'])
    expect(rows[0].firstSavedAtUtc).toBe(T1)
  })

  it('a day with only ratings: the first question "not answered", the follow-ups "not asked"', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3)] }), '2026-12-18')
    expect(rows.slice(0, 3).map((r) => r.status)).toEqual(['not answered', 'not asked', 'not asked'])
  })

  it('with bleeding answers but no ratings at all, there are only the 3 bleeding rows (no question file to list items for)', () => {
    const rows = buildSpreadsheetRows(snap({ bleeding: [bleed('2026-12-18', { anyBleeding: false, value: 'none', periodStart: null })] }), '2026-12-18')
    expect(rows).toHaveLength(3)
  })
})

describe('two question files (D68 rule 5, D72)', () => {
  const rows = buildSpreadsheetRows(
    snap({ ratings: [rating('2026-12-18', 'item01', 3, 'instrument-a'), rating('2026-12-19', 'item01', 4, 'instrument-b')] }),
    '2026-12-19',
  )

  it('each instrumentId gets its own full set of item rows on every date', () => {
    for (const date of ['2026-12-18', '2026-12-19']) {
      for (const id of ['instrument-a', 'instrument-b']) {
        expect(rows.filter((r) => r.date === date && r.instrumentId === id).map((r) => r.questionId)).toEqual(ITEM_IDS)
      }
    }
  })

  it('bleeding rows appear once per date, with instrument_id blank', () => {
    expect(rows.filter((r) => r.section === 'bleeding')).toHaveLength(6)
    expect(rows.filter((r) => r.section === 'bleeding').every((r) => r.instrumentId === '')).toBe(true)
  })

  it('a file not used on a recorded day shows "not answered" there', () => {
    expect(rows.find((r) => r.date === '2026-12-18' && r.instrumentId === 'instrument-b' && r.questionId === 'item01')!.status).toBe('not answered')
    expect(rows.find((r) => r.date === '2026-12-19' && r.instrumentId === 'instrument-b' && r.questionId === 'item01')!.answer).toBe('4')
  })
})

describe('the CSV file', () => {
  const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3)] }), '2026-12-18')
  const csv = spreadsheetCsv(rows)

  it('starts with the UTF-8 marker and the header row, with Windows-style line ends', () => {
    expect(csv.startsWith('\uFEFFinstrument_id,date,section,question_id,answer,status,first_saved_at_utc,last_edited_at_utc\r\n')).toBe(true)
    expect(SPREADSHEET_COLUMNS).toHaveLength(8)
    expect(csv.endsWith('\r\n')).toBe(true)
    expect(csv.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('has one line per row, with 8 cells each', () => {
    const lines = csv.slice(1).trim().split('\r\n')
    expect(lines).toHaveLength(1 + 17)
    for (const line of lines) expect(line.split(',')).toHaveLength(8)
    expect(lines[4]).toBe(`instrument-a,2026-12-18,symptom,item01,3,answered,${T1},${T2}`)
    expect(lines[1]).toBe(',2026-12-18,bleeding,bleeding_any,,not answered,,')
  })

  it('never contains question wording, even when the stored question file has some (rule 4)', () => {
    const withWording = {
      ...snap({ ratings: [rating('2026-12-18', 'item01', 3)] }),
      settings: [{ key: 'questionnaire', value: { loadedAt: T1, questionnaire: { items: [{ id: 'item01', text: SECRET }] } } }],
    }
    expect(spreadsheetCsv(buildSpreadsheetRows(withWording, '2026-12-18'))).not.toContain(SECRET)
  })

  it('a header-only file for no rows', () => {
    expect(spreadsheetCsv([])).toBe('\uFEFF' + SPREADSHEET_COLUMNS.join(',') + '\r\n')
  })
})

describe('csvCell: safe cells', () => {
  it('leaves ordinary text alone', () => {
    expect(csvCell('instrument-a')).toBe('instrument-a')
    expect(csvCell('')).toBe('')
    expect(csvCell('not answered')).toBe('not answered')
  })
  it('puts text with commas, quote marks or line breaks in quote marks', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
    expect(csvCell(' padded ')).toBe('" padded "')
  })
  it("adds a ' in front of anything a spreadsheet could read as a formula", () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('+44')).toBe("'+44")
    expect(csvCell('-5')).toBe("'-5")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`)
  })
  it('an instrumentId that looks like a formula is made safe in the file', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-18', 'item01', 3, '=cmd')] }), '2026-12-18')
    expect(spreadsheetCsv(rows)).toContain("'=cmd,2026-12-18,symptom,item01,3,answered")
  })
})

describe('dates and file name', () => {
  it('lists every date, across month and year ends and leap days', () => {
    expect(datesFrom('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(datesFrom('2028-02-28', '2028-03-01')).toEqual(['2028-02-28', '2028-02-29', '2028-03-01'])
    expect(datesFrom('2026-12-18', '2026-12-18')).toEqual(['2026-12-18'])
  })
  it("names the file with the phone's own date, never like a question file", () => {
    const name = spreadsheetFileName(new Date(2026, 11, 20, 23, 30))
    expect(name).toBe('daily-record-2026-12-20.csv')
    expect(name).not.toMatch(/question/i)
  })
  it('goes up to the last record if it is after the export day', () => {
    const rows = buildSpreadsheetRows(snap({ ratings: [rating('2026-12-22', 'item01', 3)] }), '2026-12-20')
    expect(spreadsheetRange(rows)).toEqual({ dayCount: 1, firstDate: '2026-12-22', lastDate: '2026-12-22' })
  })
})

describe('from the database', () => {
  it('builds the spreadsheet from answers saved by the app itself', async () => {
    globalThis.indexedDB = new IDBFactory()
    const db = await openTrackerDB()
    const A: Scope = { dataset: 'real', instrumentId: 'instrument-a' }
    const at = new Date(T1)
    await answerAnyBleeding(db, 'real', '2026-12-18', true, at)
    await answerBleedingKind(db, 'real', '2026-12-18', 'bleeding', at)
    await answerPeriodStart(db, 'real', '2026-12-18', true, at)
    await saveRating(db, A, '2026-12-18', 'item05', 4, at)
    await saveRating(db, A, '2026-12-20', 'item14', 2, at)
    await saveRating(db, TEST_SCOPE, '2026-12-19', 'item01', 6, at) // test: never shown
    // Notes (D255): one on a recorded day, and one long before, which must not stretch the dates.
    await saveNote(db, 'real', '2026-12-18', 'MADE-UP-NOTE-WORDS', at, at)
    await saveNote(db, 'real', '2026-12-01', 'MADE-UP-NOTE-WORDS', at, at)

    const snapshot = await readSnapshot(db)
    expect(snapshot.notes).toHaveLength(2)
    // @ts-expect-error: anything with notes in it is refused before the app is even built.
    buildSpreadsheetRows(snapshot, '2026-12-20')
    const rows = buildSpreadsheetRows({ ratings: snapshot.ratings, bleeding: snapshot.bleeding }, '2026-12-20')
    db.close()
    expect(spreadsheetCsv(rows)).not.toMatch(/note|MADE-UP/i)

    expect(rows).toHaveLength(3 * 17)
    expect(rows.slice(0, 3).map((r) => r.answer)).toEqual(['yes', 'bleeding', 'yes'])
    expect(find(rows, '2026-12-18', 'item05').answer).toBe('4')
    expect(rows.filter((r) => r.date === '2026-12-19').every((r) => r.status === 'day not recorded')).toBe(true)
    expect(find(rows, '2026-12-20', 'item14').answer).toBe('2')
  })
})
