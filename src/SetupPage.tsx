// "Question file": load or unload the real question file.
// The file is chosen from the device and read on the device only. It is
// never uploaded anywhere.

import { useEffect, useRef, useState } from 'preact/hooks'
import { readQuestionFile } from './questions/questionFile.ts'
import type { Questionnaire } from './questions/types.ts'
import { appWriteGate } from './storage/connection.ts'
import type { TrackerDatabase } from './storage/db.ts'
import { storeQuestionnaire, unloadQuestionnaire } from './storage/settings.ts'

interface Props {
  db: TrackerDatabase
  current: Questionnaire
  onChanged: (loaded: Questionnaire | null) => void // null = back to the TEST items
  onClose: () => void
}

type Message = { kind: 'ok' | 'problem'; lines: string[] } | null

export function SetupPage({ db, current, onChanged, onClose }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<Message>(null)
  const usingRealFile = current.mode === 'licensed'

  // As on the help page (D95): what opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  async function onFileChosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = '' // so choosing the same file again still works
    if (!file) return
    let text: string
    try {
      text = await file.text() // read on this device only
    } catch {
      setMessage({ kind: 'problem', lines: ['This file could not be opened. Nothing was loaded.'] })
      return
    }
    const result = readQuestionFile(text, file.size)
    if (!result.ok) {
      setMessage({ kind: 'problem', lines: ['Nothing was loaded. The file has these problems:', ...result.errors] })
      return
    }
    try {
      // Through the write gate, so a newer version taking over waits for it (D42).
      const { previousDifferentId } = await appWriteGate.run(() => storeQuestionnaire(db, result.questionnaire))
      const lines = ['Questionnaire loaded. The check-in now uses your file, and the TEST ITEMS banner is gone.']
      if (previousDifferentId) {
        lines.push(
          `This file's instrumentId is different from the one loaded before. Ratings saved under the old one are kept, but they won't show in this check-in. To see them again, load a file with the old instrumentId.`,
        )
      }
      setMessage({ kind: 'ok', lines })
      onChanged(result.questionnaire)
    } catch {
      setMessage({ kind: 'problem', lines: ['The file was fine, but it could not be saved on this device. Nothing was loaded.'] })
    }
  }

  async function unload() {
    try {
      await appWriteGate.run(() => unloadQuestionnaire(db))
      setMessage({ kind: 'ok', lines: ['Questionnaire unloaded. The TEST items are back. No answers were deleted.'] })
      onChanged(null)
    } catch {
      setMessage({ kind: 'problem', lines: ['The questionnaire could not be unloaded. Please try again.'] })
    }
  }

  return (
    <section class="screen setup">
      <h2 ref={heading} tabIndex={-1}>Question file</h2>
      <p>
        {usingRealFile
          ? 'Using the questionnaire file loaded on this device.'
          : 'Using the TEST items. They are not the real questionnaire.'}
      </p>

      <h3>Load questionnaire file</h3>
      <p class="note">
        Choose your question file (for example questions.json). It is read on this device only and is
        never uploaded anywhere. Answers you gave to the TEST items are kept apart and won't appear
        in your real check-in.
      </p>
      <input
        ref={picker}
        type="file"
        accept=".json,application/json,text/plain"
        class="visually-hidden"
        onChange={onFileChosen}
      />
      <button type="button" class="wide" onClick={() => picker.current?.click()}>
        Load questionnaire file
      </button>

      {message && (
        <div class={message.kind === 'ok' ? 'message message-ok' : 'message message-problem'} role="status">
          {message.lines.map((line, i) => (i === 0 ? <p key={i}><strong>{line}</strong></p> : <p key={i}>{line}</p>))}
        </div>
      )}

      {usingRealFile && (
        <>
          <h3>Unload questionnaire</h3>
          <p class="note">
            This goes back to the TEST items. It does not delete any answers. Load the same file again
            to carry on where you left off.
          </p>
          <button type="button" class="wide" onClick={unload}>Unload questionnaire</button>
        </>
      )}

      <nav class="nav">
        <button type="button" onClick={onClose}>Back to check-in</button>
      </nav>
    </section>
  )
}
