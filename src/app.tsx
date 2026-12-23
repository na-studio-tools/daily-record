// The app: today's check-in, with "All questions" and "Get help now" on
// every check-in screen (help is on every screen but its own, D88), a Setup screen to load the real question file,
// and a banner whenever the TEST items are in use.
// Back up and restore (R1) has its own screen. A reminder to back up shows,
// when one is due, at the bottom of the first check-in screen and on
// "Done for today" (D69).
// "Past days" (D96) opens an earlier day in the same check-in screens.
//
// D42/D47: the app never hangs on "Loading…". If its database is blocked,
// taken over by a newer version, can't be opened, or is closed by the
// browser, it says so in plain words instead of showing the check-in.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { CheckIn } from './checkin/CheckIn.tsx'
import { afterMidnightNote, checkInDate, dayHeading } from './checkin/day.ts'
import { PastDaysPage } from './checkin/PastDaysPage.tsx'
import { createTapGuard } from './checkin/tapGuard.ts'
import { addMadeUpPastDays, readHandTestOptions } from './devHandTest.ts'
import { BackupPage } from './export/BackupPage.tsx'
import { BackupReminder } from './export/BackupReminder.tsx'
import { HelpPage } from './HelpPage.tsx'
import { placeholderQuestionnaire } from './questions/placeholderItems.ts'
import type { Questionnaire } from './questions/types.ts'
import { SetupPage } from './SetupPage.tsx'
import {
  appWriteGate, giveWay, offersReload, openProblem, RELOAD_DELAY_MS, statusMessage,
  type GiveWayOutcome, type StatusKind,
} from './storage/connection.ts'
import { DB_NAME, DB_VERSION, openTrackerDB, type TrackerDatabase } from './storage/db.ts'
import { scopeFor, showsTestBanner } from './storage/scope.ts'
import { getStoredQuestionnaire, requestPersistenceOnce } from './storage/settings.ts'

type View = 'checkin' | 'list' | 'help' | 'setup' | 'backup' | 'pastdays'

type DbStatus =
  | { kind: 'opening' }
  | { kind: 'ready'; db: TrackerDatabase; questionnaire: Questionnaire }
  | { kind: Exclude<StatusKind, 'updating'> }
  | { kind: 'updating'; outcome: GiveWayOutcome | null }

// DEV ONLY (npm run dev): hand-test switches in the address. Always null in
// the published app, where import.meta.env.DEV is false. See devHandTest.ts.
const HAND_TEST = import.meta.env.DEV ? readHandTestOptions(window.location.search) : null

export function App() {
  // The day is worked out when the app opens, so a check-in started at 02:50
  // and finished at 03:10 all goes to the same day. It is worked out again
  // when you come back to the app, because a phone can keep the app open in
  // the background for days.
  const [openedAt, setOpenedAt] = useState(() => new Date())
  const [status, setStatus] = useState<DbStatus>({ kind: 'opening' })
  const [view, setView] = useState<View>('checkin')
  // The past day that is open (D96), or null for today. Kept apart from
  // openedAt, so coming back to the app or passing 03:00 never changes it.
  const [pastDay, setPastDay] = useState<string | null>(null)
  // Where the "Past days" list was opened from: a check-in screen or its "All
  // questions" list. Closing it goes back there (D104).
  const [pastDaysFrom, setPastDaysFrom] = useState<View>('checkin')
  // Goes up after a restore, so the check-in reloads today's answers.
  const [restoreCount, setRestoreCount] = useState(0)

  // D88: opening help from further down a page makes the page jump up, which
  // can put the banner's link under a double-tap on "Get help now". So that
  // link (only that one) ignores taps for a moment after a screen opens.
  const [bannerGuard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    bannerGuard.screenOpened()
  }, [bannerGuard, view, pastDay])

  useEffect(() => {
    let opened: TrackerDatabase | undefined

    openTrackerDB(HAND_TEST?.dbName ?? DB_NAME, {
      version: HAND_TEST?.newer ? DB_VERSION + 1 : DB_VERSION,
      // Waiting for an older copy to close. Carries on by itself once it has.
      blocked: () => setStatus({ kind: 'blocked' }),
      // A newer version wants the database: give way, then reload onto it.
      blocking: () => {
        if (!opened || HAND_TEST?.stubborn) return
        const db = opened
        setStatus({ kind: 'updating', outcome: null })
        giveWay(db, appWriteGate).then((outcome) => {
          setStatus({ kind: 'updating', outcome })
          window.setTimeout(() => window.location.reload(), RELOAD_DELAY_MS)
        })
      },
      // The browser closed the database. No new saves until the page reloads.
      terminated: () => {
        appWriteGate.close()
        setStatus({ kind: 'lost' })
      },
    }).then(
      async (db) => {
        opened = db
        if (import.meta.env.DEV && HAND_TEST?.pastDays) await addMadeUpPastDays(db, new Date())
        const stored = await getStoredQuestionnaire(db).catch(() => null)
        const questionnaire = stored ? stored.questionnaire : placeholderQuestionnaire
        // Only if nothing else (such as giving way) happened in the meantime.
        setStatus((s) => (s.kind === 'opening' || s.kind === 'blocked' ? { kind: 'ready', db, questionnaire } : s))
      },
      (error) => setStatus({ kind: openProblem(error) }),
    )
  }, [])

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      const now = new Date()
      if (checkInDate(now) !== checkInDate(openedAt)) setOpenedAt(now)
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [openedAt])

  // Worked out once per questionnaire, not on every screen update: a new
  // scope would make the check-in reload and jump back to its first gap.
  const questionnaire = status.kind === 'ready' ? status.questionnaire : null
  const scope = useMemo(() => (questionnaire ? scopeFor(questionnaire) : null), [questionnaire])

  // D46: the first time the app runs with the real question file loaded, ask
  // the browser once to keep this app's data, and save its answer. Nothing is
  // shown either way. (requestPersistenceOnce does nothing for the TEST items
  // or if it has asked before.)
  const readyDb = status.kind === 'ready' ? status.db : null
  const askedThisSession = useRef(false)
  useEffect(() => {
    if (!readyDb || !questionnaire || questionnaire.mode !== 'licensed' || askedThisSession.current) return
    askedThisSession.current = true
    appWriteGate.run(() => requestPersistenceOnce(readyDb, questionnaire, navigator.storage)).catch(() => {})
  }, [readyDb, questionnaire])

  if (status.kind === 'opening') return <main><p class="loading">Loading…</p></main>

  const ready = status.kind === 'ready' ? status : null
  const date = pastDay ?? checkInDate(openedAt)
  const onCheckIn = ready !== null && (view === 'checkin' || view === 'list')

  // "Back to today" works out today's date again (D96).
  const backToToday = () => {
    setPastDay(null)
    setOpenedAt(new Date())
  }
  // A different question file or a restored backup changes which days exist,
  // so an open past day is left (D103).
  const leavePastDay = () => {
    if (pastDay !== null) backToToday()
  }
  const goToTop = (next: View) => {
    setView(next)
    window.scrollTo(0, 0)
  }

  return (
    <main>
      {HAND_TEST && (
        <p class="dev-note">
          HAND TEST (dev only): made-up database "{HAND_TEST.dbName}"
          {HAND_TEST.newer && ', acting as a NEWER version'}
          {HAND_TEST.stubborn && ', acting as an OLD copy that never gives way'}
        </p>
      )}
      {ready && showsTestBanner(ready.questionnaire) && (
        <p class="test-banner" role="note">
          TEST ITEMS – not the real questionnaire
          {view !== 'setup' && (
            <>
              <br />
              <button type="button" class="link-button banner-link" onClick={() => bannerGuard.answer(() => setView('setup'))}>
                Load the real questionnaire
              </button>
            </>
          )}
        </p>
      )}
      <header class="top">
        <p class="day">
          Check-in for <strong>{dayHeading(date)}</strong>
        </p>
        {/* D88: no buttons on the help page. Their space stays empty, so the header
            doesn't jump and a double-tap on "Get help now" lands on nothing. */}
        <div class={view === 'help' ? 'top-buttons top-buttons-empty' : 'top-buttons'}>
          {onCheckIn && (
            <button type="button" class="top-button" aria-pressed={view === 'list'} onClick={() => setView(view === 'list' ? 'checkin' : 'list')}>
              All questions
            </button>
          )}
          {view !== 'help' && (
            <button type="button" class="top-button help-button" onClick={() => setView('help')}>
              Get help now
            </button>
          )}
        </div>
      </header>

      {view === 'help' && <HelpPage onClose={() => setView('checkin')} />}

      {/* The database isn't usable: say why, in place of the check-in. */}
      {status.kind !== 'ready' && view !== 'help' && (
        <div class="message message-problem status-screen" role="status" aria-live="polite">
          <p>{statusMessage(status.kind, status.kind === 'updating' ? status.outcome : null)}</p>
          {offersReload(status.kind) && (
            <button type="button" class="wide" onClick={() => window.location.reload()}>
              Reload
            </button>
          )}
        </div>
      )}

      {ready && view === 'setup' && (
        <SetupPage
          db={ready.db}
          current={ready.questionnaire}
          onChanged={(loaded) => {
            leavePastDay()
            setStatus((s) => (s.kind === 'ready' ? { ...s, questionnaire: loaded ?? placeholderQuestionnaire } : s))
          }}
          onClose={() => setView('checkin')}
        />
      )}

      {ready && view === 'backup' && (
        <BackupPage
          db={ready.db}
          current={ready.questionnaire}
          onRestored={() => {
            leavePastDay()
            setRestoreCount((n) => n + 1)
          }}
          onClose={() => setView('checkin')}
        />
      )}

      {ready && scope && view === 'pastdays' && (
        <PastDaysPage
          db={ready.db}
          questionnaire={ready.questionnaire}
          scope={scope}
          onOpen={(day) => {
            setPastDay(day)
            goToTop('checkin')
          }}
          onClose={() => goToTop(pastDaysFrom)}
        />
      )}

      {/* The check-in stays open underneath, so closing help returns to the same question. */}
      {ready && scope && (
        <div hidden={!onCheckIn}>
          <CheckIn
            key={`${scope.dataset}|${scope.instrumentId}|${pastDay ? 'past' : 'today'}|${date}|${restoreCount}`}
            db={ready.db}
            questionnaire={ready.questionnaire}
            scope={scope}
            date={date}
            isPast={pastDay !== null}
            afterMidnightNote={pastDay === null ? afterMidnightNote(openedAt) : null}
            showList={view === 'list'}
            onScreen={onCheckIn}
            onListClosed={() => setView('checkin')}
            onShowList={() => setView((v) => (v === 'checkin' ? 'list' : v))}
            onBackToToday={() => {
              backToToday()
              goToTop('checkin')
            }}
            onPastDays={() => {
              setPastDaysFrom(view)
              goToTop('pastdays')
            }}
            // key={view}: the check-in stays open underneath other screens, so the
            // reminder looks again on coming back (e.g. hidden after a backup).
            backupReminder={<BackupReminder key={view} db={ready.db} onBackUp={() => setView('backup')} />}
          />
        </div>
      )}

      {ready && view !== 'setup' && view !== 'backup' && (
        <p class="page-foot">
          <button type="button" class="link-button" onClick={() => setView('setup')}>Setup</button>
          {' · '}
          <button type="button" class="link-button" onClick={() => setView('backup')}>Back up</button>
        </p>
      )}
    </main>
  )
}
