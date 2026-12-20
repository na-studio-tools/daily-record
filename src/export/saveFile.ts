// Hands a file made on this device to the person, without any network:
// - On a phone: the phone's own share sheet (navigator.share with the file).
//   The person chooses where it goes. "On My iPhone" keeps it on the phone.
// - Where the share sheet can't take files (most laptop browsers): a normal
//   download, from a "blob:" link that points at memory on this device.
// Neither sends anything anywhere by itself.
//
// iPhone note: the share sheet only opens straight after a tap. So the file
// must be ready BEFORE the tap, and saveFile must be called directly from the
// tap, with nothing awaited first.

export type SaveOutcome =
  | 'shared' // the share sheet reported that the file was saved or sent
  | 'cancelled' // the share sheet was closed without saving: not a backup
  | 'downloaded' // laptop: the browser was asked to download it
  | 'failed'

// The parts of navigator used here. Tests pass made-up ones.
export interface Sharer {
  canShare?: (data: { files: File[] }) => boolean
  share?: (data: { files: File[] }) => Promise<void>
}

export type Download = (file: File) => void

export function makeJsonFile(text: string, name: string): File {
  return new File([text], name, { type: 'application/json' })
}

export function makeCsvFile(text: string, name: string): File {
  return new File([text], name, { type: 'text/csv' })
}

export async function saveFile(
  file: File,
  sharer: Sharer = navigator,
  download: Download = downloadInBrowser,
): Promise<SaveOutcome> {
  if (canShareFile(sharer, file)) {
    try {
      await sharer.share!({ files: [file] }) // called before anything is awaited
      return 'shared'
    } catch (error) {
      return (error as { name?: unknown } | null)?.name === 'AbortError' ? 'cancelled' : 'failed'
    }
  }
  try {
    download(file)
    return 'downloaded'
  } catch {
    return 'failed'
  }
}

function canShareFile(sharer: Sharer, file: File): boolean {
  if (typeof sharer.share !== 'function' || typeof sharer.canShare !== 'function') return false
  try {
    return sharer.canShare({ files: [file] })
  } catch {
    return false
  }
}

// Saves the file through the browser's own download, from memory on this device.
function downloadInBrowser(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  // Free the memory once the browser has had time to start the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
