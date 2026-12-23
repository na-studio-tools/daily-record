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
//   &stubborn      act as an OLD copy from before D42 that never gives way.

import { EXPECTED_ITEMS } from './questions/loadQuestions.ts'
import { DB_NAME, TEST_SCOPE, type RatingValue, type TrackerDatabase } from './storage/db.ts'
import { answerAnyBleeding, answerBleedingKind, answerPeriodStart, saveRating } from './storage/records.ts'

export interface HandTestOptions {
  dbName: string
  newer: boolean
  stubborn: boolean
  pastDays: boolean
}

export function readHandTestOptions(search: string): HandTestOptions | null {
  const params = new URLSearchParams(search)
  if (!params.has('handtest')) return null
  const id = params.get('handtest') || '1'
  if (!/^[a-z0-9]{1,10}$/i.test(id)) return null
  return {
    dbName: `${DB_NAME}-handtest-${id}`,
    newer: params.has('newer'),
    stubborn: params.has('stubborn'),
    pastDays: params.has('pastdays'),
  }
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
