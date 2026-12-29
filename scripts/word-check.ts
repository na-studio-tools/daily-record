// The word check (D84, D174, D253): finds words the app's own text must never use. Run by
// npm test, through word-check.test.ts. See "Report and public wording" in CLAUDE.md.
//
// It reads the code with Vite's own reader, the way a browser would, so it knows which parts
// are text. Comments and the names of variables are never included. It looks at EVERY piece
// of text in the code, not only what is on a screen: that is simpler, and misses less.
//
// It can't see: words put together while the app runs, the question file, the phone's own
// messages, the font licences, or what a sentence means.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'vite'

// Whole words, in small or capital letters.
const BANNED = new RegExp(`(?<![\\w])(?:${[
  // Every form, such as "undiagnosed" and "unencrypted".
  '\\w*diagnos\\w*', '\\w*detect\\w*', '\\w*predict\\w*', '\\w*encrypt\\w*',
  'screening', 'screened', 'screen for', 'meets criteria',
  'woman', 'women', 'female', 'females',
  'finds', 'spots', 'measures', 'triage', 'symptom checker', 'prognosis', 'risk of',
].join('|')})(?![\\w])`, 'gi')

// Whole sentences that may use them. Only the owner adds one (D174).
export const APPROVED = ["It doesn't diagnose anything, and it doesn't replace your doctor."]

export interface Text {
  file: string
  line: number
  text: string
}

const GAP = '\u0000' // something worked out while the app runs, or the edge of a block
const tidy = (text: string) => text.replace(/\s+/g, ' ')

export interface Found {
  word: string
  around: string // the words next to it, to find it by
}

// The banned words in one text, after taking out approved sentences. A sentence counts only
// if it is whole: it starts the text or follows another sentence, and nothing is added.
export function findBanned(text: string, approved: readonly string[] = APPROVED): Found[] {
  let rest = tidy(text)
  for (const sentence of approved) {
    const escaped = sentence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    rest = rest.replace(new RegExp(`(?<=^\\s?|[.?!\\u0000]\\s?)${escaped}(?=\\s|\\u0000|$)`, 'g'), GAP)
  }
  return [...rest.matchAll(BANNED)].map(({ 0: word, index }) => ({
    word,
    around: rest.slice(Math.max(0, index - 30), index + word.length + 30)
      .split(GAP).map((part) => part.trim()).filter(Boolean).join(' … '),
  }))
}

interface Node { type: string; start: number; [part: string]: unknown }
const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === 'string'

// Tags that sit inside a sentence, so the text runs on through them.
const INSIDE_A_SENTENCE = ['a', 'b', 'br', 'em', 'i', 'span', 'strong']

// Every piece of text in one code file.
export function textsInCode(file: string, code: string): Text[] {
  const { program, errors } = parseSync(file, code)
  if (errors.length > 0) throw new Error(`The word check can't read ${file}: ${errors[0].message}`)
  const texts: Text[] = []

  // The text of one node. Anything in it that isn't text goes to `others`.
  const textOf = (node: Node, others: unknown[]): string => {
    const all = (parts: unknown) => (parts as Node[]).map((part) => textOf(part, others)).join('')
    switch (node.type) {
      case 'JSXText': return node.value as string
      case 'Literal': return typeof node.value === 'string' ? node.value : GAP
      case 'TemplateLiteral':
        others.push(node.expressions)
        return (node.quasis as { value: { cooked: string } }[]).map((part) => part.value.cooked).join(GAP)
      case 'BinaryExpression':
        if (node.operator === '+') return all([node.left, node.right])
        break
      case 'JSXExpressionContainer': return textOf(node.expression as Node, others)
      case 'JSXFragment': return all(node.children)
      case 'JSXElement': {
        const tag = node.openingElement as Node
        others.push(tag.attributes)
        const name = (tag.name as { name?: unknown }).name as string
        if (name === 'br') return ' '
        return INSIDE_A_SENTENCE.includes(name) ? all(node.children) : GAP + all(node.children) + GAP
      }
    }
    others.push(node)
    return GAP
  }
  const look = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(look)
    if (!isNode(value) || value.type === 'ImportDeclaration') return
    const others: unknown[] = []
    const text = textOf(value, others)
    if (text.replaceAll(GAP, '').trim() !== '') texts.push({ file, line: code.slice(0, value.start).split('\n').length, text })
    for (const other of others) {
      if (other === value) Object.values(value).forEach(look) // not text itself: look inside
      else look(other)
    }
  }
  look(program)
  return texts
}

// The words that styles add, such as "✓ chosen".
export function textsInStyles(file: string, css: string): Text[] {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  return [...code.matchAll(/(?<![\w-])content:\s*(['"])(.*?)\1/g)]
    .map((match) => ({ file, line: code.slice(0, match.index).split('\n').length, text: match[2] }))
}

// The page's title, and anything else in index.html but its comments.
export function textsInPage(file: string, html: string): Text[] {
  const code = html.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '))
  return code.split('\n').map((text, i) => ({ file, line: i + 1, text }))
}

// The app's own files. Never test files, and never private/ (hard rule 5).
export function filesToCheck(root: string): string[] {
  const inSrc = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
    .map((path) => `src/${path.replaceAll('\\', '/')}`)
    .filter((path) => /\.(tsx?|js|css)$/.test(path) && !/\.test\.tsx?$/.test(path))
  return ['index.html', ...inSrc.sort()]
}

export function textsInApp(root: string): Text[] {
  return filesToCheck(root).flatMap((file) => {
    const code = readFileSync(join(root, file), 'utf8')
    if (file.endsWith('.html')) return textsInPage(file, code)
    return file.endsWith('.css') ? textsInStyles(file, code) : textsInCode(file, code)
  })
}

// One line for each banned word. An empty list means there are none. The line number is
// where that piece of text starts, which can be a little above the word.
export function checkWords(texts: readonly Text[], approved: readonly string[] = APPROVED): string[] {
  return texts.flatMap(({ file, line, text }) => findBanned(text, approved).map(({ word, around }) => `${file}:${line}  "${word}" in: ${around}`))
}
