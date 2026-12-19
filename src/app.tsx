// The app: today's check-in, with "All questions" and "Get help now" on
// every check-in screen, a Setup screen to load the real question file,
// and a banner whenever the TEST items are in use.

import { useEffect, useState } from 'preact/hooks'
import { CheckIn } from './checkin/CheckIn.tsx'
import { afterMidnightNote, checkInDate, dayHeading } from './checkin/day.ts'
import { HelpPage } from './HelpPage.tsx'
import { placeholderQuestionnaire } from './questions/placeholderItems.ts'
import type { Questionnaire } from './questions/types.ts'
import { SetupPage } from './SetupPage.tsx'
import { openTrackerDB, type TrackerDatabase } from './storage/db.ts'
import { scopeFor, showsTestBanner } from './storage/scope.ts'
import { getStoredQuestionnaire } from './storage/settings.ts'

type View = 'checkin' | 'list' | 'help' | 'setup'

export function App() {
  // The day is worked out when the app opens, so a check-in started at 02:50
  // and finished at 03:10 all goes to the same day. It is worked out again
  // when you come back to the app, because a phone can keep the app open in
  // the background for days.
  const [openedAt, setOpenedAt] = useState(() => new Date())
  const [db, setDb] = useState<TrackerDatabase | null>(null)
  const [dbError, setDbError] = useState(false)
  // null until we know whether a real question file is stored on the device.
  const [questionnaire, setQuestionnaire] = useState<Questionnaire | null>(null)
  const [view, setView] = useState<View>('checkin')

  useEffect(() => {
    openTrackerDB().then(
      async (opened) => {
        setDb(opened)
        const stored = await getStoredQuestionnaire(opened).catch(() => null)
        setQuestionnaire(stored ? stored.questionnaire : placeholderQuestionnaire)
      },
      () => {
        setDbError(true)
        setQuestionnaire(placeholderQuestionnaire)
      },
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

  if (questionnaire === null) return <main><p class="loading">Loading…</p></main>

  const scope = scopeFor(questionnaire)
  const date = checkInDate(openedAt)
  const onCheckIn = view === 'checkin' || view === 'list'

  return (
    <main>
      {showsTestBanner(questionnaire) && (
        <p class="test-banner" role="note">
          TEST ITEMS – not the real questionnaire
          {view !== 'setup' && db && (
            <>
              <br />
              <button type="button" class="link-button banner-link" onClick={() => setView('setup')}>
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
        <div class="top-buttons">
          {onCheckIn && (
            <button type="button" class="top-button" aria-pressed={view === 'list'} onClick={() => setView(view === 'list' ? 'checkin' : 'list')}>
              All questions
            </button>
          )}
          <button type="button" class="top-button help-button" onClick={() => setView('help')}>
            Get help now
          </button>
        </div>
      </header>

      {view === 'help' && <HelpPage onClose={() => setView('checkin')} />}

      {view === 'setup' && db && (
        <SetupPage
          db={db}
          current={questionnaire}
          onChanged={(loaded) => setQuestionnaire(loaded ?? placeholderQuestionnaire)}
          onClose={() => setView('checkin')}
        />
      )}

      {/* The check-in stays open underneath, so closing help returns to the same question. */}
      <div hidden={!onCheckIn}>
        {dbError && (
          <p class="status status-failed">
            This browser can't save answers here (for example in some private browsing modes).
            Nothing has been saved.
          </p>
        )}
        {db && (
          <CheckIn
            key={`${scope.dataset}|${scope.instrumentId}|${date}`}
            db={db}
            questionnaire={questionnaire}
            scope={scope}
            date={date}
            afterMidnightNote={afterMidnightNote(openedAt)}
            showList={view === 'list'}
            onListClosed={() => setView('checkin')}
          />
        )}
      </div>

      {view !== 'setup' && db && (
        <p class="page-foot">
          <button type="button" class="link-button" onClick={() => setView('setup')}>Setup</button>
        </p>
      )}
    </main>
  )
}
