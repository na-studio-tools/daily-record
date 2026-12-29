// The button on "Daily reminder" (D226, D228, D229, D236): "Add to my calendar", on an
// iPhone or iPad only. The offline worker (offline/sw.js) makes the calendar file, on the
// device. This file decides whether the button shows, and what a tap does.
//
// Nothing here is stored, and the app never says that a reminder is set: the phone
// doesn't tell it.

// THE ONE SWITCH (D236). If the button fails on a phone, change true to false: then every
// device gets only the steps for doing it by hand. See "Daily reminder" in CLAUDE.md.
export const BUTTON_IS_ON: boolean = true

export const NO_TIME = 'Choose a time first.'
export const NOT_ADDED = 'Nothing was added. You can use the steps below instead.'
export const FIRST_TIME = '20:00'

// The file's fixed address, in the app's own folder. The worker answers it.
export const REMINDER_ADDRESS = './daily-check-in.ics'

// After the address was opened, taps wait this long, unless the person comes back sooner.
export const OPENING_MS = 2000
// After a message appeared, so a double tap doesn't make screen readers say it twice.
export const MESSAGE_MS = 400

// An iPad can say it's a Mac, but no Mac has a touch screen.
export function isIPhoneOrIPad(device: { userAgent: string; maxTouchPoints: number }): boolean {
  return /iPhone|iPad|iPod/.test(device.userAgent) || (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1)
}

// Does the page get the button? false = no, known at once. Otherwise the worker is asked.
export function offerButton(
  device: { userAgent: string; maxTouchPoints: number },
  canMakeFile: () => Promise<boolean>,
  isOn = BUTTON_IS_ON,
): Promise<boolean> | false {
  return isOn && isIPhoneOrIPad(device) && canMakeFile().catch(() => false)
}

const two = (n: number) => String(n).padStart(2, '0')

// The address for a time such as "20:00", or null if it isn't a real time. It starts
// today if the time is still to come, otherwise tomorrow, by the phone's own date and
// clock (not the 03:00 rule). Tomorrow is the next calendar day, at noon so that a
// clock change can't matter.
export function reminderAddress(time: string, now: Date): string | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const isStillToCome = time > `${two(now.getHours())}:${two(now.getMinutes())}`
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (isStillToCome ? 0 : 1), 12)
  const day = `${start.getFullYear()}${two(start.getMonth() + 1)}${two(start.getDate())}`
  return `${REMINDER_ADDRESS}?time=${time.replace(':', '')}&start=${day}`
}

export interface Adding {
  tap(time: string): Promise<void>
  cameBack(): void // the person is back on the page: the button works again
  close(): void // the page was left: a tap still waiting does nothing
}

export function createAdding({ savesDone, canMakeFile, open, show, now = () => new Date(), clock = () => performance.now() }: {
  savesDone: () => Promise<unknown>
  canMakeFile: () => Promise<boolean>
  open: (address: string) => void
  show: (message: string | null) => void
  now?: () => Date
  clock?: () => number
}): Adding {
  let isBusy = false
  let isClosed = false
  let waitUntil = Number.NEGATIVE_INFINITY
  const say = (message: string) => {
    waitUntil = clock() + MESSAGE_MS
    show(message)
  }
  return {
    async tap(time) {
      if (isBusy || clock() < waitUntil) return
      show(null)
      const address = reminderAddress(time, now())
      if (address === null) return say(NO_TIME)
      isBusy = true
      // Leaving a page can cancel a save that is halfway through.
      await savesDone()
      // Asked again just before leaving: without the worker, the address would go to the host.
      const canMake = await canMakeFile().catch(() => false)
      isBusy = false
      if (isClosed) return
      if (!canMake) return say(NOT_ADDED)
      waitUntil = clock() + OPENING_MS
      open(address)
    },
    cameBack() {
      waitUntil = Number.NEGATIVE_INFINITY
    },
    close() {
      isClosed = true
    },
  }
}
