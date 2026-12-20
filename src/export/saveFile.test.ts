// Tests for handing a file to the share sheet or a download. They use
// made-up stand-ins for the phone's share sheet and the browser's download,
// so nothing real is opened. All data here is made up.

import { describe, expect, it, vi } from 'vitest'
import { makeJsonFile, saveFile, type Sharer } from './saveFile.ts'

const file = () => makeJsonFile('{"made":"up"}', 'daily-record-backup-2026-12-20.json')

function sharer(share: () => Promise<void>, canShare = true): Sharer & { share: ReturnType<typeof vi.fn> } {
  return { canShare: vi.fn(() => canShare), share: vi.fn(share) }
}

describe('saveFile', () => {
  it('makes a JSON file with the given name', async () => {
    const f = file()
    expect(f.name).toBe('daily-record-backup-2026-12-20.json')
    expect(f.type).toBe('application/json')
    expect(await f.text()).toBe('{"made":"up"}')
  })

  it("uses the phone's share sheet when it can take files, and counts a save as 'shared'", async () => {
    const s = sharer(async () => {})
    const download = vi.fn()
    const f = file()
    expect(await saveFile(f, s, download)).toBe('shared')
    expect(s.share).toHaveBeenCalledWith({ files: [f] })
    expect(download).not.toHaveBeenCalled()
  })

  it("counts closing the share sheet as 'cancelled', not as a backup", async () => {
    const cancelled = Object.assign(new Error('closed'), { name: 'AbortError' })
    expect(await saveFile(file(), sharer(async () => { throw cancelled }), vi.fn())).toBe('cancelled')
  })

  it("reports any other share sheet problem as 'failed'", async () => {
    const refused = Object.assign(new Error('no'), { name: 'NotAllowedError' })
    expect(await saveFile(file(), sharer(async () => { throw refused }), vi.fn())).toBe('failed')
  })

  it('opens the share sheet straight away, before waiting for anything (iPhone needs this)', () => {
    const s = sharer(() => new Promise(() => {})) // never finishes
    void saveFile(file(), s, vi.fn())
    expect(s.share).toHaveBeenCalledTimes(1) // already called, without awaiting
  })

  it("falls back to a download where the share sheet can't take files (laptop)", async () => {
    const download = vi.fn()
    const f = file()
    expect(await saveFile(f, sharer(async () => {}, false), download)).toBe('downloaded')
    expect(download).toHaveBeenCalledWith(f)
  })

  it('falls back to a download where there is no share sheet at all', async () => {
    const download = vi.fn()
    expect(await saveFile(file(), {}, download)).toBe('downloaded')
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('falls back to a download if asking the share sheet throws', async () => {
    const s: Sharer = { canShare: () => { throw new Error('no') }, share: vi.fn() }
    expect(await saveFile(file(), s, vi.fn())).toBe('downloaded')
  })

  it("reports a failed download as 'failed'", async () => {
    expect(await saveFile(file(), {}, () => { throw new Error('no') })).toBe('failed')
  })
})
