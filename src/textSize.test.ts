import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { baseFor, followPhoneTextSize, LARGEST_BASE, NORMAL_BASE, onTextSizeChange, setPageBase, SMALLEST_BASE } from './textSize.ts'

const page = { style: { fontSize: '' } }

describe('the size the phone asks for (D260, D262)', () => {
  const rounded = (asked: number) => Math.round(baseFor(asked) * 10) / 10
  it('17 is normal, and the others go in step with it', () => {
    expect(baseFor(17)).toBe(18)
    expect([14, 15, 16].map(rounded)).toEqual([14.8, 15.9, 16.9])
    expect([19, 21, 23, 28, 33].map(rounded)).toEqual([20.1, 22.2, 24.4, 29.6, 34.9])
  })
  it('never more than twice, or less than 14/17', () => {
    expect([40, 47, 53, 500].map(baseFor)).toEqual([36, 36, 36, 36])
    expect([13, 9, 1].map(baseFor)).toEqual([SMALLEST_BASE, SMALLEST_BASE, SMALLEST_BASE])
  })
  it('anything that is not a size gives the normal one', () => {
    for (const asked of [NaN, 0, -17, Infinity, -Infinity, parseFloat(''), parseFloat('medium')]) expect(baseFor(asked), String(asked)).toBe(18)
  })
})

describe('following the phone', () => {
  const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 }
  const MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }
  const root = { style: { fontSize: '' } }
  const box = { className: '', style: { font: '' }, setAttribute: vi.fn() }
  const heard = new Map<string, () => void>()
  const append = vi.fn()
  let asked = '17px'
  let observed = () => {}
  let visibilityState = 'visible'

  beforeEach(() => {
    asked = '17px'
    visibilityState = 'visible'
    box.style.font = ''
    root.style.fontSize = ''
    append.mockClear()
    heard.clear()
    const addEventListener = (name: string, run: () => void) => heard.set(name, run)
    vi.stubGlobal('window', { addEventListener })
    vi.stubGlobal('document', { documentElement: root, body: { append }, createElement: () => box, addEventListener, get visibilityState() { return visibilityState } })
    vi.stubGlobal('getComputedStyle', () => ({ fontSize: asked }))
    vi.stubGlobal('ResizeObserver', class { constructor(run: () => void) { observed = run } observe() {} })
  })
  afterEach(() => {
    setPageBase(NORMAL_BASE, root)
    vi.unstubAllGlobals()
  })

  // Each says that the switch is on, so these pass when FOLLOWS_PHONE is turned off too.
  it('reads the size at once, so that no screen shows in another size first', () => {
    asked = '23px'
    followPhoneTextSize(IPHONE, true)
    expect(parseFloat(root.style.fontSize)).toBeCloseTo(24.35, 2)
    expect(box.style.font).toBe('-apple-system-body')
    expect(box.setAttribute).toHaveBeenCalledWith('aria-hidden', 'true')
    expect(append).toHaveBeenCalledExactlyOnceWith(box)
  })
  it('follows it while the app is open, on coming back, and when the page is shown again', () => {
    followPhoneTextSize(IPHONE, true)
    expect(root.style.fontSize).toBe('') // the normal size: nothing to set
    const after = (size: string, happens: () => void) => { asked = size; happens(); return Math.round(parseFloat(root.style.fontSize) * 10) / 10 }
    expect(after('28px', observed)).toBe(29.6)
    expect(after('14px', heard.get('visibilitychange')!)).toBe(14.8)
    expect(after('53px', heard.get('pageshow')!)).toBe(36)
    visibilityState = 'hidden'
    expect(after('17px', heard.get('visibilitychange')!)).toBe(36) // not while it is out of sight
  })
  it('does nothing on a Mac or another phone, or once it is switched off', () => {
    asked = '13px'
    followPhoneTextSize(MAC, true)
    followPhoneTextSize({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', maxTouchPoints: 5 }, true)
    followPhoneTextSize(IPHONE, false)
    expect(append).not.toHaveBeenCalled()
    expect(root.style.fontSize).toBe('')
  })
  it('an iPad that says it is a Mac is followed too', () => {
    asked = '21px'
    followPhoneTextSize({ ...MAC, maxTouchPoints: 5 }, true)
    expect(parseFloat(root.style.fontSize)).toBeCloseTo(22.24, 2)
  })
  it('a browser that does not know the phone\'s text size keeps the normal one', () => {
    asked = '40px'
    vi.stubGlobal('document', { ...document, documentElement: root, body: { append }, addEventListener: () => {}, createElement: () => ({ ...box, style: { set font(_: string) {}, get font() { return '' } } }) })
    followPhoneTextSize(IPHONE, true)
    expect(root.style.fontSize).toBe('')
  })
})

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
