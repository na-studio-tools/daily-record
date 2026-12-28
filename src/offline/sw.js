// The offline worker (D105, D117, D118). It saves the app's own files on the
// device, so the app opens without a connection.
//
// It handles only the files in the list below, from this app's own address.
// It never touches the saved answers (they live in the browser's database,
// which this file never mentions in code), the question file, or anything else.
//
// This is hand-written. The build fills in the two marked values, so this file
// changes whenever any app file changes, and is published as sw.js next to
// index.html. That address must never change. See scripts/offline-build.ts.

const VERSION = '%VERSION%'

// Each file: its path, a fingerprint of its contents, and whether the app
// needs it to open (the icon, the fonts and their licences aren't needed).
const FILES = [/* %FILES% */]

const SAVED_FILES_PREFIX = 'daily-record-files-'
const SAVED_FILES = SAVED_FILES_PREFIX + VERSION

// An address ending in this is never answered by this worker: the browser
// loads it itself. Used once, when a saved file turns out to be missing.
const DIRECT = '?direct'

const HOME = self.registration.scope // the app's own address, ending in "/"
const NEEDED = FILES.filter((file) => file.needed)
const addressOf = (path) => new URL(path, HOME).href

// ----- Saving the files: all of them, or none -----

self.addEventListener('install', (event) => {
  event.waitUntil(saveAllFiles())
})

async function saveAllFiles() {
  // Going back to an earlier version: its files may still be here, in use.
  if (await areSaved(FILES)) return
  const alreadyThere = await caches.has(SAVED_FILES)
  try {
    const saved = await caches.open(SAVED_FILES)
    // addAll saves every file or none. 'reload' skips the browser's normal
    // cache. The fingerprint refuses a file from another version of the app.
    await saved.addAll(
      FILES.map((file) => new Request(addressOf(file.path), { cache: 'reload', integrity: file.integrity })),
    )
  } catch (error) {
    if (!alreadyThere) await caches.delete(SAVED_FILES)
    throw error // this version is not installed; the browser tries again later
  }
}

// undefined = not saved. An error while reading counts as not saved too, so
// that the app can still be loaded from its own address (D119).
async function findSaved(path) {
  try {
    if (!(await caches.has(SAVED_FILES))) return undefined
    const saved = await caches.open(SAVED_FILES)
    return await saved.match(addressOf(path), { ignoreVary: true })
  } catch {
    return undefined
  }
}

async function areSaved(files) {
  const found = await Promise.all(files.map((file) => findSaved(file.path)))
  return found.every((response) => response !== undefined)
}

// ----- Taking over -----

// Runs once this version is in charge: after the app was fully closed, or
// after "Update now". Removes the files of earlier versions, nothing else.
self.addEventListener('activate', (event) => {
  event.waitUntil(tidyUp())
})

async function tidyUp() {
  const names = await caches.keys()
  const old = names.filter((name) => name.startsWith(SAVED_FILES_PREFIX) && name !== SAVED_FILES)
  await Promise.all(old.map((name) => caches.delete(name)))
  // So that a page opened before the first save also waits for later versions.
  await self.clients.claim()
}

self.addEventListener('message', (event) => {
  // The only way a new version takes over while the app is open.
  if (event.data === 'take-over') event.waitUntil(self.skipWaiting())
  // "Ready to open without a connection" on the "Back up and export" page.
  if (event.data === 'are-files-saved') {
    const [reply] = event.ports
    event.waitUntil(areSaved(NEEDED).then((ready) => reply.postMessage(ready)))
  }
})

// ----- Answering from the saved files -----

self.addEventListener('fetch', (event) => {
  const path = listedPath(event.request)
  if (path === null) return // not ours: the browser handles it
  event.respondWith(event.request.mode === 'navigate' ? openApp() : answer(path))
})

// The file a request is for, or null if it isn't one of the saved files.
function listedPath(request) {
  if (request.method !== 'GET') return null
  const url = new URL(request.url)
  const home = new URL(HOME)
  if (url.origin !== home.origin || !url.pathname.startsWith(home.pathname)) return null
  if (url.search === DIRECT) return null
  const path = url.pathname.slice(home.pathname.length)
  if (request.mode === 'navigate') return path === '' || path === 'index.html' ? 'index.html' : null
  return url.search === '' && FILES.some((file) => file.path === path) ? path : null
}

async function answer(path) {
  return (await findSaved(path)) ?? Response.redirect(addressOf(path) + DIRECT)
}

// Opening the app. If a needed file has gone missing or can't be read, this
// worker removes itself and sends the browser to load the app directly, once.
// That address is never answered here, so this can't loop, even if the
// browser is slow to let go of this worker.
async function openApp() {
  if (await areSaved(NEEDED)) return answer('index.html')
  await removeItself()
  return Response.redirect(HOME + DIRECT)
}

// Never fails, and never holds up opening the app for more than a second.
async function removeItself() {
  const tooSlow = new Promise((resolve) => setTimeout(resolve, 1000))
  try {
    await Promise.race([self.registration.unregister(), tooSlow])
  } catch {
    // Still in place: it tries again the next time the app is opened.
  }
}
