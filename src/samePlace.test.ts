// "Back" returns to the same place on the page (D263). There is no real page here: a small
// stand-in with only what the code uses. It was also tried in a browser.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSamePlace, whatIsOnIt } from './samePlace.ts'

interface Item { kind: string; hidden?: boolean; inside: (Item | string)[] }
const item = (kind: string, ...inside: (Item | string)[]): Item => ({ kind, inside })
const asElement = ({ kind, hidden, inside }: Item): Element => ({
  nodeType: 1,
  hasAttribute: () => hidden === true,
  matches: (selector: string) => selector.split(', ').includes(kind),
  childNodes: inside.map((one) => (typeof one === 'string' ? { nodeType: 3, textContent: one } : asElement(one))),
}) as unknown as Element

const home = (...blocks: string[]) => item('main', item('header', 'Get help now'), item('section', ...blocks.map((words) => item('div', words))))
const loading = item('main', item('header', 'Get help now'), item('p', 'Loading…'))
const help = item('main', item('header'), item('section', 'Get help now'))

describe('what is on the page', () => {
  const of = (page: Item) => whatIsOnIt(asElement(page))
  it('changes when a block comes, goes, moves or says something else', () => {
    const pages = [home('Calendar', 'Last 7 days'), home('Calendar'), home('Last 7 days', 'Calendar'), home('Calendar', 'Last 7 days', 'A reminder'), home('Calendar', 'Last 8 days')]
    expect(new Set(pages.map(of)).size).toBe(pages.length)
  })
  it('leaves out what may change while nothing moves, what is hidden, and what floats', () => {
    const section = (...more: Item[]) => of(item('main', item('section', 'Question', ...more)))
    const plain = section().slice(0, -2)
    for (const kind of ['.calendar-foot', '.answer-state', '.note-state', '.visually-hidden', 'header', 'dialog', '.bottom-bar', '.test-banner']) {
      expect(section(item(kind, 'anything')).slice(0, -2), kind).toBe(plain)
    }
    expect(section({ kind: 'div', hidden: true, inside: ['a check-in underneath'] }).slice(0, -2)).toBe(plain)
  })
})

describe('going back to the same place', () => {
  let page = home()
  let changed: (() => void) | null = null
  const heard = new Map<string, () => void>()
  const scrollTo = vi.fn()
  const went = vi.fn()
  const show = (next: Item) => { page = next; changed?.() }

  beforeEach(() => {
    vi.useFakeTimers()
    changed = null
    heard.clear()
    scrollTo.mockClear()
    went.mockClear()
    const window = {
      scrollY: 420, scrollTo,
      setTimeout: (run: () => void, ms: number) => setTimeout(run, ms), clearTimeout: (id: number) => clearTimeout(id),
      addEventListener: (name: string, run: () => void) => heard.set(name, run), removeEventListener: (name: string) => heard.delete(name),
    }
    vi.stubGlobal('window', window)
    vi.stubGlobal('document', { querySelector: () => asElement(page) })
    vi.stubGlobal('MutationObserver', class {
      run: () => void
      constructor(run: () => void) { this.run = run }
      observe() { changed = this.run }
      disconnect() { changed = null }
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  const leaveHome = () => {
    page = home('Calendar', 'Last 7 days')
    const place = createSamePlace(went)
    place.keep('help', place.here())
    page = help
    return place
  }

  it('waits until the page is drawn again, then goes there once', () => {
    leaveHome().goBackTo('help')
    show(loading)
    expect(scrollTo).not.toHaveBeenCalled()
    show(home('Calendar', 'Last 7 days'))
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 420)
    expect(went).toHaveBeenCalledTimes(1)
    expect(changed).toBeNull()
    expect(heard.size).toBe(0)
  })
  it('stays at the top if something on the page has changed', () => {
    leaveHome().goBackTo('help')
    show(home('Calendar'))
    vi.advanceTimersByTime(1000)
    show(home('Calendar', 'Last 7 days')) // too late: it would move under a finger
    expect(scrollTo).not.toHaveBeenCalled()
  })
  it('stays where the person is once they do anything', () => {
    for (const sign of ['pointerdown', 'wheel', 'keydown']) {
      leaveHome().goBackTo('help')
      heard.get(sign)!()
      show(home('Calendar', 'Last 7 days'))
      expect(scrollTo, sign).not.toHaveBeenCalled()
    }
  })
  it('not after a new day, a restore or another question file, and never twice', () => {
    const place = leaveHome()
    place.forgetAll()
    place.goBackTo('help')
    show(home('Calendar', 'Last 7 days'))
    expect(scrollTo).not.toHaveBeenCalled()
    const other = leaveHome()
    other.goBackTo('help')
    show(home('Calendar', 'Last 7 days'))
    other.goBackTo('help')
    show(home('Calendar', 'Last 7 days'))
    expect(scrollTo).toHaveBeenCalledTimes(1)
  })
  it('"Get help now" and a page from the menu each have their own place', () => {
    const place = leaveHome()
    place.keep('underneath', { down: 90, page: whatIsOnIt(asElement(home('Calendar'))) })
    place.goBackTo('help')
    show(home('Calendar', 'Last 7 days'))
    place.goBackTo('underneath')
    show(home('Calendar'))
    expect(scrollTo.mock.calls).toEqual([[0, 420], [0, 90]])
  })
})
