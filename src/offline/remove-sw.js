// The "remove offline support" worker (D105 rule 9). KEPT READY, NOT PUBLISHED.
//
// To use it, change the marked word in vite.config.ts from 'normal' to
// 'remove' and publish. It then takes the place of the offline worker at the
// same address (sw.js), and on each device it:
// 1. takes over straight away;
// 2. deletes only this app's saved files, never the answers;
// 3. removes itself;
// 4. reloads open pages, but only if there were saved files to delete.
//
// The app asks for sw.js again after every reload, so this runs again each
// time. Step 4's "only if" is what stops that from looping forever.
//
// Never fix a stuck phone by deleting the Home Screen app or clearing website
// data instead: that can erase the answers.

const SAVED_FILES_PREFIX = 'daily-record-files-'
const TIME_TO_ANSWER_MS = 4000

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(removeOfflineSupport())
})

async function removeOfflineSupport() {
  const names = (await caches.keys()).filter((name) => name.startsWith(SAVED_FILES_PREFIX))
  const deleted = await Promise.all(names.map((name) => caches.delete(name)))
  await self.registration.unregister()
  if (!deleted.includes(true)) return // nothing was removed, so no reload

  // Ask each open page to finish saving and reload itself. A page that answers
  // is left alone, so nothing cuts its saves or its message short (D119).
  const unanswered = new Set()
  for (const page of await openPages()) {
    const { port1, port2 } = new MessageChannel()
    unanswered.add(page.id)
    port1.onmessage = () => unanswered.delete(page.id)
    page.postMessage('offline-support-removed', [port2])
  }
  await new Promise((resolve) => setTimeout(resolve, TIME_TO_ANSWER_MS))

  // A page that never answered is stuck or broken: reload it from outside.
  for (const page of await openPages()) {
    if (unanswered.has(page.id)) page.navigate(page.url).catch(() => {})
  }
  // While that page was open, a reloaded one may have registered this worker
  // again without it starting afresh. So it removes itself once more.
  await self.registration.unregister()
}

async function openPages() {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return pages.filter((page) => page.url.startsWith(self.registration.scope))
}
