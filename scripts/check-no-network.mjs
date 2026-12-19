// Scans the app's own files for anything that could send data off the device:
// web addresses (http:// or https://), fetch( calls, and the browser features
// XMLHttpRequest, WebSocket, EventSource, sendBeacon and importScripts.
// It also finds forms and ways of sending them (<form>, formaction, .submit(,
// requestSubmit), because a form can send answers to a web address. The app
// uses buttons instead (CLAUDE.md, Privacy rules D33).
// Exits with an error, listing every match, if it finds any.
//
// What it scans:
// - by default: the app's source, src/, public/ and index.html;
// - with --built: the BUILT app in dist/, exactly as it is published,
//   library code (Preact, idb) included (D44). This is the final check (D35).
//   It also fails if dev-only hand-test code (src/devHandTest.ts) got into
//   the build, and if dist/ holds a question file.
//
// Run it with: node scripts/check-no-network.mjs          (source)
//              node scripts/check-no-network.mjs --built  (after vite build)
// npm run check runs both, building the app in between. npm test runs the
// source scan too, through scripts/check-no-network.test.ts.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCAN_TARGETS = ['src', 'public', 'index.html']
const BUILT_TARGETS = ['dist']

// Words that only appear in the dev-only hand-test code (src/devHandTest.ts).
// None of them may reach the published app.
const DEV_ONLY = /handtest|hand test|stubborn/gi

// Only text files are scanned. Images such as .png are skipped.
const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.css', '.html', '.json', '.svg', '.md', '.webmanifest',
])

// Fixed labels that mark a file as SVG. They look like web addresses, but
// browsers never contact them. Only these exact strings are let through.
// The last two (D44) are the same kind of label, used inside Preact's code
// to tell ordinary page elements and maths elements apart.
const ALLOWED = [
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/1998/Math/MathML',
]

const PATTERNS = [
  { name: 'web address', regex: /https?:\/\/[^\s"'`)<>]*/gi },
  { name: 'fetch call', regex: /\bfetch\s*\(/g },
  { name: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/g },
  { name: 'WebSocket', regex: /\bWebSocket\b/g },
  { name: 'EventSource', regex: /\bEventSource\b/g },
  // Matches sendBeacon however it is reached, not only navigator.sendBeacon.
  { name: 'sendBeacon', regex: /\bsendBeacon\b/g },
  { name: 'importScripts', regex: /\bimportScripts\b/g },
  // Forms (gap 2). "<form" followed by a non-letter, so "<formatted" is fine.
  { name: 'form', regex: /<form\b/gi },
  { name: 'form', regex: /createElement\(\s*['"`]form['"`]/gi },
  { name: 'form', regex: /\bformaction\b/gi },
  { name: 'form', regex: /\.submit\s*\(/g },
  { name: 'form', regex: /\brequestSubmit\b/g },
]

// Pure function: returns every match in a piece of text, with line numbers.
export function findNetworkUses(text) {
  const found = []
  text.split('\n').forEach((line, index) => {
    for (const { name, regex } of PATTERNS) {
      for (const match of line.matchAll(regex)) {
        if (ALLOWED.includes(match[0])) continue
        found.push({ line: index + 1, kind: name, match: match[0] })
      }
    }
  })
  return found
}

function isTextFile(path) {
  return TEXT_EXTENSIONS.has(extname(path).toLowerCase())
}

function listTextFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listTextFiles(path))
    else if (isTextFile(path)) files.push(path)
  }
  return files
}

// Pure function: every sign of dev-only hand-test code in a piece of text.
export function findDevOnlyCode(text) {
  const found = []
  text.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(DEV_ONLY)) found.push({ line: index + 1, match: match[0] })
  })
  return found
}

// Returns every text file to scan, as paths relative to the project folder.
export function listFilesToScan(root, targets = SCAN_TARGETS) {
  const files = []
  for (const target of targets) {
    const path = join(root, target)
    if (!existsSync(path)) continue
    if (statSync(path).isDirectory()) files.push(...listTextFiles(path))
    else if (isTextFile(path)) files.push(path)
  }
  return files.map((file) => relative(root, file))
}

// Scans every file the app is made from and returns one line per problem.
// An empty list means nothing was found.
export function scanProject(root) {
  const problems = []
  for (const file of listFilesToScan(root)) {
    for (const use of findNetworkUses(readFileSync(join(root, file), 'utf8'))) {
      problems.push(`${file}:${use.line}  ${use.kind}: ${use.match}`)
    }
  }
  return problems
}

// Scans the BUILT app in dist/ (D44). Same network checks, plus: no
// dev-only code, and no question file. Every file in dist/ is looked at:
// text files are scanned, and no file may be named like a question file.
export function scanBuilt(root) {
  const dist = join(root, 'dist')
  if (!existsSync(join(dist, 'index.html'))) {
    return ['dist/index.html is missing. Build the app first (vite build).']
  }
  const problems = []
  for (const file of listFilesToScan(root, BUILT_TARGETS)) {
    const text = readFileSync(join(root, file), 'utf8')
    for (const use of findNetworkUses(text)) problems.push(`${file}:${use.line}  ${use.kind}: ${use.match}`)
    for (const dev of findDevOnlyCode(text)) problems.push(`${file}:${dev.line}  dev-only code: ${dev.match}`)
  }
  for (const file of listAllFiles(dist)) {
    if (/question/i.test(file)) problems.push(`${relative(root, file)}  looks like a question file`)
  }
  return problems
}

function listAllFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listAllFiles(path))
    else files.push(path)
  }
  return files
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const built = process.argv.includes('--built')
  const problems = (built ? scanBuilt(root) : scanProject(root)).map((p) => `  ${p}`)
  const where = built ? 'the built app (dist/, library code included)' : 'src/, public/ and index.html'
  if (problems.length > 0) {
    console.error(`Network scan FAILED: found ${problems.length} possible network use(s) in ${where}:`)
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`Network scan passed: nothing that could send data off the device in ${where}.`)
}

// Run main() only when this file is run directly, not when tests import it.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
