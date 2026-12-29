// "Back up and export": back up, restore, and the spreadsheet (D7).
// Everything here happens on this device: each file is made in the phone's
// memory and handed to the phone's own share sheet (or downloaded on a
// laptop). Nothing is uploaded anywhere.
//
// Backup: the real record only (D6), notes included (D255), never the question wording
// (D4, D36).
// Restore: refused onto a phone that already holds real answers, unless the
// person chooses "Replace everything on this phone", saves a safety backup
// first, and confirms a second time. Never merged.
// Spreadsheet: real answers only, item ids only (D68, D72). It can't be
// restored from, so saving it never counts as a backup.

import { useEffect, useRef, useState } from 'preact/hooks'
import { backupFileName, backupText, parseBackup, summarizeBackup, type Backup, type BackupSummary } from './backup.ts'
import { customiseChange, days, range, whatItHolds } from './backupWords.ts'
import { countRealRecords, hasAnyRealRecord, hasSomethingToBackUp, makeBackup, readSnapshot, restoreBackup } from './restore.ts'
import { makeCsvFile, makeJsonFile, saveFile, type SaveOutcome } from './saveFile.ts'
import { buildSpreadsheetRows, spreadsheetCsv, spreadsheetFileName, spreadsheetRange } from './spreadsheet.ts'
import { checkInDate } from '../checkin/day.ts'
import type { Questionnaire } from '../questions/types.ts'
import { appWriteGate } from '../storage/connection.ts'
import type { TrackerDatabase } from '../storage/db.ts'
import { getLastBackup, recordBackupMade } from '../storage/settings.ts'

interface Props {
  db: TrackerDatabase
  current: Questionnaire
  onRestored: () => void
  onClose: () => void
}

// A backup file made ready before the tap (see saveFile.ts).
interface Prepared {
  file: File
  summary: BackupSummary
  hasSomething: boolean // an answer or a note
}

// The spreadsheet file, made ready before the tap. null file = no answers yet.
interface PreparedSheet {
  file: File | null
  dayCount: number
  firstDate: string | null
  lastDate: string | null
}

type RestoreStep =
  | { step: 'idle' }
  | { step: 'checked'; backup: Backup; summary: BackupSummary; phoneHasRecords: boolean }
  | { step: 'safety'; backup: Backup; summary: BackupSummary; safety: Prepared | null }
  // losesNotes: there are notes on the phone, and none in the backup.
  | { step: 'confirm-replace'; backup: Backup; summary: BackupSummary; losesNotes: boolean }

interface Message {
  kind: 'ok' | 'problem'
  lines: string[]
}

const WHERE_TO_SAVE =
  "Choose where to save it. On My iPhone keeps it on this phone, so it's lost if the phone is lost. For a safer copy, use AirDrop to send it to your own computer. iCloud Drive or another app sends a copy to your own account."

export function BackupPage({ db, current, onRestored, onClose }: Props) {
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [prepareFailed, setPrepareFailed] = useState(false)
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null)
  const [backupMessage, setBackupMessage] = useState<Message | null>(null)
  const [restore, setRestore] = useState<RestoreStep>({ step: 'idle' })
  const [restoreMessage, setRestoreMessage] = useState<Message | null>(null)
  const [sheet, setSheet] = useState<PreparedSheet | null>(null)
  const [sheetFailed, setSheetFailed] = useState(false)
  const [sheetMessage, setSheetMessage] = useState<Message | null>(null)
  const [refresh, setRefresh] = useState(0) // make fresh files after a restore
  const picker = useRef<HTMLInputElement>(null)

  // As on the help page (D95): what opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  // Make the backup file ready as soon as the page opens, so that tapping
  // "Save backup" opens the share sheet straight away.
  useEffect(() => {
    let live = true
    setPrepared(null)
    prepare(db, 'backup')
      .then((p) => live && setPrepared(p))
      .catch(() => live && setPrepareFailed(true))
    setSheet(null)
    prepareSheet(db)
      .then((p) => live && setSheet(p))
      .catch(() => live && setSheetFailed(true))
    getLastBackup(db).then((last) => live && setLastBackupAt(last?.savedAt ?? null)).catch(() => {})
    return () => {
      live = false
    }
  }, [db, refresh])

  // Called straight from the tap, with nothing awaited first (iPhone).
  async function saveBackup(p: Prepared) {
    setBackupMessage(null)
    const outcome = await saveFile(p.file)
    if (await counted(outcome, p)) {
      setBackupMessage({ kind: 'ok', lines: ['Backup saved.'] })
    } else {
      setBackupMessage(notSavedMessage(outcome))
    }
  }

  // A backup counts only if the share sheet wasn't cancelled. Keeps when it was
  // saved, and when its file was made (D106).
  async function counted(outcome: SaveOutcome, saved: Prepared): Promise<boolean> {
    if (outcome !== 'shared' && outcome !== 'downloaded') return false
    const now = new Date()
    await appWriteGate.run(() => recordBackupMade(db, saved.summary.exportedAt, now)).catch(() => {})
    setLastBackupAt(now.toISOString())
    return true
  }

  // Called straight from the tap (iPhone). Never counts as a backup.
  async function saveSheet(file: File) {
    setSheetMessage(null)
    const outcome = await saveFile(file)
    if (outcome === 'shared' || outcome === 'downloaded') {
      setSheetMessage({ kind: 'ok', lines: ['Spreadsheet saved.'] })
    } else if (outcome === 'cancelled') {
      setSheetMessage({ kind: 'problem', lines: ['Not saved: the share sheet was closed.'] })
    } else {
      setSheetMessage({ kind: 'problem', lines: ["The spreadsheet couldn't be saved.", 'Please try again.'] })
    }
  }

  // ----- Restore -----

  async function onFileChosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = '' // so choosing the same file again still works
    if (!file) return
    setRestoreMessage(null)
    setRestore({ step: 'idle' })

    let text: string
    try {
      text = await file.text() // read on this device only
    } catch {
      setRestoreMessage({ kind: 'problem', lines: ['This file could not be read.'] })
      return
    }
    const result = parseBackup(text, file.size)
    if (!result.ok) {
      setRestoreMessage({ kind: 'problem', lines: ['This backup cannot be restored. Nothing was changed.', ...result.errors] })
      return
    }
    try {
      const counts = await countRealRecords(db)
      setRestore({
        step: 'checked',
        backup: result.backup,
        summary: summarizeBackup(result.backup),
        phoneHasRecords: hasAnyRealRecord(counts),
      })
    } catch {
      setRestoreMessage({ kind: 'problem', lines: ["What's on this phone could not be checked. Nothing was changed."] })
    }
  }

  async function doRestore(backup: Backup, summary: BackupSummary, replace: boolean) {
    try {
      const result = await appWriteGate.run(() => restoreBackup(db, backup, { replace }), 'long')
      if (result === 'blocked') {
        setRestore({ step: 'checked', backup, summary, phoneHasRecords: true })
        setRestoreMessage({ kind: 'problem', lines: ['This phone now has answers or notes, so nothing was restored.'] })
        return
      }
      setRestore({ step: 'idle' })
      const lines = [`Restored: ${whatItHolds(summary, false)}.`]
      const loadedId = current.mode === 'licensed' ? current.instrumentId : null
      if (summary.instrumentIds.length > 0 && (loadedId === null || !summary.instrumentIds.includes(loadedId))) {
        lines.push('To see these answers in the check-in, open the menu, choose "Question file" and load your file.')
      }
      setRestoreMessage({ kind: 'ok', lines })
      setRefresh((n) => n + 1)
      onRestored()
    } catch {
      setRestore({ step: 'idle' })
      setRestoreMessage({ kind: 'problem', lines: ['The backup could not be restored. Nothing was changed.'] })
    }
  }

  // "Replace everything on this phone": first make a safety backup ready.
  async function startReplace(backup: Backup, summary: BackupSummary) {
    setRestoreMessage(null)
    setRestore({ step: 'safety', backup, summary, safety: null })
    try {
      const safety = await prepare(db, 'safety')
      setRestore({ step: 'safety', backup, summary, safety })
    } catch {
      setRestore({ step: 'idle' })
      setRestoreMessage({ kind: 'problem', lines: ["A safety backup couldn't be made, so nothing was replaced."] })
    }
  }

  // Called straight from the tap (iPhone).
  async function saveSafety(backup: Backup, summary: BackupSummary, safety: Prepared) {
    const outcome = await saveFile(safety.file)
    if (await counted(outcome, safety)) {
      setRestore({ step: 'confirm-replace', backup, summary, losesNotes: safety.summary.noteCount > 0 && summary.noteCount === 0 })
    } else {
      setRestore({ step: 'idle' })
      setRestoreMessage({
        kind: 'problem',
        lines: ['The safety backup was not saved, so nothing was replaced.', ...notSavedMessage(outcome).lines.slice(1)],
      })
    }
  }

  const cancelRestore = () => {
    setRestore({ step: 'idle' })
    setRestoreMessage({ kind: 'ok', lines: ['Cancelled. Nothing was changed.'] })
  }

  return (
    <section class="screen backup">
      <h2 ref={heading} tabIndex={-1}>Back up and export</h2>

      <h3>Back up</h3>
      <p class="note">
        A backup is a file with your answers, your notes and when each was saved. It also keeps your colour and
        what's on Home. It doesn't include the question file, or test answers and test notes.
      </p>
      <p>Anyone who can open the file can read your answers and notes.</p>
      <p>Last backup: <strong>{lastBackupAt ? when(lastBackupAt) : 'never'}</strong></p>

      {prepareFailed && (
        <div class="message message-problem" role="status"><p>The backup could not be made. Close this page and try again.</p></div>
      )}
      {!prepared && !prepareFailed && <p class="loading">Getting the backup ready…</p>}
      {prepared && !prepared.hasSomething && (
        <p>There is nothing to back up yet.</p>
      )}
      {prepared && prepared.hasSomething && (
        <>
          <p>This backup holds {whatItHolds(prepared.summary)}.</p>
          <p class="note">{WHERE_TO_SAVE}</p>
          <button type="button" class="wide" onClick={() => saveBackup(prepared)}>Save backup</button>
        </>
      )}
      {backupMessage && <MessageBox message={backupMessage} />}

      <h3>Restore from a backup</h3>
      <p class="note">
        Choose a backup file made by this app. It is read on this device only. Restoring never changes test answers or test notes.
      </p>
      <input
        ref={picker}
        type="file"
        accept=".json,application/json,text/plain"
        class="visually-hidden"
        onChange={onFileChosen}
      />
      {restore.step === 'idle' && (
        <button type="button" class="wide" onClick={() => picker.current?.click()}>Choose a backup file</button>
      )}

      {restore.step === 'checked' && (
        <div class="restore-step">
          <p>
            This backup was made on <strong>{when(restore.summary.exportedAt)}</strong>. It holds{' '}
            {whatItHolds(restore.summary)}.
          </p>
          {!restore.phoneHasRecords ? (
            <>
              {customiseChange(restore.backup) && <p>{customiseChange(restore.backup)}</p>}
              <button type="button" class="wide" onClick={() => doRestore(restore.backup, restore.summary, false)}>
                Restore this backup
              </button>
              <button type="button" class="wide secondary" onClick={cancelRestore}>Cancel</button>
            </>
          ) : (
            <>
              <div class="message message-problem" role="status">
                <p><strong>This phone already has answers or notes, so this backup can't be restored over them.</strong></p>
                <p>Nothing was changed.</p>
              </div>
              <button type="button" class="wide secondary" onClick={cancelRestore}>Keep what's on this phone</button>
              <button type="button" class="wide secondary" onClick={() => startReplace(restore.backup, restore.summary)}>
                Replace everything on this phone…
              </button>
            </>
          )}
        </div>
      )}

      {restore.step === 'safety' && (
        <div class="restore-step">
          <p>
            <strong>Step 1 of 2:</strong> first, save a safety backup of the answers and notes on this phone now.
          </p>
          <p class="note">{WHERE_TO_SAVE}</p>
          {restore.safety ? (
            <button
              type="button"
              class="wide"
              onClick={() => saveSafety(restore.backup, restore.summary, restore.safety!)}
            >
              Save safety backup
            </button>
          ) : (
            <p class="loading">Getting the safety backup ready…</p>
          )}
          <button type="button" class="wide secondary" onClick={cancelRestore}>Cancel</button>
        </div>
      )}

      {restore.step === 'confirm-replace' && (
        <div class="restore-step">
          <p>
            <strong>Step 2 of 2:</strong> replace the answers and notes on this phone with the backup made on{' '}
            {when(restore.summary.exportedAt)}?
          </p>
          <p class="note">
            The answers and notes on this phone now will be removed from the app. Your safety backup keeps a copy
            of them. Test answers and test notes aren't changed.
          </p>
          {restore.losesNotes && <p>This backup holds no notes, so there will be no notes on this phone afterwards.</p>}
          {customiseChange(restore.backup) && <p>{customiseChange(restore.backup)}</p>}
          <button type="button" class="wide danger" onClick={() => doRestore(restore.backup, restore.summary, true)}>
            Replace everything
          </button>
          <button type="button" class="wide secondary" onClick={cancelRestore}>Cancel</button>
        </div>
      )}

      {restoreMessage && <MessageBox message={restoreMessage} />}

      <h3>Spreadsheet</h3>
      <p class="note">
        A spreadsheet of your answers to read in Numbers or Excel: one row for each day and question. Days with
        nothing recorded are included and say so. It shows question numbers (item01 to item14), not the question
        wording. It doesn't include your notes or test answers, and it can't be used to restore.
      </p>
      {sheetFailed && (
        <div class="message message-problem" role="status"><p>The spreadsheet could not be made. Close this page and try again.</p></div>
      )}
      {!sheet && !sheetFailed && <p class="loading">Getting the spreadsheet ready…</p>}
      {sheet && !sheet.file && <p>There are no answers to put in a spreadsheet yet.</p>}
      {sheet && sheet.file && (
        <>
          <p>
            The spreadsheet covers {days(sheet.dayCount)}
            {range({ firstDate: sheet.firstDate, lastDate: sheet.lastDate })}.
          </p>
          <p class="note">{WHERE_TO_SAVE}</p>
          <button type="button" class="wide" onClick={() => saveSheet(sheet.file!)}>Save spreadsheet</button>
        </>
      )}
      {sheetMessage && <MessageBox message={sheetMessage} />}

      <nav class="nav">
        <button type="button" onClick={onClose}>Back</button>
      </nav>
    </section>
  )
}

async function prepare(db: TrackerDatabase, kind: 'backup' | 'safety'): Promise<Prepared> {
  const now = new Date()
  const [backup, counts] = await Promise.all([makeBackup(db, now), countRealRecords(db)])
  return {
    file: makeJsonFile(backupText(backup), backupFileName(now, kind)),
    summary: summarizeBackup(backup),
    hasSomething: hasSomethingToBackUp(counts),
  }
}

async function prepareSheet(db: TrackerDatabase): Promise<PreparedSheet> {
  const now = new Date()
  const { ratings, bleeding } = await readSnapshot(db)
  const rows = buildSpreadsheetRows({ ratings, bleeding }, checkInDate(now))
  const { dayCount, firstDate, lastDate } = spreadsheetRange(rows)
  return {
    file: rows.length === 0 ? null : makeCsvFile(spreadsheetCsv(rows), spreadsheetFileName(now)),
    dayCount,
    firstDate,
    lastDate,
  }
}

function notSavedMessage(outcome: SaveOutcome): Message {
  if (outcome === 'cancelled') {
    return { kind: 'problem', lines: ['Not saved: the share sheet was closed.', 'This does not count as a backup.'] }
  }
  return { kind: 'problem', lines: ["The backup couldn't be saved.", 'Please try again.'] }
}

function MessageBox({ message }: { message: Message }) {
  return (
    <div class={message.kind === 'ok' ? 'message message-ok' : 'message message-problem'} role="status">
      {message.lines.map((line, i) => (i === 0 ? <p key={i}><strong>{line}</strong></p> : <p key={i}>{line}</p>))}
    </div>
  )
}

// A saved time, in the phone's own time zone, e.g. "20 Dec 2026, 18:05".
function when(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}
