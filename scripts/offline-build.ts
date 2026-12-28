// The last step of the build (D105 rule 2). Runs after Vite has written the
// app into its output folder (dist/):
// 1. lists every published file, with a fingerprint of its contents;
// 2. works out a short version code from all of them and the worker itself;
// 3. writes the code into index.html, and the worker into sw.js.
// So sw.js changes whenever any app file changes.
//
// Only a build runs this, never npm run dev.

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

// 'normal' = the offline worker. 'remove' = the worker that removes offline support.
export type WhichWorker = 'normal' | 'remove'

export const WORKER_FILE = 'sw.js' // the fixed address. Never change it.
const SOURCES: Record<WhichWorker, URL> = {
  normal: new URL('../src/offline/sw.js', import.meta.url),
  remove: new URL('../src/offline/remove-sw.js', import.meta.url),
}
// Saved with the rest, but the app opens without them: the icon, the fonts (it
// falls back to the device's own, D186) and their licences.
const notNeededToOpen = (path: string) => path === 'favicon.svg' || path.endsWith('.woff2') || path.startsWith('licences/')
const VERSION_TAG = /\s*<meta name="app-version" content="[^"]*" \/>/

export interface AppFile {
  path: string
  integrity: string
  needed: boolean
}

// Every published file except the worker. Hidden files (such as macOS's
// .DS_Store) are left out: GitHub doesn't publish them, and one file that
// can't be loaded would stop all the others from being saved.
export function listAppFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((path) => path !== WORKER_FILE && !path.split('/').some((part) => part.startsWith('.')))
    .sort()
}

export function versionCode(folder: string, workerSource: string): string {
  const all = createHash('sha256').update(workerSource)
  for (const path of listAppFiles(folder)) {
    all.update(`\0${path}\0`).update(readFileSync(join(folder, path)))
  }
  return all.digest('hex').slice(0, 8)
}

function replaceOnce(text: string, find: string, put: string): string {
  if (text.split(find).length !== 2) throw new Error(`Expected exactly one ${find}`)
  return text.replace(find, () => put)
}

export function finishBuild(folder: string, which: WhichWorker): { version: string; files: AppFile[] } {
  const source = readFileSync(fileURLToPath(SOURCES[which]), 'utf8')
  const page = join(folder, 'index.html')
  const html = readFileSync(page, 'utf8').replace(VERSION_TAG, '')
  writeFileSync(page, html) // without a version code, so running this twice gives the same one

  const version = versionCode(folder, source)
  writeFileSync(page, replaceOnce(html, '\n  </head>', `\n    <meta name="app-version" content="${version}" />\n  </head>`))

  const files = listAppFiles(folder).map((path) => ({
    path,
    integrity: `sha256-${createHash('sha256').update(readFileSync(join(folder, path))).digest('base64')}`,
    needed: !notNeededToOpen(path),
  }))
  const worker = which === 'remove'
    ? source
    : replaceOnce(replaceOnce(source, '%VERSION%', version), '[/* %FILES% */]', JSON.stringify(files, null, 2))
  writeFileSync(join(folder, WORKER_FILE), worker)
  return { version, files }
}

export function offlineSupport(which: WhichWorker): Plugin {
  let folder = ''
  let failed = false
  return {
    name: 'offline-support',
    apply: 'build',
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir)
    },
    buildEnd(error) {
      failed = error !== undefined
    },
    // The very last step, once Vite has also copied public/.
    closeBundle() {
      if (failed) return
      const { version, files } = finishBuild(folder, which)
      this.info(`offline worker: ${which}, version ${version}, ${files.length} files`)
    },
  }
}
