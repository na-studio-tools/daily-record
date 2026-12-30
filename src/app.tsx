// The app: Home and today's check-in, with the menu (D189) and "Get help now" at the top of
// every screen but the help page (D88), and a banner whenever the TEST items are
// in use. The menu leads to the other pages: "Past days" (D96), which opens an
// earlier day in the same check-in screens, "Back up and export" (R1), "Daily reminder" (D227), "Customise"
// (D196) and its "Look and feel" (D199), "Question file" (called 'setup' in the code) and "About this app". Where each
// way back leads is worked out in checkin/comingBack.ts.
// A reminder to back up shows, when one is due, on Home and on "Done" for today (D69,
// D190).
//
// D42/D47: the app never hangs on "Loading…". If its database is blocked,
// taken over by a newer version, can't be opened, or is closed by the
// browser, it says so in plain words instead of showing the check-in.
//
// D105: the app also opens without a connection. src/offline/ does the work.

import { Fragment } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AboutPage } from './AboutPage.tsx'
import { CheckIn, type CheckInControls } from './checkin/CheckIn.tsx'
import {
  answersReplaced, appOpened, changeAnAnswer, comeBack, goBack, goHome, isUnderneath, openNote, openNoteFromHome, openPage, openPastDay, openToday,
  type Page, type Place,
} from './checkin/comingBack.ts'
import { createDaySaves } from './checkin/daySaves.ts'
import { PastDaysPage } from './checkin/PastDaysPage.tsx'
import { createTapGuard } from './checkin/tapGuard.ts'
import { CustomisePage } from './CustomisePage.tsx'
import { offerButton } from './dailyReminder.ts'
import { DailyReminderPage } from './DailyReminderPage.tsx'
import {
  addMadeUpBackup, addMadeUpPastDays, addMadeUpRecord, changeHeldNotes, clockNote, hasHeldNotes, readHandTestOptions, startPretendClock, tabStorage, withTrouble,
} from './devHandTest.ts'
import { BackupPage } from './export/BackupPage.tsx'
import { BackupReminder } from './export/BackupReminder.tsx'
import { chooseFonts } from './fonts.ts'
import { HelpPage } from './HelpPage.tsx'
import type { CalendarTab } from './home/calendar.ts'
import { HomePage } from './home/HomePage.tsx'
import { LookPage } from './look/LookPage.tsx'
import { NORMAL_THEME, showTheme } from './look/themes.ts'
import { Menu, MenuButton, type MenuItem } from './Menu.tsx'
import { UpdateMessage } from './offline/UpdateMessage.tsx'
import { createAppNotes } from './notes/appNotes.ts'
import { NotePage } from './notes/NotePage.tsx'
import { reloadNote } from './notes/noteWords.ts'
import { createRescue } from './notes/rescue.ts'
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
import { getStoredQuestionnaire, getTheme, requestPersistenceOnce } from './storage/settings.ts'
import { createStuckWatch } from './storage/stuck.ts'
import { createSamePlace, type Kept } from './samePlace.ts'
import { onTextSizeChange } from './textSize.ts'
import { keepClearOfTopButtons } from './topButtons.ts'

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
  // Where the person is: the day, the screen, and where each way back leads. The
  // day is worked out when the app opens, so a check-in started at 02:50 and finished
  // at 03:10 all goes to the same day. It is worked out again on coming back to
  // the app, because a phone can keep the app open in the background for days.
  // D147: kept as text, never as the moment.
  const [place, setPlace] = useState<Place>(() => appOpened(new Date()))
  const { today, pastDay, view, menuOpen } = place
  const [status, setStatus] = useState<DbStatus>({ kind: 'opening' })
  // Goes up after a restore, or when a question file is loaded or unloaded, so
  // every open check-in is replaced (D194).
  const [replaced, setReplaced] = useState(0)
  // Today's check-in stays open underneath Home and a past day. What Home needs from it:
  const todayControls = useRef<CheckInControls>(null)
  const [todaySaves, setTodaySaves] = useState({ saving: false, failed: false })
  // What may be said about each day's saves. Kept here, because a past day closes when the
  // person leaves it, and a save can fail after that (D195). Drawn again when one ends.
  const [daySaves] = useState(() => createDaySaves())
  const [, saveEnded] = useState(0)
  // Month or week, on Home's calendar. Kept until the app closes, and not stored (D190).
  const [calendarTab, setCalendarTab] = useState<CalendarTab>('month')
  // When the app has just started, Home doesn't take the focus.
  const hasMoved = useRef(false)

  // D88: opening help from further down a page makes the page jump up, which
  // can put the banner's link under a double-tap on "Get help now". So that
  // link (only that one) ignores taps for a moment after a screen opens.
  const [bannerGuard] = useState(() => createTapGuard())
  useLayoutEffect(() => {
    bannerGuard.screenOpened()
  }, [bannerGuard, view, pastDay])

  // D189, D194: the page ignores taps for a moment after the menu closes, for whatever
  // reason, and after a tap that opens another screen from Home, a page's "Back"
  // a day in "Past days", or "Look and feel" on Customise. So the second tap of a double tap can't land on it: not
  // on the three lines, an answer, Next, or a button of the page that has just opened.
  const [pageGuard] = useState(() => createTapGuard())
  // D262: and after the text has changed size, because everything has moved. Back and Next too.
  useLayoutEffect(() => onTextSizeChange(() => pageGuard.screenOpened()), [pageGuard])
  // D261: nothing a keyboard reaches is left behind the two floating buttons.
  useEffect(keepClearOfTopButtons, [])
  // D263: "Back" returns to the same place on the page. The page has moved then, so taps wait.
  const [samePlace] = useState(() => createSamePlace(() => pageGuard.screenOpened()))
  // D189: the menu is over any page but "Get help now", and only while the
  // database can be used.
  const topRow = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const showsMenu = menuOpen && status.kind === 'ready' && view !== 'help'
  useLayoutEffect(() => {
    if (!showsMenu) return
    return () => {
      pageGuard.screenOpened()
      menuButton.current?.focus({ preventScroll: true })
    }
  }, [pageGuard, showsMenu])
  // D236: whether "Daily reminder" gets its button. Asked each time the menu opens, the only
  // way to that page, so the answer is there before the page is drawn.
  const reminderOffer = useRef<Promise<boolean> | false>(false)
  useLayoutEffect(() => {
    if (showsMenu) reminderOffer.current = offerButton(navigator, offline.canMakeReminder)
  }, [showsMenu])
  // "Get help now" and the help page are never blocked.
  const ignoreEarlyTaps = (event: MouseEvent) => {
    if ((event.target as Element).closest('.help-button, .help')) return
    if (pageGuard.answer(() => {})) return
    event.preventDefault()
    event.stopPropagation()
  }

  // Every way of leaving for another version goes through here, and ends in one
  // reload (D105, D118). Once this page has begun to leave, a second reason
  // to leave is ignored, so it can't cut the first one's message short (D119).
  // Words of a note that aren't saved yet are kept over that reload, and only then (D256).
  // If they can't be, it doesn't reload by itself: the reload screen shows them, to be copied.
  const leaving = useRef(false)
  const isNoteHeld = useRef(true)
  const holdNotes = () => (isNoteHeld.current = notes.hold())
  const leaveFor = (db: TrackerDatabase, kind: 'updating' | 'update-now', takeOver: () => Promise<void>) => {
    if (leaving.current) return
    leaving.current = true
    notes.saveAll() // before the gate closes
    moveToNewVersion({
      db,
      gate: appWriteGate,
      show: (outcome) => setStatus({ kind, outcome }),
      takeOver,
      reload: () => (holdNotes() ? window.location.reload() : setStatus({ kind: 'lost' })),
    })
  }

  // D147: a save or a day's answers got stuck, or the day can't be read. No new
  // saves, and the reload screen. Never in the way of a reload that has begun.
  const cannotGoOn = () => {
    if (leaving.current) return
    notes.saveAll()
    void appWriteGate.close()
    holdNotes()
    setStatus((s) => (s.kind === 'ready' ? { kind: 'lost' } : s))
  }
  // One watch for the whole app, so a save is still watched after its day closed.
  const [watch] = useState(() => createStuckWatch(document, appWriteGate, cannotGoOn))

  // The words of the notes (D255). Kept here, so that they are never lost because a page or a
  // day closed. Everything on screen is drawn again when one is typed, saved or not saved.
  const openedDb = useRef<TrackerDatabase | null>(null)
  const [, drawAgain] = useState(0)
  const [notes] = useState(() => createAppNotes({
    db: () => openedDb.current,
    gate: appWriteGate,
    watch,
    cannotRead: cannotGoOn,
    changed: () => drawAgain((n) => n + 1),
    rescue: createRescue(import.meta.env.DEV && HAND_TEST ? () => tabStorage(HAND_TEST) : () => sessionStorage, HAND_TEST?.dbName ?? DB_NAME),
  }))
  const cameFromNote = useRef(false)
  useEffect(() => {
    // Leaving the app: save now, because it may never come back.
    const onLeave = () => {
      if (document.visibilityState === 'hidden') notes.saveAll()
    }
    document.addEventListener('visibilitychange', onLeave)
    window.addEventListener('pagehide', notes.saveAll)
    return () => {
      document.removeEventListener('visibilitychange', onLeave)
      window.removeEventListener('pagehide', notes.saveAll)
    }
  }, [notes])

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
        holdNotes()
        setStatus({ kind: 'lost' })
      },
    }).then(
      async (justOpened) => {
        opened = justOpened
        if (import.meta.env.DEV && HAND_TEST?.pastDays) await addMadeUpPastDays(justOpened, new Date())
        if (import.meta.env.DEV && HAND_TEST) await addMadeUpRecord(justOpened, HAND_TEST, new Date())
        if (import.meta.env.DEV && HAND_TEST) await addMadeUpBackup(justOpened, HAND_TEST, new Date())
        if (import.meta.env.DEV && HAND_TEST) await changeHeldNotes(justOpened, HAND_TEST, window.sessionStorage)
        const db = import.meta.env.DEV && HAND_TEST ? withTrouble(justOpened, HAND_TEST, hasHeldNotes(HAND_TEST, window.sessionStorage)) : justOpened
        // D199: the colour is read together with the question file, so no screen ever
        // shows in another one first. It can never stop the app from opening.
        const [stored, theme] = await Promise.all([
          getStoredQuestionnaire(db).catch(() => null),
          getTheme(db).catch(() => NORMAL_THEME),
        ])
        showTheme(theme, document.documentElement.classList)
        const questionnaire = stored ? stored.questionnaire : placeholderQuestionnaire
        await lookedEarly
        await fontsChosen
        openedDb.current = db
        // Words that weren't saved before a reload: save them now. Home waits for it.
        notes.takeHeld()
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

  // Coming back to the app (D147). A new day opens Home and closes a past day and the
  // menu. On the same day nothing moves, but the before-03:00 line may appear or go.
  // A layout effect, so it always knows the screen that is showing.
  useLayoutEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      offline.lookAgain()
      const next = comeBack(place, new Date())
      setPlace(next)
      if (next.today.date === today.date) return
      samePlace.forgetAll()
      hasMoved.current = true
      if (next.view === 'home' || next.view === 'pastdays') window.scrollTo(0, 0)
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [place])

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
  const outcome = 'outcome' in status ? status.outcome : null // did the saves in progress succeed?
  const noteToKeep = status.kind === 'lost' ? reloadNote(notes.unsaved(), isNoteHeld.current) : null
  const onCheckIn = ready !== null && (view === 'checkin' || view === 'list')
  const onToday = onCheckIn && pastDay === null
  const onNote = ready !== null && view === 'note'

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

  // Every change of screen, except from one question to the next.
  const move = (change: (place: Place) => Place) => {
    samePlace.stopWaiting()
    if (isUnderneath(view)) samePlace.forget('underneath') // an earlier place, unless it is kept below
    hasMoved.current = true
    setPlace(change)
    window.scrollTo(0, 0)
  }
  const toHome = () => move((p) => goHome(p, new Date()))
  const toPage = (page: Page) => move((p) => openPage(p, page))
  const toPastDays = () => toPage('pastdays')
  // D263: "Get help now", and the pages from the menu, lead back to the same place on the page.
  const toPageAndBack = (page: Page, kept: Kept) => {
    const here = samePlace.here()
    toPage(page)
    samePlace.keep(kept, here)
  }
  const toHelp = () => toPageAndBack('help', 'help')
  // × on "Past days", and on "All questions".
  const closeList = () => {
    move((p) => goBack(p, new Date()))
    if (view === 'help') samePlace.goBackTo('help')
    else if (view !== 'look' && !isUnderneath(view)) samePlace.goBackTo('underneath')
  }
  // These also start the 0.4 seconds in which the whole page ignores taps (D194).
  const back = () => {
    pageGuard.screenOpened()
    closeList()
  }
  const openScreen = (change: (place: Place) => Place) => {
    pageGuard.screenOpened()
    move(change)
  }
  const openDay = (day: string) => openScreen((p) => openPastDay(p, day, new Date()))
  // Loading or unloading a question file, or a restore. The page itself stays open.
  const replaceCheckIns = () => {
    samePlace.forgetAll()
    setPlace((p) => answersReplaced(p, new Date()))
    setReplaced((n) => n + 1)
  }

  // Today's check-in stays on its question. "Home" in the menu closes a past day.
  const chooseFromMenu = (item: MenuItem) => {
    if (item === 'home') toHome()
    else if (isUnderneath(view)) toPageAndBack(item, 'underneath')
    else toPage(item) // over another page: "Back" still leads to what is underneath both
  }

  // Everything two open check-ins share. Each has its own day in its key, so an answer
  // always goes to the day it was given on (D194).
  const checkIn = ready && scope && {
    db: ready.db,
    questionnaire: ready.questionnaire,
    scope,
    onSaveEnded: () => saveEnded((n) => n + 1),
    onNote: () => openScreen(openNote),
    cameFromNote,
    watch,
    onCannotRead: cannotGoOn,
    visit: today,
    behindMenu: showsMenu,
    onQuestion: () => setPlace((p) => ({ ...p, view: 'checkin' as const })),
    onCloseList: closeList,
    onShowList: () => setPlace((p) => ({ ...p, view: 'list' as const, listFrom: 'checkin' as const })),
    onOpenedAnswered: () => setPlace((p) => (p.view === 'checkin' ? { ...p, view: 'list' as const } : p)),
    onPastDays: toPastDays,
    onHome: toHome,
  }
  const unsavedNote = scope ? notes.problems(scope.dataset)[0] : undefined
  const answerSet = scope ? `${scope.dataset}|${scope.instrumentId}|${replaced}` : ''

  return (
    <main class={(onCheckIn || onNote) && pastDay !== null ? 'past-day' : undefined} onClickCapture={ignoreEarlyTaps}>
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
              <button type="button" class="link-button banner-link" onClick={() => bannerGuard.answer(() => toPage('setup'))}>
                Load the real questionnaire
              </button>
            </>
          )}
        </p>
      )}
      {/* D88: empty on the help page. The row keeps its height, so nothing jumps
          and a double-tap on "Get help now" lands on nothing. */}
      <header class="top" ref={topRow}>
        {ready && view !== 'help' && <MenuButton button={menuButton} onOpen={() => setPlace((p) => ({ ...p, menuOpen: true }))} />}
        {view !== 'help' && (
          <button type="button" class="top-button help-button" onClick={toHelp}>
            Get help now
          </button>
        )}
      </header>

      {view === 'help' && <HelpPage onClose={back} />}

      {/* The database isn't usable: say why, in place of the check-in. */}
      {status.kind !== 'ready' && view !== 'help' && (
        <div class={`message ${isCalmMessage(status.kind, outcome) ? 'message-ok' : 'message-problem'} status-screen`} role="status" aria-live="polite">
          <p>{statusMessage(status.kind, outcome)}</p>
          {offersReload(status.kind) && (
            <button type="button" class="wide main-button" onClick={() => reload(status.kind as StatusKind)}>
              Reload
            </button>
          )}
          {/* Below the button, so it never moves. */}
          {noteToKeep && (
            <>
              <p>{noteToKeep.line}</p>
              {noteToKeep.words.map(({ day, text }) => (
                <Fragment key={day}>
                  {day && <p><strong>{day}</strong></p>}
                  <p class="kept-words">{text}</p>
                </Fragment>
              ))}
            </>
          )}
        </div>
      )}

      {ready && view === 'setup' && (
        <SetupPage
          db={ready.db}
          current={ready.questionnaire}
          onChanged={(loaded) => {
            replaceCheckIns()
            setStatus((s) => (s.kind === 'ready' ? { ...s, questionnaire: loaded ?? placeholderQuestionnaire } : s))
          }}
          onClose={back}
        />
      )}

      {ready && view === 'backup' && (
        <BackupPage
          db={ready.db}
          current={ready.questionnaire}
          onRestored={() => {
            notes.restored()
            replaceCheckIns()
            // The backup may have brought its colour (D255).
            getTheme(ready.db).then((theme) => showTheme(theme, document.documentElement.classList)).catch(() => {})
          }}
          onClose={back}
        />
      )}

      {ready && view === 'dailyreminder' && <DailyReminderPage offer={reminderOffer.current} onClose={back} />}

      {ready && view === 'customise' && (
        <CustomisePage
          db={ready.db}
          watch={watch}
          onCannotRead={cannotGoOn}
          onLook={() => openScreen((p) => openPage(p, 'look'))}
          onClose={back}
        />
      )}

      {ready && view === 'look' && <LookPage db={ready.db} watch={watch} onCannotRead={cannotGoOn} onClose={back} />}

      {ready && view === 'about' && <AboutPage onUpdateNow={updateNow} onClose={back} />}

      {ready && scope && view === 'pastdays' && (
        <PastDaysPage
          key={today.date} // a new day has one more past day, so the list is read again
          db={ready.db}
          questionnaire={ready.questionnaire}
          scope={scope}
          onOpen={openDay}
          onClose={closeList}
        />
      )}

      {ready && scope && view === 'home' && (
        <HomePage
          key={answerSet}
          db={ready.db}
          questionnaire={ready.questionnaire}
          scope={scope}
          watch={watch}
          onCannotRead={cannotGoOn}
          today={today}
          saving={todaySaves.saving || daySaves.isSavingPastDay(answerSet, today.date) || notes.isRunning()}
          saveFailed={todaySaves.failed}
          failedDays={daySaves.failedDays(answerSet, today.date)}
          unsavedNote={unsavedNote ? { date: unsavedNote.date, kind: unsavedNote.problem.kind } : null}
          takesFocus={hasMoved.current}
          onQuestions={() => {
            pageGuard.screenOpened()
            hasMoved.current = true
            setPlace(openToday)
            todayControls.current?.carryOn()
          }}
          onChangeAnswer={() => openScreen(changeAnAnswer)}
          calendarTab={calendarTab}
          onCalendarTab={setCalendarTab}
          onOpenDay={openDay}
          onOpenNote={(day) => openScreen((p) => openNoteFromHome(p, day, new Date()))}
          onBackUp={() => openScreen((p) => openPage(p, 'backup'))}
          onUpdateNow={updateNow}
        />
      )}

      {onNote && scope && (
        <NotePage
          key={`${scope.dataset}|${pastDay ?? today.date}`}
          note={notes.of(scope.dataset, pastDay ?? today.date)}
          isPast={pastDay !== null}
          visit={today}
          behindMenu={showsMenu}
          onCannotRead={cannotGoOn}
          onDone={() => {
            cameFromNote.current = place.noteFrom === 'checkin'
            back()
          }}
        />
      )}

      {/* Today's check-in stays open underneath everything, on its question. */}
      {checkIn && (
        <div hidden={!onToday}>
          <CheckIn
            key={`${answerSet}|today|${today.date}`}
            {...checkIn}
            saves={daySaves.of(answerSet, today.date)}
            note={notes.of(scope.dataset, today.date)}
            date={today.date}
            isPast={false}
            afterMidnightNote={today.afterMidnightNote}
            showList={onToday && view === 'list'}
            onScreen={onToday}
            controls={todayControls}
            onSaves={(saving, failed) => setTodaySaves({ saving, failed })}
            // key={view}: the check-in stays open underneath other screens, so the
            // reminder looks again on coming back (e.g. hidden after a backup).
            belowDone={(
              <Fragment key={view}>
                <UpdateMessage giveWayToBackupReminder={ready.db} onUpdateNow={updateNow} />
                <BackupReminder db={ready.db} onBackUp={() => toPage('backup')} />
              </Fragment>
            )}
          />
        </div>
      )}
      {/* Not under a note that was opened from Home: nobody has opened that day's questions. */}
      {checkIn && pastDay !== null && place.noteFrom !== 'home' && (
        <div hidden={!onCheckIn}>
          <CheckIn
            key={`${answerSet}|past|${pastDay}`}
            {...checkIn}
            saves={daySaves.of(answerSet, pastDay)}
            note={notes.of(scope.dataset, pastDay)}
            date={pastDay}
            isPast={true}
            afterMidnightNote={null}
            showList={view === 'list'}
            onScreen={onCheckIn}
          />
        </div>
      )}

      {showsMenu && (
        <Menu
          topRow={topRow}
          onClose={() => setPlace((p) => ({ ...p, menuOpen: false }))}
          onChoose={chooseFromMenu}
          onHelp={toHelp}
        />
      )}
    </main>
  )
}
