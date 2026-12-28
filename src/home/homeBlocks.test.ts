// "What's on Home" (D196, D197): the order, what is hidden, which blocks share a row,
// and a missing or damaged entry.

import { describe, expect, it } from 'vitest'
import { canMove, changeLayout, changeWords, homeRows, NORMAL_LAYOUT, readLayout, type HomeBlock, type HomeLayout } from './homeBlocks.ts'

const layout = (order: string, hidden = ''): HomeLayout =>
  order.split(' ').map((block) => ({ block: block as HomeBlock, shown: !hidden.split(' ').includes(block) }))
const NORMAL = 'calendar lastSevenDays lastBackup'
const all = () => true

describe('the normal layout', () => {
  it('is Calendar, Last 7 days, Last backup, all shown', () => {
    expect(NORMAL_LAYOUT).toEqual(layout(NORMAL))
  })
})

describe('one change', () => {
  it('hides or shows one block, and leaves the order and the others alone', () => {
    const hidden = changeLayout(NORMAL_LAYOUT, { block: 'lastSevenDays', shown: false })
    expect(hidden).toEqual(layout(NORMAL, 'lastSevenDays'))
    expect(changeLayout(hidden, { block: 'lastSevenDays', shown: true })).toEqual(NORMAL_LAYOUT)
    expect(NORMAL_LAYOUT).toEqual(layout(NORMAL)) // the original isn't changed
  })

  it('moves a block one place, hidden or not', () => {
    expect(changeLayout(NORMAL_LAYOUT, { block: 'calendar', move: 'down' })).toEqual(layout('lastSevenDays calendar lastBackup'))
    expect(changeLayout(layout(NORMAL, 'lastBackup'), { block: 'lastBackup', move: 'up' })).toEqual(layout('calendar lastBackup lastSevenDays', 'lastBackup'))
  })

  it('at the top or the bottom, moving further does nothing', () => {
    expect(changeLayout(NORMAL_LAYOUT, { block: 'calendar', move: 'up' })).toEqual(NORMAL_LAYOUT)
    expect(changeLayout(NORMAL_LAYOUT, { block: 'lastBackup', move: 'down' })).toEqual(NORMAL_LAYOUT)
    const can = (direction: 'up' | 'down') => NORMAL_LAYOUT.map(({ block }) => canMove(NORMAL_LAYOUT, block, direction))
    expect(can('up')).toEqual([false, true, true])
    expect(can('down')).toEqual([true, true, false])
  })

  it('is told to screen readers with the block and its new place', () => {
    const moved = changeLayout(NORMAL_LAYOUT, { block: 'calendar', move: 'down' })
    expect(changeWords(moved, { block: 'calendar', move: 'down' })).toBe('Calendar moved down, 2 of 3')
    expect(changeWords(NORMAL_LAYOUT, { block: 'lastSevenDays', move: 'up' })).toBe('Last 7 days moved up, 2 of 3')
    expect(changeWords(NORMAL_LAYOUT, { block: 'calendar', shown: false })).toBe('Calendar hidden')
    expect(changeWords(NORMAL_LAYOUT, { block: 'lastBackup', shown: true })).toBe('Last backup shown')
  })
})

describe('reading the stored entry', () => {
  it('a good one comes back exactly, in every order, with anything hidden', () => {
    for (const order of [NORMAL, 'lastBackup calendar lastSevenDays', 'lastSevenDays lastBackup calendar']) {
      for (const hidden of ['', 'calendar', NORMAL]) expect(readLayout(layout(order, hidden))).toEqual(layout(order, hidden))
    }
  })

  it.each([
    ['missing', undefined], ['null', null], ['a word', 'calendar'], ['a number', 3], ['an object', { calendar: false }],
    ['an empty list', []], ['a list of nothing', [null, undefined, 7]], ['lists in a list', [[], [], []]],
  ])('%s: the normal order, all shown', (_, stored) => {
    expect(readLayout(stored)).toEqual(NORMAL_LAYOUT)
  })

  it('names an unknown block: the normal order, but what was hidden stays hidden', () => {
    const swapped = [...layout('lastBackup calendar lastSevenDays', 'calendar')]
    expect(readLayout([...swapped, { block: 'notes', shown: true }])).toEqual(layout(NORMAL, 'calendar'))
    expect(readLayout([swapped[0], swapped[1], { block: 'notes', shown: false }])).toEqual(layout(NORMAL, 'calendar'))
  })

  it('leaves a block out: the normal order, and that block shows', () => {
    expect(readLayout(layout('lastBackup calendar', 'lastBackup'))).toEqual(layout(NORMAL, 'lastBackup'))
  })

  it('hides a block only if the entry clearly says so', () => {
    const odd = [{ block: 'lastBackup', shown: 'no' }, { block: 'calendar', shown: 0 }, { block: 'lastSevenDays' }]
    expect(readLayout(odd)).toEqual(NORMAL_LAYOUT)
    const twice = [{ block: 'calendar', shown: false }, { block: 'calendar', shown: true }, { block: 'lastBackup', shown: false }]
    expect(readLayout(twice)).toEqual(layout(NORMAL, 'lastBackup'))
  })
})

describe('the rows on Home', () => {
  const rows = (order: string, hidden = '', isReady: (block: HomeBlock) => boolean = all) =>
    homeRows(layout(order, hidden), isReady).map((row) => row.join('+'))

  it('every order: the two small blocks share a row only when they are next to each other', () => {
    expect(rows(NORMAL)).toEqual(['calendar', 'lastSevenDays+lastBackup'])
    expect(rows('calendar lastBackup lastSevenDays')).toEqual(['calendar', 'lastBackup+lastSevenDays'])
    expect(rows('lastSevenDays lastBackup calendar')).toEqual(['lastSevenDays+lastBackup', 'calendar'])
    expect(rows('lastBackup lastSevenDays calendar')).toEqual(['lastBackup+lastSevenDays', 'calendar'])
    expect(rows('lastSevenDays calendar lastBackup')).toEqual(['lastSevenDays', 'calendar', 'lastBackup'])
    expect(rows('lastBackup calendar lastSevenDays')).toEqual(['lastBackup', 'calendar', 'lastSevenDays'])
  })

  it('leaves out what is hidden; with the calendar gone from between them, they share a row', () => {
    expect(rows(NORMAL, 'lastBackup')).toEqual(['calendar', 'lastSevenDays'])
    expect(rows('lastSevenDays calendar lastBackup', 'calendar')).toEqual(['lastSevenDays+lastBackup'])
    expect(rows(NORMAL, NORMAL)).toEqual([])
  })

  it('a block with nothing to show today counts as not showing, such as after a gap', () => {
    expect(rows(NORMAL, '', (block) => block !== 'lastSevenDays')).toEqual(['calendar', 'lastBackup'])
    expect(rows(NORMAL, '', (block) => block === 'calendar')).toEqual(['calendar'])
  })
})
