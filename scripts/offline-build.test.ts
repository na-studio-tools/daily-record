// D105 rule 2 and D118: the build step that makes the offline worker.

import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scanBuilt } from './check-no-network.mjs'
import { finishBuild, listAppFiles } from './offline-build.ts'

const project = fileURLToPath(new URL('..', import.meta.url))
let temp: string
let built: string // a real build of the app, made the same way as the published one

beforeAll(() => {
  temp = mkdtempSync(join(tmpdir(), 'offline-build-'))
  built = join(temp, 'dist')
  // Without the test runner's own settings, so this is a normal published build.
  const env = { ...process.env, NODE_ENV: 'production' }
  execFileSync(process.execPath, [join(project, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', built], {
    cwd: project, env, stdio: 'pipe',
  })
}, 60_000)
afterAll(() => rmSync(temp, { recursive: true, force: true }))

const copy = (name: string) => {
  const folder = join(temp, name)
  cpSync(built, folder, { recursive: true })
  return folder
}
const workerIn = (folder: string) => readFileSync(join(folder, 'sw.js'), 'utf8')

describe('a normal build', () => {
  it('holds exactly one worker: the offline one, never the remove one (D118)', () => {
    const all = readdirSync(built, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    const workers = all.filter((entry) => {
      const text = readFileSync(join(entry.parentPath, entry.name), 'utf8')
      return /addEventListener\(\s*['"`](install|activate)['"`]/.test(text)
    })
    expect(workers.map((entry) => join(entry.parentPath, entry.name))).toEqual([join(built, 'sw.js')])
    const everything = all.map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')).join('\n')
    expect(workerIn(built)).toContain('take-over')
    expect(everything).not.toMatch(/removeOfflineSupport|remove-sw/)
  })

  it('lists every published file, with nothing left to fill in', () => {
    const files = listAppFiles(built)
    expect(files).toContain('index.html')
    expect(files).toContain('favicon.svg')
    expect(files.filter((path) => /^assets\/.*\.(js|css)$/.test(path))).toHaveLength(2)
    for (const path of files) expect(workerIn(built)).toContain(`"path": "${path}"`)
    expect(workerIn(built)).not.toMatch(/%VERSION%|%FILES%/)
  })

  it('holds both fonts and their licences, saved for offline use but not needed to open (D186)', () => {
    const files: { path: string; needed: boolean }[] = JSON.parse(workerIn(built).match(/const FILES = (\[[\s\S]*?\n\])/)![1])
    const optional = files.filter((file) => !file.needed).map((file) => file.path)
    expect(optional).toEqual([
      expect.stringMatching(/^assets\/literata-latin-600-normal-[\w-]+\.woff2$/),
      expect.stringMatching(/^assets\/nanum-pen-script-latin-400-normal-[\w-]+\.woff2$/),
      'favicon.svg',
      'licences/OFL-Literata.txt',
      'licences/OFL-NanumPenScript.txt',
    ])
    // Everything else is needed: the page, its code and its styles.
    expect(files.filter((file) => file.needed).map((file) => file.path.replace(/-[\w-]+\./, '.')).sort()).toEqual([
      'assets/index.css', 'assets/index.js', 'index.html',
    ])
  })

  it('shows the same version code in index.html and the worker', () => {
    const inPage = readFileSync(join(built, 'index.html'), 'utf8').match(/name="app-version" content="([0-9a-f]{8})"/)?.[1]
    expect(inPage).toBeDefined()
    expect(workerIn(built)).toContain(`const VERSION = '${inPage}'`)
  })

  it('passes the network scan, and has no web app manifest', () => {
    expect(scanBuilt(temp)).toEqual([])
    expect(readFileSync(join(built, 'index.html'), 'utf8')).not.toContain('manifest')
  })
})

describe('the worker changes when any app file changes', () => {
  it('stays the same when nothing changed', () => {
    const folder = copy('same')
    finishBuild(folder, 'normal')
    expect(workerIn(folder)).toBe(workerIn(built))
  })

  it('changes for every single file, and for a new one', () => {
    listAppFiles(built).forEach((path, index) => {
      const folder = copy(`changed-${index}`)
      writeFileSync(join(folder, path), `${readFileSync(join(folder, path), 'utf8')}\n<!-- -->`)
      const { version } = finishBuild(folder, 'normal')
      expect(workerIn(folder), path).not.toBe(workerIn(built))
      expect(workerIn(built), path).not.toContain(version)
    })
    const folder = copy('added')
    mkdirSync(join(folder, 'more'))
    writeFileSync(join(folder, 'more/new.txt'), 'new')
    finishBuild(folder, 'normal')
    expect(workerIn(folder)).toContain('more/new.txt')
  })

  it('leaves out hidden files, which GitHub does not publish', () => {
    const folder = copy('hidden')
    writeFileSync(join(folder, '.DS_Store'), 'x')
    writeFileSync(join(folder, 'assets/.hidden'), 'x')
    finishBuild(folder, 'normal')
    expect(workerIn(folder)).toBe(workerIn(built))
  })
})

describe('the "remove offline support" worker', () => {
  it('is not published: vite.config.ts says normal', () => {
    expect(readFileSync(join(project, 'vite.config.ts'), 'utf8')).toMatch(/^const OFFLINE_WORKER: WhichWorker = 'normal'$/m)
  })

  it('takes the place of the offline worker at the same address when chosen', () => {
    const folder = copy('remove')
    finishBuild(folder, 'remove')
    expect(workerIn(folder)).toBe(readFileSync(join(project, 'src/offline/remove-sw.js'), 'utf8'))
    expect(readdirSync(folder).filter((name) => name.endsWith('.js'))).toEqual(['sw.js'])
  })
})
