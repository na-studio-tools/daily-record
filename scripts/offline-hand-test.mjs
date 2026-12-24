// A small local server for hand-testing offline support on the laptop.
// It plays the part of GitHub Pages, so a new version can be "published"
// without publishing anything. Never part of the app.
//
// Run it with: node scripts/offline-hand-test.mjs
// Then type a word and press Enter:
//   new     publish a made-up new version
//   off     cut the connection     on      bring it back
//   remove  publish the "remove offline support" worker
//   quit    stop
//
// It builds the app into a temporary folder and serves only that folder, only
// to this laptop (127.0.0.1). It can't serve private/ or any project file.

import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { finishBuild, listAppFiles } from './offline-build.ts'

export const HOST = '127.0.0.1' // this laptop only
export const APP_PATH = '/daily-record/'
const PORT = 4180

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
}

// The real file for an address, or null. The final check is on the file's
// true location, so "..", odd spellings and links can't lead out of the folder.
export function fileFor(folder, address) {
  try {
    const path = decodeURIComponent(address.split('?')[0])
    if (!path.startsWith(APP_PATH) || path.includes('\0')) return null
    const root = realpathSync(folder)
    const file = realpathSync(join(root, path.slice(APP_PATH.length) || 'index.html'))
    return file.startsWith(root + sep) && statSync(file).isFile() ? file : null
  } catch {
    return null // no such file, or an address that can't be read
  }
}

// currentFolder: a function, so that "publishing" can switch folders.
export function createAppServer(currentFolder) {
  return createServer((request, response) => {
    const file = request.method === 'GET' || request.method === 'HEAD' ? fileFor(currentFolder(), request.url) : null
    if (!file) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found')
      return
    }
    // The same 10 minutes GitHub Pages uses.
    const headers = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }
    response.writeHead(200, headers).end(request.method === 'HEAD' ? undefined : readFileSync(file))
  })
}

export const start = (server, port = PORT) =>
  new Promise((resolve, reject) => server.once('error', reject).listen(port, HOST, () => resolve(server.address())))

export const stop = (server) =>
  new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections()
  })

// The app as it is now, built into a folder.
export function buildInto(folder) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const env = { ...process.env, NODE_ENV: 'production' }
  execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', folder, '--emptyOutDir'],
    { cwd: root, env, stdio: 'pipe' })
}

// A made-up newer version: a copy whose style file has a new name and one more comment.
export function makeNewVersion(from, to, number) {
  cpSync(from, to, { recursive: true })
  const css = listAppFiles(to).find((path) => path.endsWith('.css'))
  const newCss = `assets/style-made-up-${number}.css`
  writeFileSync(join(to, css), `${readFileSync(join(to, css), 'utf8')}\n/* made-up version ${number} */\n`)
  renameSync(join(to, css), join(to, newCss))
  const page = join(to, 'index.html')
  writeFileSync(page, readFileSync(page, 'utf8').replace(css, newCss))
  return finishBuild(to, 'normal').version
}

async function main() {
  const temp = mkdtempSync(join(tmpdir(), 'offline-hand-test-'))
  const folderOf = (name) => join(temp, String(name))
  console.log('Building the app. This takes a few seconds.')
  buildInto(folderOf(1))
  const first = finishBuild(folderOf(1), 'normal').version
  let number = 1
  let folder = folderOf(1)
  let server = createAppServer(() => folder)
  await start(server)
  let connected = true

  console.log(`\nVersion ${first} is published on this laptop only. Open this address in a Chrome Guest window:`)
  console.log(`\n    http://${HOST}:${PORT}${APP_PATH}\n`)
  console.log('Type one of these words and press Enter: new, off, on, remove, quit')

  const commands = {
    async new() {
      const next = folderOf(number + 1)
      const version = makeNewVersion(folderOf(number), next, number + 1)
      number += 1
      folder = next
      console.log(`Published a new version: ${version}`)
    },
    async remove() {
      const next = folderOf('remove')
      rmSync(next, { recursive: true, force: true })
      cpSync(folderOf(number), next, { recursive: true })
      finishBuild(next, 'remove')
      folder = next
      console.log('Published the "remove offline support" worker.')
    },
    async off() {
      if (connected) await stop(server)
      connected = false
      console.log('The connection is OFF.')
    },
    async on() {
      if (!connected) {
        server = createAppServer(() => folder)
        await start(server)
      }
      connected = true
      console.log('The connection is ON.')
    },
  }

  const input = createInterface({ input: process.stdin })
  for await (const line of input) {
    const word = line.trim().toLowerCase()
    if (word === 'quit') break
    if (Object.hasOwn(commands, word)) await commands[word]()
    else if (word) console.log('Type one of these words: new, off, on, remove, quit')
  }
  if (connected) await stop(server)
  rmSync(temp, { recursive: true, force: true })
  console.log('Stopped.')
  process.exit(0)
}

// Run main() only when this file is run directly, not when tests import it.
if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
