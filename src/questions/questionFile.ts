// Reads a question file the person has chosen on their own device.
// This only looks at text already on the device: nothing is uploaded or
// downloaded (R4, D5). Pure function: no saving, no screen code.
//
// Messages never quote the file's text, because it holds the licensed
// questions. The loader's own messages name items by position and id only.

import { loadQuestions, type LoadResult } from './loadQuestions.ts'

// A real question file is a few kilobytes. Anything far bigger is not one.
export const MAX_FILE_BYTES = 200_000

export function readQuestionFile(text: string, sizeInBytes: number = text.length): LoadResult {
  if (sizeInBytes > MAX_FILE_BYTES) {
    return { ok: false, errors: ['This file is too big to be a question file.'] }
  }
  if (text.trim() === '') {
    return { ok: false, errors: ['This file is empty.'] }
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    // The browser's own message can quote part of the file, so it is not shown.
    const hasCurlyQuotes = /[“”‘’]/.test(text)
    return {
      ok: false,
      errors: [
        hasCurlyQuotes
          ? 'This file has curly quote marks (“ ” or ‘ ’), which usually come from a word processor or Notes. Question files need straight quote marks ("). Retype it in VS Code.'
          : 'This file could not be read as a question file. A comma, quote mark or bracket may be missing or extra.',
      ],
    }
  }

  return loadQuestions('licensed', raw)
}
