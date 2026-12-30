import { afterEach, describe, expect, it, vi } from 'vitest'
import { LARGEST_BASE, NORMAL_BASE, onTextSizeChange, setPageBase, SMALLEST_BASE } from './textSize.ts'

const page = { style: { fontSize: '' } }

describe('setting the page\'s base size (D260, D262)', () => {
  afterEach(() => setPageBase(NORMAL_BASE, page))

  it('goes from 14/17 of the normal size to twice', () => {
    expect(NORMAL_BASE).toBe(18)
    expect(SMALLEST_BASE).toBeCloseTo(14.82, 2)
    expect(LARGEST_BASE).toBe(36)
  })

  it('tells whoever has measured the screen, after the size has changed, and only if it has', () => {
    const seen: string[] = []
    const stop = onTextSizeChange(() => seen.push(page.style.fontSize))
    setPageBase(18, page)
    expect(seen).toEqual([])
    setPageBase(24, page)
    setPageBase(24, page)
    setPageBase(18, page)
    expect(seen).toEqual(['24px', '18px'])
    stop()
    setPageBase(30, page)
    expect(seen).toHaveLength(2)
  })

  it('one that stops while the others are told is no trouble', () => {
    const after = vi.fn()
    const stopFirst = onTextSizeChange(() => stopFirst())
    const stopAfter = onTextSizeChange(after)
    setPageBase(20, page)
    expect(after).toHaveBeenCalledTimes(1)
    stopAfter()
  })
})
