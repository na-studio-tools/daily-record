// The word check (D84, D174, D253). If the first test fails, change the app's wording. Only
// the owner adds a sentence to the approved list, in word-check.ts.

import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { APPROVED, checkWords, filesToCheck, findBanned, textsInApp, textsInCode, textsInPage, textsInStyles } from './word-check.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const texts = textsInApp(root)
const words = (text: string) => findBanned(text).map(({ word }) => word)
const places = (lines: string[]) => lines.map((line) => line.split(' in: ')[0])
const inCode = (code: string) => places(checkWords(textsInCode('made-up.tsx', code)))

describe('the app', () => {
  it('uses no banned word', () => {
    expect(checkWords(texts)).toEqual([])
  })

  it('still uses every approved sentence, so the list never holds one that is gone', () => {
    for (const sentence of APPROVED) {
      const others = APPROVED.filter((each) => each !== sentence)
      expect(checkWords(texts, others), sentence).not.toEqual([])
    }
  })

  it('is really read: the check finds text of every kind', () => {
    const all = texts.map(({ text }) => text.replace(/\s+/g, ' '))
    for (const known of [
      'Get help now', // a button
      'Close list', // a label for screen readers
      '<title>', // the page's title
      '✓ chosen', // added by the styles
      'SUMMARY:Daily check-in', // the calendar file
      'Every answer saves as soon as you tap it.', // a sentence kept as a name
      "wasn't saved. Open that day to check it.", // around a date
    ]) expect(all.some((text) => text.includes(known)), known).toBe(true)
  })

  it('only its own files: no tests, and never private/', () => {
    const files = filesToCheck(root)
    expect(files.filter((file) => file !== 'index.html' && !file.startsWith('src/'))).toEqual([])
    expect(files.filter((file) => file.includes('.test.') || file.includes('private'))).toEqual([])
    for (const file of ['index.html', 'src/app.tsx', 'src/index.css', 'src/offline/sw.js']) expect(files).toContain(file)
  })
})

describe('the words', () => {
  it.each([
    'diagnose', 'diagnosis', 'Undiagnosed', 'DIAGNOSTIC', 'detect', 'detection', 'predict', 'predicted', 'unpredictable',
    'encrypt', 'encrypted', 'unencrypted', 'screening', 'screened', 'screen for', 'meets criteria', 'woman', 'women', 'female',
    'females', 'finds', 'spots', 'measures', 'triage', 'symptom checker', 'prognosis', 'risk of',
  ])('"%s" is found', (word) => {
    expect(words(`Some text, ${word}.`)).toEqual([word])
  })

  it('a failure says which file, which word, and what is next to it', () => {
    expect(checkWords(textsInCode('made-up.tsx', 'const a = <p>The app {x} finds it.</p>'))).toEqual(['made-up.tsx:1  "finds" in: The app … finds it.'])
  })

  it('whole words only', () => {
    for (const fine of ['Spotting or bleeding?', 'spot', 'find', 'measure', 'screen', 'Home Screen', 'the screen before', 'asterisk of', 'person']) {
      expect(words(fine), fine).toEqual([])
    }
  })
})

describe('an approved sentence', () => {
  const [sentence] = APPROVED

  it('may be used whole, alone or among others', () => {
    for (const fine of [sentence, `The app is free. ${sentence}`, `${sentence} It is free.`]) expect(words(fine), fine).toEqual([])
  })

  it('not changed, cut short, or as part of another', () => {
    for (const wrong of [
      "It doesn't diagnose anything.",
      "It doesn't diagnose anything, and it doesn't replace a doctor.",
      `They say ${sentence}`,
      `${sentence} It can diagnose.`,
    ]) expect(words(wrong), wrong).toEqual(['diagnose'])
  })
})

describe('where it looks', () => {
  it('text on a screen, over several lines or through a link, and around something worked out', () => {
    expect(inCode('const a = <p>\n  The app\n  finds it\n</p>')).toEqual(['made-up.tsx:1  "finds"'])
    expect(inCode('const a = <p>It meets <a href="#x">criteria</a>.</p>')).toEqual(['made-up.tsx:1  "meets criteria"'])
    expect(inCode('const a = <p>{n} women{b && <b>!</b>}</p>')).toEqual(['made-up.tsx:1  "women"'])
    expect(inCode('const a = <p>{ok ? "yes" : "predicts"}</p>')).toEqual(['made-up.tsx:1  "predicts"'])
  })

  it('labels for screen readers, text kept as a name, and text in pieces', () => {
    expect(inCode('const a = <button aria-label="Detect">×</button>')).toHaveLength(1)
    expect(inCode('\nexport const NOTE = { text: "Encrypted" }')).toEqual(['made-up.tsx:2  "Encrypted"'])
    expect(inCode('const a = `${day}: risk of ${what}`')).toHaveLength(1)
    expect(inCode("const a = 'the risk ' + 'of it'")).toHaveLength(1)
  })

  it('not comments, names, or files brought in', () => {
    expect(inCode("// finds women\n/* diagnose */\nimport { predict } from './detect.ts'\nconst measures = predict\nconst a = <p>{/* women */}{measures}</p>")).toEqual([])
  })

  it('never joins two blocks into one sentence', () => {
    expect(inCode('const a = <div><h3>Risk</h3><p>of</p></div>')).toEqual([])
  })

  it('the page title, and words added by styles, but not their comments', () => {
    expect(places(checkWords(textsInPage('index.html', '<!-- women -->\n<title>Symptom checker</title>')))).toEqual(['index.html:2  "Symptom checker"'])
    expect(places(checkWords(textsInStyles('a.css', "/* content: 'women' */\n.a::after { content: 'finds'; justify-content: center; }")))).toEqual(['a.css:2  "finds"'])
  })

  it('a file it can\'t read is a failure, never a pass', () => {
    expect(() => textsInCode('made-up.tsx', 'const a = <p>')).toThrow("The word check can't read made-up.tsx")
  })
})
