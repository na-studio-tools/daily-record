// The app: today's check-in, with the menu (D189) and "Get help now" at the top of
// every screen but the help page (D88), and a banner whenever the TEST items are
// in use. The menu leads to the other pages: "Past days" (D96), which opens an
// earlier day in the same check-in screens, "Back up and export" (R1), "Question
// file" (called 'setup' in the code) and "About this app".
// A reminder to back up shows, when one is due, at the bottom of the first
// check-in screen and on "Done for today" (D69).
//
// D42/D47: the app never hangs on "Loading…". If its database is blocked,
// taken over by a newer version, can't be opened, or is closed by the
// browser, it says so in plain words instead of showing the check-in.
//
// D105: the app also opens without a connection. src/offline/ does the work.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AboutPage } from './AboutPage.tsx'
import { CheckIn } from './checkin/CheckIn.tsx'
import { comeBack, type View } from './checkin/comingBack.ts'
import { checkInDay } from './checkin/day.ts'
import { PastDaysPage } from './checkin/PastDaysPage.tsx'
import { createTapGuard } from './checkin/tapGuard.ts'
import { addMadeUpBackup, addMadeUpPastDays, clockNote, readHandTestOptions, startPretendClock, withTrouble } from './devHandTest.ts'
import { BackupPage } from './export/BackupPage.tsx'
import { BackupReminder } from './export/BackupReminder.tsx'
import { chooseFonts } from './fonts.ts'
import { HelpPage } from './HelpPage.tsx'
import { Menu, MenuButton, type MenuItem } from './Menu.tsx'
import { UpdateMessage } from './offline/UpdateMessage.tsx'
import { moveToNewVersion, offline, tidyAddress } from './offline/updates.ts'
import { placeholderQuestionnaire } from './questions/placeholderItems.ts'
import type { Questionnaire } from './questions/types.ts'
import { SetupPage } from './SetupPage.tsx'
import {
  appWriteGate, isCalmMessage, offersReload, openProblem, statusMessage,
  type GiveWayOutcome, type StatusKind,
} from './storage/connection.ts'
import { DB_NAME, DB_VERSION, openTrackerDB, type TrackerDatabase } from './storage/db.ts'
import { scopeFor, showsTestBanner } from './storage/scope.ts'
import { getStoredQuestionnaire, requestPersistenceOnce } from './storage/settings.ts'
import { createStuckWatch } from './storage/stuck.ts'

type DbStatus =
  | { kind: 'opening' }
  | { kind: 'ready'; db: TrackerDatabase; questionnaire: Questionnaire }
  | { kind: Exclude<StatusKind, 'updating' | 'update-now'> }
  | { kind: 'updating' | 'update-now'; outcome: GiveWayOutcome | null }

// DEV ONLY (npm run dev): hand-test switches in the address. Always null in
// the published app, where import.meta.env.DEV is false. See devHandTest.ts.
const HAND_TEST = import.meta.env.DEV ? readHandTestOptions(window.location.search) : null
if (import.meta.env.DEV && HAND_TEST) startPretendClock(HAND_TEST, document)

export function App() {
  // The day is worked out when the app opens, so a check-in started at 02:50
  // and finished at 03:10 all goes to the same day. It is worked out again
  // when you come back to the app, because a phone can keep the app open in
  // the background for days. D147: kept as text, never as the moment.
  const [today, setToday] = useState(() => checkInDay(new Date()))
  const [status, setStatus] = useState<DbStatus>({ kind: 'opening' })
  const [view, setView] = useState<View>('checkin')
  // The past day that is open (D96), or null for today. It stays open only
  // until the check-in day changes (D147, see comingBack.ts).
  const [pastDay, setPastDay] = useState<string | null>(null)
  // Where the "Past days" list was opened from. Closing it goes back there (D104).
  const [pastDaysFrom, setPastDaysFrom] = useState<View>('checkin')
  const [menuOpen, setMenuOpen] = useState(false)
  // Goes up after a restore, so the check-in reloads today's answers.
  const [restoreCount, setRestoreCount] = useState(0)

  // D88: opening help from further down a page makes the page jump up, which
  // can put the banner's link under a double-tap on "Get help now". So that
  // link (only that one) ignores taps for a moment after a screen opens.
  const [bannerGuard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    bannerGuard.screenOpened()
  }, [bannerGuard, view, pastDay])

  // D189: the menu is over any page but "Get help now", and only while the
  // database can be used. After it closes, for whatever reason, the page ignores
  // taps for a moment, so the second tap of a double tap can't land on it: not on
  // the three lines, an answer, or a button of the page that has just opened.
  const topRow = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [menuClosedGuard] = useState(() => createTapGuard())
  const showsMenu = menuOpen && status.kind === 'ready' && view !== 'help'
  useLayoutEffect(() => {
    if (!showsMenu) return
    return () => {
      menuClosedGuard.screenOpened()
      menuButton.current?.focus({ preventScroll: true })
    }
  }, [menuClosedGuard, showsMenu])
  // "Get help now" and the help page are never blocked.
  const ignoreAfterMenu = (event: MouseEvent) => {
    if ((event.target as Element).closest('.help-button, .help')) return
    if (menuClosedGuard.answer(() => {})) return
    event.preventDefault()
    event.stopPropagation()
  }

  // Every way of leaving for another version goes through here, and ends in one
  // reload (D105, D118). Once this page has begun to leave, a second reason
  // to leave is ignored, so it can't cut the first one's message short (D119).
  const leaving = useRef(false)
  const leaveFor = (db: TrackerDatabase, kind: 'updating' | 'update-now', takeOver: () => Promise<void>) => {
    if (leaving.current) return
    leaving.current = true
    moveToNewVersion({
      db,
      gate: appWriteGate,
      show: (outcome) => setStatus({ kind, outcome }),
      takeOver,
      reload: () => window.location.reload(),
    })
  }

  // D147: a save or a day's answers got stuck, or the day can't be read. No new
  // saves, and the reload screen. Never in the way of a reload that has begun.
  const cannotGoOn = () => {
    if (leaving.current) return
    void appWriteGate.close()
    setStatus((s) => (s.kind === 'ready' ? { kind: 'lost' } : s))
  }
  // One watch for the whole app, so a save is still watched after its day closed.
  const [watch] = useState(() => createStuckWatch(document, appWriteGate, cannotGoOn))

  useEffect(() => {
    let opened: TrackerDatabase | undefined
    // D118: is a new version already waiting? Asked while the database opens,
    // and never waited for longer than a moment.
    const lookedEarly = offline.lookEarly()
    // The fonts load meanwhile, and are fixed before the first screen shows.
    const fontsChosen = chooseFonts(document.fonts, document.documentElement.classList)

    openTrackerDB(HAND_TEST?.dbName ?? DB_NAME, {
      version: HAND_TEST?.newer ? DB_VERSION + 1 : DB_VERSION,
      // Waiting for an older copy to close. Carries on by itself once it has.
      blocked: () => setStatus({ kind: 'blocked' }),
      // A newer version wants the database: give way, then reload onto it.
      blocking: () => {
        if (!opened || HAND_TEST?.stubborn) return
        // D105 rule 7: the new version is put in charge before the reload.
        // Otherwise the reload could open this old version again.
        leaveFor(opened, 'updating', () => offline.takeOver('load'))
      },
      // The browser closed the database. No new saves until the page reloads.
      terminated: () => {
        appWriteGate.close()
        setStatus({ kind: 'lost' })
      },
    }).then(
      async (openedDb) => {
        opened = openedDb
        if (import.meta.env.DEV && HAND_TEST?.pastDays) await addMadeUpPastDays(openedDb, new Date())
        if (import.meta.env.DEV && HAND_TEST) await addMadeUpBackup(openedDb, HAND_TEST, new Date())
        const db = import.meta.env.DEV && HAND_TEST ? withTrouble(openedDb, HAND_TEST) : openedDb
        const stored = await getStoredQuestionnaire(db).catch(() => null)
        const questionnaire = stored ? stored.questionnaire : placeholderQuestionnaire
        await lookedEarly
        await fontsChosen
        // Only if nothing else (such as giving way) happened in the meantime.
        setStatus((s) => (s.kind === 'opening' || s.kind === 'blocked' ? { kind: 'ready', db, questionnaire } : s))
      },
      (error) => setStatus({ kind: openProblem(error) }),
    )
  }, [])

  // D105: switch the offline worker on, once the app has opened.
  useEffect(() => {
    tidyAddress()
    offline.start()
  }, [])

  // D105 rule 9: offline support was taken off this device. Finish saving, then
  // reload, the same way as "Update now" but with no new version to wait for.
  // The answer tells the remove worker that this page will reload itself.
  const openDb = status.kind === 'ready' ? status.db : null
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if (event.data !== 'offline-support-removed') return
      if (openDb) leaveFor(openDb, 'update-now', async () => {})
      if (leaving.current) event.ports[0]?.postMessage('will-reload')
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [openDb])

  // Coming back to the app (D147). A new day opens a fresh check-in and closes a
  // past day and the menu. On the same day nothing moves, but the before-03:00 line may
  // appear or go. A layout effect, so it always knows the screen that is showing.
  useLayoutEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      offline.lookAgain()
      const next = comeBack({ today, pastDay, view, pastDaysFrom, menuOpen }, new Date())
      setToday(next.today)
      if (next.today.date === today.date) return
      setPastDay(next.pastDay)
      setView(next.view)
      setPastDaysFrom(next.pastDaysFrom)
      setMenuOpen(next.menuOpen)
      if (next.view === 'checkin' || next.view === 'pastdays') window.scrollTo(0, 0)
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [today, pastDay, view, pastDaysFrom, menuOpen])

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
  const date = pastDay ?? today.date
  const outcome = 'outcome' in status ? status.outcome : null // did the saves in progress succeed?
  const onCheckIn = ready !== null && (view === 'checkin' || view === 'list')

  // "Update now" (D105 rule 6): finish saving, let the new version take over, reload.
  const updateNow = () => {
    if (ready) leaveFor(ready.db, 'update-now', () => offline.takeOver('waiting'))
  }

  // Reload on "A newer version of this app is open": the new version has to be
  // in charge first, or the reload would open this old one again (D105 rule 7).
  const reload = async (kind: StatusKind) => {
    if (kind === 'newer-version') {
      setStatus({ kind: 'update-now', outcome: null })
      await offline.takeOver('load')
    }
    window.location.reload()
  }

  // Going back to today works out today's date again (D96).
  const backToToday = () => {
    setPastDay(null)
    setToday(checkInDay(new Date()))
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
  const openPastDays = () => {
    // Already on the list: it still closes to where it was first opened from.
    if (view !== 'pastdays') setPastDaysFrom(view)
    goToTop('pastdays')
  }

  // Home is today's check-in until the Home screen is built. If today is
  // already open, it stays on its question.
  const chooseFromMenu = (item: MenuItem) => {
    setMenuOpen(false)
    if (item === 'home') {
      backToToday()
      goToTop('checkin')
    } else if (item === 'pastdays') openPastDays()
    else goToTop(item)
  }

  return (
    <main class={onCheckIn && pastDay !== null ? 'past-day' : undefined} onClickCapture={ignoreAfterMenu}>
      {HAND_TEST && (
        <p class="dev-note">
          HAND TEST (dev only): made-up database "{HAND_TEST.dbName}"
          {HAND_TEST.newer && ', acting as a NEWER version'}
          {HAND_TEST.stubborn && ', acting as an OLD copy that never gives way'}
          {clockNote(HAND_TEST)}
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
      {/* D88: empty on the help page. The row keeps its height, so nothing jumps
          and a double-tap on "Get help now" lands on nothing. */}
      <header class="top" ref={topRow}>
        {ready && view !== 'help' && <MenuButton button={menuButton} onOpen={() => setMenuOpen(true)} />}
        {view !== 'help' && (
          <button type="button" class="top-button help-button" onClick={() => setView('help')}>
            Get help now
          </button>
        )}
      </header>

      {view === 'help' && <HelpPage onClose={() => setView('checkin')} />}

      {/* The database isn't usable: say why, in place of the check-in. */}
      {status.kind !== 'ready' && view !== 'help' && (
        <div class={`message ${isCalmMessage(status.kind, outcome) ? 'message-ok' : 'message-problem'} status-screen`} role="status" aria-live="polite">
          <p>{statusMessage(status.kind, outcome)}</p>
          {offersReload(status.kind) && (
            <button type="button" class="wide main-button" onClick={() => reload(status.kind as StatusKind)}>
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

      {ready && view === 'about' && <AboutPage onUpdateNow={updateNow} onClose={() => setView('checkin')} />}

      {ready && scope && view === 'pastdays' && (
        <PastDaysPage
          key={today.date} // a new day has one more past day, so the list is read again
          db={ready.db}
          questionnaire={ready.questionnaire}
          scope={scope}
          onOpen={(day) => {
            setToday(checkInDay(new Date())) // the past day stays open until this day changes (D147)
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
            watch={watch}
            onCannotRead={cannotGoOn}
            date={date}
            isPast={pastDay !== null}
            visit={today}
            afterMidnightNote={pastDay === null ? today.afterMidnightNote : null}
            showList={view === 'list'}
            onScreen={onCheckIn}
            behindMenu={showsMenu}
            onListClosed={() => setView('checkin')}
            onShowList={() => setView((v) => (v === 'checkin' ? 'list' : v))}
            onPastDays={openPastDays}
            // key={view}: the check-in stays open underneath other screens, so the
            // reminder looks again on coming back (e.g. hidden after a backup).
            backupReminder={(place) => <BackupReminder key={view} db={ready.db} place={place} onBackUp={() => setView('backup')} />}
            updateMessage={(place) => <UpdateMessage key={view} giveWayToBackupReminder={ready.db} place={place} onUpdateNow={updateNow} />}
          />
        </div>
      )}

      {showsMenu && (
        <Menu
          topRow={topRow}
          onClose={() => setMenuOpen(false)}
          onChoose={chooseFromMenu}
          onHelp={() => {
            setMenuOpen(false)
            goToTop('help')
          }}
        />
      )}
    </main>
  )
}
