// DEV ONLY: switches for hand-testing D42 on the laptop (npm run dev).
// The app only reads these when Vite runs in dev mode, so the published app
// never has them (the build removes the code).
//
// Add to the address, after the "?":
//   handtest=1     use a separate made-up database, "pmdd-tracker-handtest-1",
//                  so the normal one on this laptop is never touched.
//                  Any letters or digits can follow "handtest=", for a fresh one.
//   &newer         act as a NEWER version of the app (database version + 1).
//   &pastdays      fill that made-up database with a few past days (D96), once.
//                  Edits to them survive a reload.
//   &record=70     fill it with that many days up to yesterday (1 to 199), once: most
//                  answered in full, some in part, some not at all, and a period
//                  start 12, 40, 68… days ago (D190).
//   &gap=4         leave the last 4 of those days empty (1 to 99).
//   &stubborn      act as an OLD copy from before D42 that never gives way.
//   &clock=2200    a pretend clock that starts at 22:00 today, on each load.
//   &away=3        each time you come back to this tab, the pretend clock has
//                  moved on 3 hours (1 to 99).
//   &text=135      the text at 1.35 times the normal size (82 to 200), as if the phone asked for it.
//   &text=100-165  the same, and each time you come back to this tab it changes to the other one.
//   &backedup=3    a made-up question file, made-up answers and a made-up last
//                  backup 3 check-in days ago (1 to 99), added once (D106).
// The next three work normally for two saves after each load, then:
//   &stuck         no save or read ever finishes.
//   &failing       every save fails, but the day can still be read.
//   &broken        every save and every read fails.
//   &late          only the third save fails, after 3 seconds: time to go Home first (D195).
//                  Every other save works.
// Four for the day's note (D255, D256):
//   &notefailing   no note can be saved or removed.
//   &notestuck     saving a note never finishes, so after 5 seconds the reload screen
//                  shows. (Answers wait behind it: both write to the history.) After
//                  "Reload" notes work again, and the words are saved.
//   &notechanged   the same, but after "Reload" the stored note has other words, as if
//                  another open copy of the app had changed it meanwhile.
//   &nocopy        with one of these two: the words can't be kept over the reload, so the
//                  reload screen shows them.

import { EXPECTED_ITEMS } from './questions/loadQuestions.ts'
import { placeholderQuestionnaire } from './questions/placeholderItems.ts'
import type { Questionnaire } from './questions/types.ts'
import { createRescue } from './notes/rescue.ts'
import { DB_NAME, TEST_SCOPE, type RatingValue, type Scope, type TrackerDatabase } from './storage/db.ts'
import { saveNote } from './storage/notes.ts'
import { answerAnyBleeding, answerBleedingKind, answerPeriodStart, saveRating } from './storage/records.ts'
import { recordBackupMade, storeQuestionnaire } from './storage/settings.ts'
import { LARGEST_BASE, NORMAL_BASE, SMALLEST_BASE } from './textSize.ts'

export interface HandTestOptions {
  dbName: string
  newer: boolean
  stubborn: boolean
  pastDays: boolean
  recordDays: number // 0 = no made-up long record
  gapDays: number
  clock: string | null // "2200", or null for the real time
  awayHours: number // 0 = the clock doesn't jump
  trouble: 'stuck' | 'failing' | 'broken' | 'late' | null
  backedUpDaysAgo: number // 0 = no made-up backup
  noteTrouble: 'notefailing' | 'notestuck' | 'notechanged' | null
  noCopy: boolean
  textSizes: number[] // the page's base in px, one or two. Empty = no pretend text size
}

export function readHandTestOptions(search: string): HandTestOptions | null {
  const params = new URLSearchParams(search)
  if (!params.has('handtest')) return null
  const id = params.get('handtest') || '1'
  if (!/^[a-z0-9]{1,10}$/i.test(id)) return null
  const clock = params.get('clock') ?? ''
  const away = params.get('away') ?? ''
  const backedUp = params.get('backedup') ?? ''
  const record = params.get('record') ?? ''
  const gap = params.get('gap') ?? ''
  return {
    dbName: `${DB_NAME}-handtest-${id}`,
    newer: params.has('newer'),
    stubborn: params.has('stubborn'),
    pastDays: params.has('pastdays'),
    recordDays: /^([1-9]\d?|1\d\d)$/.test(record) ? Number(record) : 0,
    gapDays: /^[1-9]\d?$/.test(gap) ? Number(gap) : 0,
    clock: /^([01]\d|2[0-3])[0-5]\d$/.test(clock) ? clock : null,
    awayHours: /^[1-9]\d?$/.test(away) ? Number(away) : 0,
    trouble: (['stuck', 'failing', 'broken', 'late'] as const).find((name) => params.has(name)) ?? null,
    backedUpDaysAgo: /^[1-9]\d?$/.test(backedUp) ? Number(backedUp) : 0,
    noteTrouble: (['notefailing', 'notestuck', 'notechanged'] as const).find((name) => params.has(name)) ?? null,
    noCopy: params.has('nocopy'),
    textSizes: readTextSizes(params.get('text') ?? ''),
  }
}

function readTextSizes(given: string): number[] {
  if (!/^\d{2,3}(-\d{2,3})?$/.test(given)) return []
  const percents = given.split('-').map(Number)
  if (percents.some((percent) => percent < 82 || percent > 200)) return []
  return percents.map((percent) => Math.min(LARGEST_BASE, Math.max(SMALLEST_BASE, (NORMAL_BASE * percent) / 100)))
}

// Call it before the first screen is drawn, as the phone's own size is read. true = there is
// a pretend size, so the phone's own isn't followed.
export function startPretendTextSize(
  options: HandTestOptions | null,
  page: Pick<Document, 'addEventListener' | 'visibilityState'>,
  set: (base: number) => void,
): boolean {
  const sizes = options?.textSizes ?? []
  if (sizes.length === 0) return false
  let now = 0
  set(sizes[now])
  if (sizes.length === 1) return true
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState !== 'visible') return
    now = 1 - now
    set(sizes[now])
  })
  return true
}

const isPretending = ({ clock, awayHours }: HandTestOptions) => clock !== null || awayHours > 0

// Puts a pretend clock in place of the browser's for the whole page, so every
// day and save time in the hand test agrees. Call it before the app starts:
// its "coming back" step has to run before the app's own.
export function startPretendClock(options: HandTestOptions, page: Pick<Document, 'addEventListener' | 'visibilityState'>): void {
  if (!options.dbName.startsWith(`${DB_NAME}-handtest-`)) throw new Error('Only for a hand test database.')
  if (!isPretending(options)) return

  const RealDate = Date
  let ahead = 0 // milliseconds
  if (options.clock !== null) {
    const start = new RealDate()
    start.setHours(Number(options.clock.slice(0, 2)), Number(options.clock.slice(2)), 0, 0)
    ahead = start.getTime() - RealDate.now()
  }
  globalThis.Date = class extends RealDate {
    constructor(...given: unknown[]) {
      if (given.length === 0) super(RealDate.now() + ahead)
      else super(...(given as [number]))
    }
    static now() {
      return RealDate.now() + ahead
    }
  } as DateConstructor

  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState === 'visible') ahead += options.awayHours * 60 * 60 * 1000
  })
}

// Shown in the HAND TEST line at the top of the page.
export function clockNote(options: HandTestOptions): string {
  if (!isPretending(options)) return ''
  const time = new Date().toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return `, hand test clock: ${time}`
}

// MOCK past days for the hand test, all in the TEST set. Days ago:
//   6  all answered, with a bleeding Yes and a period start
//   5  not recorded
//   4  partly answered
//   3  not recorded
//   2  all answered, with a bleeding No
//   1  all answered, with a bleeding Yes and a period start
// Only ever fills an empty hand-test database, so a reload keeps your edits.
export async function addMadeUpPastDays(db: TrackerDatabase, now: Date): Promise<void> {
  if (!db.name.startsWith(`${DB_NAME}-handtest-`)) throw new Error('Only for a hand test database.')
  if ((await db.count('ratings')) + (await db.count('bleeding')) > 0) return

  const mock = [
    { ago: 6, yes: true, items: 14 },
    { ago: 4, yes: false, items: 5 },
    { ago: 2, yes: false, items: 14 },
    { ago: 1, yes: true, items: 14 },
  ]
  for (const { ago, yes, items } of mock) {
    // Saved at 21:00 on the day itself. Before 03:00, "today" is the day before (D28).
    const today = now.getDate() - (now.getHours() < 3 ? 1 : 0)
    const at = new Date(now.getFullYear(), now.getMonth(), today - ago, 21)
    const date = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    await answerAnyBleeding(db, 'test', date, yes, at)
    if (yes) {
      await answerBleedingKind(db, 'test', date, 'bleeding', at)
      await answerPeriodStart(db, 'test', date, true, at)
    }
    for (const item of EXPECTED_ITEMS.slice(0, items)) {
      await saveRating(db, TEST_SCOPE, date, item.id, 2 as RatingValue, at)
    }
  }
}

// MOCK long record for Home and the calendar, all in the TEST set. Only ever fills an
// empty hand-test database.
export async function addMadeUpRecord(db: TrackerDatabase, { recordDays, gapDays }: HandTestOptions, now: Date): Promise<void> {
  if (recordDays === 0) return
  if (!db.name.startsWith(`${DB_NAME}-handtest-`)) throw new Error('Only for a hand test database.')
  if ((await db.count('ratings')) + (await db.count('bleeding')) > 0) return

  const today = now.getDate() - (now.getHours() < 3 ? 1 : 0)
  for (let ago = recordDays; ago > gapDays; ago--) {
    const isStart = ago % 28 === 12
    if (ago % 9 === 0 && !isStart && ago !== recordDays) continue // not recorded
    const at = new Date(now.getFullYear(), now.getMonth(), today - ago, 21)
    const date = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    await answerAnyBleeding(db, 'test', date, isStart, at)
    if (isStart) {
      await answerBleedingKind(db, 'test', date, 'bleeding', at)
      await answerPeriodStart(db, 'test', date, true, at)
    }
    const items = EXPECTED_ITEMS.slice(0, ago % 5 === 0 ? 6 : 14) // every fifth day in part
    await Promise.all(items.map((item) => saveRating(db, TEST_SCOPE, date, item.id, 2, at)))
  }
}

// The backup reminder never looks at TEST answers, so this loads a made-up
// question file. Its answers count as "real", in the hand test database only.
const madeUpFile = (): Questionnaire => ({
  ...placeholderQuestionnaire,
  instrumentId: 'handtest-made-up',
  mode: 'licensed',
  items: placeholderQuestionnaire.items.map((item, i) => ({ ...item, text: `Hand test question ${i + 1}` })),
})

export async function addMadeUpBackup(db: TrackerDatabase, { backedUpDaysAgo }: HandTestOptions, now: Date): Promise<void> {
  if (backedUpDaysAgo === 0) return
  if (!db.name.startsWith(`${DB_NAME}-handtest-`)) throw new Error('Only for a hand test database.')
  if ((await db.count('settings')) > 0) return

  // On the day of the backup: an answer at 20:00, the file made at 21:00 and saved at 21:05.
  const today = now.getDate() - (now.getHours() < 3 ? 1 : 0)
  const at = (hour: number, minute = 0) => new Date(now.getFullYear(), now.getMonth(), today - backedUpDaysAgo, hour, minute)
  const date = [at(20).getFullYear(), at(20).getMonth() + 1, at(20).getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  const file = madeUpFile()
  const scope: Scope = { dataset: 'real', instrumentId: file.instrumentId }
  await storeQuestionnaire(db, file, at(19))
  await answerAnyBleeding(db, 'real', date, false, at(20))
  await saveRating(db, scope, date, 'item01', 2, at(20))
  await recordBackupMade(db, at(21).toISOString(), at(21, 5))
}

// The browser's storage for this tab, where unsaved words of a note are kept over a reload.
export function tabStorage({ noCopy }: HandTestOptions): Storage {
  if (noCopy) throw new Error('Hand test: a made-up failure.')
  return window.sessionStorage
}

export const hasHeldNotes = ({ dbName }: HandTestOptions, storage: Storage) => createRescue(() => storage, dbName).held().length > 0

// &notechanged: after the reload, the stored notes have other words.
export async function changeHeldNotes(db: TrackerDatabase, { dbName, noteTrouble }: HandTestOptions, storage: Storage): Promise<void> {
  if (noteTrouble !== 'notechanged') return
  if (!db.name.startsWith(`${DB_NAME}-handtest-`)) throw new Error('Only for a hand test database.')
  for (const { dataset, date } of createRescue(() => storage, dbName).held()) {
    await saveNote(db, dataset, date, 'Made-up words from another copy of the app.', new Date(), new Date())
  }
}

const GOOD_SAVES = 2
const LATE_MS = 3000
interface Slow { abort: () => void; objectStore: (name: 'ratings') => { count: () => Promise<number> } }

// The database as the app sees it, with the trouble asked for (D147).
// hasHeld: the app has just reloaded with unsaved words, so a stuck note works again.
export function withTrouble(db: TrackerDatabase, { dbName, trouble, noteTrouble }: HandTestOptions, hasHeld = false): TrackerDatabase {
  if (!dbName.startsWith(`${DB_NAME}-handtest-`)) throw new Error('Only for a hand test database.')
  if (trouble === null && noteTrouble === null) return db

  let saves = 0
  const refuse = () => { throw new Error('Hand test: a made-up failure.') }
  // A step on every store that never ends, so everything after it has to wait,
  // as it would behind a save that is really stuck.
  const holdForEver = () => {
    const settings = db.transaction(['ratings', 'bleeding', 'cycleStarts', 'history', 'settings', 'notes'], 'readwrite').objectStore('settings')
    const again = (): Promise<void> => settings.get('none').then(again, () => {})
    void again()
  }
  // The same, on the notes only.
  const holdNotes = () => {
    const notes = db.transaction('notes', 'readwrite').objectStore('notes')
    const again = (): Promise<void> => notes.count().then(again, () => {})
    void again()
  }
  // One save that takes its time, then is undone as a whole, as when the browser cancels it.
  const failLate = <T extends Slow>(store: 'ratings', save: T): T => {
    const end = performance.now() + LATE_MS
    const again = (): Promise<void> => save.objectStore(store).count().then(() => (performance.now() < end ? again() : save.abort()))
    again().catch(() => {})
    return save
  }
  return new Proxy(db, {
    get(target, name) {
      const value = Reflect.get(target, name, target)
      if (typeof value !== 'function') return value
      if (name === 'transaction') {
        return (stores: 'ratings', mode?: 'readwrite') => {
          if (mode === 'readwrite' && [stores].flat().includes('notes' as 'ratings')) {
            if (noteTrouble === 'notefailing') refuse()
            if (noteTrouble !== null && !hasHeld) holdNotes()
          }
          if (mode === 'readwrite') saves++
          if (saves > GOOD_SAVES && (trouble === 'broken' || (trouble === 'failing' && mode === 'readwrite'))) refuse()
          if (saves === GOOD_SAVES + 1 && trouble === 'stuck' && mode === 'readwrite') holdForEver()
          const save = target.transaction(stores, mode)
          return saves === GOOD_SAVES + 1 && trouble === 'late' && mode === 'readwrite' ? failLate([stores].flat()[0], save) : save
        }
      }
      if (trouble === 'broken' && typeof name === 'string' && name.startsWith('get')) {
        return async (...given: unknown[]) => (saves > GOOD_SAVES ? refuse() : value.apply(target, given))
      }
      return value.bind(target)
    },
  })
}
