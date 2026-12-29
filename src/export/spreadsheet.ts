// The readable spreadsheet (D7, D68 rules 4–6, D72). Pure functions: they
// only look at the snapshot they are given and never touch the database or
// the screen.
//
// Long format: one row per date per question, for every date from the first
// recorded day to the export day, including days with nothing recorded.
// - Real answers only (D6). Test answers never appear.
// - Never a note, nor that there is one (D255): this code can't be given them, and the page
//   says that they are left out.
// - Item ids only (item01…), never wording: this code is never given the
//   question file (rule 4, D36).
// - Every instrumentId gets its own full set of item rows across the dates,
//   with an instrument_id column. The 3 bleeding questions belong to the app,
//   not the question file, so they appear once per date with instrument_id
//   blank (rule 5, D72).
// - Missing is never 0. A missing answer is blank and its status says why:
//   "not answered", "not asked" (a bleeding follow-up after a No, D39),
//   "cleared" (answered, then cleared; save times kept) or
//   "day not recorded" (D72).
// - No late flag (rule 6), no cycle days, no scores.
// - Times are UTC exactly as stored, in columns ending _utc (D72).
// - Section is the code's group: bleeding / symptom / impact (D72).

import { localDateText, type Snapshot } from './backup.ts'
import { EXPECTED_ITEMS } from '../questions/loadQuestions.ts'
import { PLACEHOLDER_INSTRUMENT_ID, type BleedingRecord, type RatingRecord } from '../storage/db.ts'

export const SPREADSHEET_COLUMNS = [
  'instrument_id',
  'date',
  'section',
  'question_id',
  'answer',
  'status',
  'first_saved_at_utc',
  'last_edited_at_utc',
] as const

export type RowStatus = 'answered' | 'not answered' | 'not asked' | 'cleared' | 'day not recorded'
export type Section = 'bleeding' | 'symptom' | 'impact'

// The app's own bleeding questions (D39), in the order they are asked.
export const BLEEDING_QUESTION_IDS = ['bleeding_any', 'bleeding_type', 'period_start'] as const

export interface SpreadsheetRow {
  instrumentId: string // '' for the bleeding questions
  date: string
  section: Section
  questionId: string
  answer: string // '' when missing: never 0
  status: RowStatus
  firstSavedAtUtc: string // '' when nothing was saved
  lastEditedAtUtc: string
}

// All it may look at. Anything with notes in it is refused before the app is even built.
export type SpreadsheetSource = Pick<Snapshot, 'ratings' | 'bleeding'> & { notes?: never }

// Builds every row. lastDate is the export day (the check-in day, D28).
// Returns no rows if there are no real answers.
export function buildSpreadsheetRows(snapshot: SpreadsheetSource, lastDate: string): SpreadsheetRow[] {
  const ratings = snapshot.ratings.filter((r) => r.instrumentId !== PLACEHOLDER_INSTRUMENT_ID)
  const bleeding = snapshot.bleeding.filter((b) => b.dataset === 'real')
  if (ratings.length === 0 && bleeding.length === 0) return []

  const recordedDates = new Set<string>([...ratings.map((r) => r.date), ...bleeding.map((b) => b.date)])
  const sorted = [...recordedDates].sort()
  const first = sorted[0]
  const last = sorted[sorted.length - 1] > lastDate ? sorted[sorted.length - 1] : lastDate

  const bleedingByDate = new Map(bleeding.map((b) => [b.date, b]))
  const ratingByKey = new Map(ratings.map((r) => [`${r.instrumentId}|${r.date}|${r.itemId}`, r]))
  const instrumentIds = [...new Set(ratings.map((r) => r.instrumentId))].sort()

  const rows: SpreadsheetRow[] = []
  for (const date of datesFrom(first, last)) {
    const recorded = recordedDates.has(date)
    rows.push(...bleedingRows(date, recorded, bleedingByDate.get(date)))
    for (const instrumentId of instrumentIds) {
      for (const item of EXPECTED_ITEMS) {
        rows.push(itemRow(instrumentId, date, item.id, item.group, recorded, ratingByKey.get(`${instrumentId}|${date}|${item.id}`)))
      }
    }
  }
  return rows
}

function emptyRow(instrumentId: string, date: string, section: Section, questionId: string, status: RowStatus): SpreadsheetRow {
  return { instrumentId, date, section, questionId, answer: '', status, firstSavedAtUtc: '', lastEditedAtUtc: '' }
}

function itemRow(
  instrumentId: string,
  date: string,
  itemId: string,
  section: Section,
  dayRecorded: boolean,
  rating: RatingRecord | undefined,
): SpreadsheetRow {
  if (!dayRecorded) return emptyRow(instrumentId, date, section, itemId, 'day not recorded')
  if (!rating) return emptyRow(instrumentId, date, section, itemId, 'not answered')
  return {
    instrumentId,
    date,
    section,
    questionId: itemId,
    answer: rating.value === null ? '' : String(rating.value),
    status: rating.value === null ? 'cleared' : 'answered',
    firstSavedAtUtc: rating.firstSavedAt,
    lastEditedAtUtc: rating.lastEditedAt,
  }
}

// The three bleeding questions for one date. Their save times are the
// times of the day's bleeding record (the three answers are saved together).
function bleedingRows(date: string, dayRecorded: boolean, record: BleedingRecord | undefined): SpreadsheetRow[] {
  const [anyId, typeId, startId] = BLEEDING_QUESTION_IDS
  if (!dayRecorded) return BLEEDING_QUESTION_IDS.map((id) => emptyRow('', date, 'bleeding', id, 'day not recorded'))
  if (!record) {
    // Only ratings were saved that day.
    return [
      emptyRow('', date, 'bleeding', anyId, 'not answered'),
      emptyRow('', date, 'bleeding', typeId, 'not asked'),
      emptyRow('', date, 'bleeding', startId, 'not asked'),
    ]
  }

  const saved = (questionId: string, answer: string): SpreadsheetRow => ({
    instrumentId: '',
    date,
    section: 'bleeding',
    questionId,
    answer,
    status: 'answered',
    firstSavedAtUtc: record.firstSavedAt,
    lastEditedAtUtc: record.lastEditedAt,
  })

  // "Did you have any bleeding or spotting today?" A record with no answer
  // here was answered and then cleared.
  const anyRow =
    record.anyBleeding === null
      ? { ...saved(anyId, ''), status: 'cleared' as const }
      : saved(anyId, record.anyBleeding ? 'yes' : 'no')

  // The follow-ups are only asked after a Yes (D39).
  if (record.anyBleeding !== true) {
    return [anyRow, emptyRow('', date, 'bleeding', typeId, 'not asked'), emptyRow('', date, 'bleeding', startId, 'not asked')]
  }
  const typeRow = record.value === null ? emptyRow('', date, 'bleeding', typeId, 'not answered') : saved(typeId, record.value)
  const startRow =
    record.periodStart === null
      ? emptyRow('', date, 'bleeding', startId, 'not answered')
      : saved(startId, record.periodStart ? 'yes' : 'no')
  return [anyRow, typeRow, startRow]
}

// Every date from first to last, inclusive ("YYYY-MM-DD").
export function datesFrom(first: string, last: string): string[] {
  const dates: string[] = []
  const [y, m, d] = first.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d))
  for (let text = first; text <= last; ) {
    dates.push(text)
    day.setUTCDate(day.getUTCDate() + 1)
    text = day.toISOString().slice(0, 10)
  }
  return dates
}

// ---------- CSV text ----------

const BOM = '\uFEFF' // tells Excel the file is UTF-8; Numbers ignores it
const LINE_END = '\r\n'

// The CSV file's text: a header row, then one line per row.
export function spreadsheetCsv(rows: SpreadsheetRow[]): string {
  const lines = [SPREADSHEET_COLUMNS.join(',')]
  for (const r of rows) {
    lines.push(
      [r.instrumentId, r.date, r.section, r.questionId, r.answer, r.status, r.firstSavedAtUtc, r.lastEditedAtUtc]
        .map(csvCell)
        .join(','),
    )
  }
  return BOM + lines.join(LINE_END) + LINE_END
}

// One cell. A cell starting with = + - @ (or a tab or return) gets a ' in
// front, so a spreadsheet app can't treat it as a formula. A cell with a
// comma, quote mark or line break is put in quote marks, with quote marks
// inside doubled.
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) || safe !== safe.trim() ? `"${safe.replace(/"/g, '""')}"` : safe
}

// e.g. "daily-record-2026-12-20.csv", using the phone's own date.
export function spreadsheetFileName(now: Date): string {
  return `daily-record-${localDateText(now)}.csv`
}

// How many days the spreadsheet covers, and from when to when.
export function spreadsheetRange(rows: SpreadsheetRow[]): { dayCount: number; firstDate: string | null; lastDate: string | null } {
  if (rows.length === 0) return { dayCount: 0, firstDate: null, lastDate: null }
  const dates = new Set(rows.map((r) => r.date))
  return { dayCount: dates.size, firstDate: rows[0].date, lastDate: rows[rows.length - 1].date }
}
