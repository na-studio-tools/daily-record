// DEV ONLY: switches for hand-testing D42 on the laptop (npm run dev).
// The app only reads these when Vite runs in dev mode, so the published app
// never has them (the build removes the code).
//
// Add to the address, after the "?":
//   handtest=1     use a separate made-up database, "pmdd-tracker-handtest-1",
//                  so the normal one on this laptop is never touched.
//                  Any letters or digits can follow "handtest=", for a fresh one.
//   &newer         act as a NEWER version of the app (database version + 1).
//   &stubborn      act as an OLD copy from before D42 that never gives way.

import { DB_NAME } from './storage/db.ts'

export interface HandTestOptions {
  dbName: string
  newer: boolean
  stubborn: boolean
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
  }
}
