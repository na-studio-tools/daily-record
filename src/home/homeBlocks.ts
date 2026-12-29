// "What's on Home" (D196, D197): which blocks Home shows below the greeting, and in
// what order. Pure functions. It is changed on the Customise page (CustomisePage.tsx)
// and kept in one entry of the settings store (storage/settings.ts).

export type HomeBlock = 'calendar' | 'lastSevenDays' | 'lastBackup'
export type Direction = 'up' | 'down'

// Every block once, from the top of Home down. This is also what is stored.
export type HomeLayout = readonly { block: HomeBlock; shown: boolean }[]

// One change, whatever the rest of the layout is by then.
export type LayoutChange = { block: HomeBlock } & ({ shown: boolean } | { move: Direction })

// The normal order. To add a block, add it here and to HomePage.tsx, and decide
// what an older entry, which doesn't name it, should become (see readLayout).
const BLOCKS: readonly HomeBlock[] = ['calendar', 'lastSevenDays', 'lastBackup']
export const NORMAL_LAYOUT: HomeLayout = BLOCKS.map((block) => ({ block, shown: true }))
export const BLOCK_NAMES: Record<HomeBlock, string> = {
  calendar: 'Calendar',
  lastSevenDays: 'Last 7 days',
  lastBackup: 'Last backup',
}

// The stored entry, whatever it holds. Never fails. If it is missing or damaged, or
// names anything but these blocks once each, the order is the normal one. A block is
// hidden only if the entry clearly says so.
export function readLayout(stored: unknown): HomeLayout {
  const entries = entriesOf(stored)
  const named = (block: HomeBlock) => entries.filter((entry) => entry.block === block)
  const order = wholeLayout(stored)?.map((entry) => entry.block) ?? BLOCKS
  return order.map((block) => ({ block, shown: !(named(block).length === 1 && named(block)[0].shown === false) }))
}

// The same for a backup (D255): the entry if it names exactly these blocks, or null. Then
// a backup leaves it out, and a restore leaves the phone's own choice alone.
export function wholeLayout(stored: unknown): HomeLayout | null {
  const entries = entriesOf(stored)
  const isWhole = entries.length === BLOCKS.length && entries.every((entry) => typeof entry.shown === 'boolean')
    && BLOCKS.every((block) => entries.filter((entry) => entry.block === block).length === 1)
  return isWhole ? entries.map(({ block, shown }) => ({ block: block as HomeBlock, shown: shown as boolean })) : null
}

function entriesOf(stored: unknown): { block?: unknown; shown?: unknown }[] {
  return Array.isArray(stored) ? stored.map((entry) => entry ?? {}) : []
}

export function canMove(layout: HomeLayout, block: HomeBlock, direction: Direction): boolean {
  return layout.at(direction === 'up' ? 0 : -1)?.block !== block
}

export function changeLayout(layout: HomeLayout, change: LayoutChange): HomeLayout {
  const { block } = change
  if ('shown' in change) return layout.map((row) => (row.block === block ? { block, shown: change.shown } : row))
  if (!canMove(layout, block, change.move)) return layout
  const from = layout.findIndex((row) => row.block === block)
  const to = change.move === 'up' ? from - 1 : from + 1
  const next = [...layout]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

// What screen readers hear once a change is saved.
export function changeWords(saved: HomeLayout, change: LayoutChange): string {
  const name = BLOCK_NAMES[change.block]
  if ('shown' in change) return `${name} ${change.shown ? 'shown' : 'hidden'}`
  return `${name} moved ${change.move}, ${saved.findIndex((row) => row.block === change.block) + 1} of ${saved.length}`
}

// The rows on Home, from the top down. isReady: does the block have something to show
// today? ("Last 7 days" doesn't after a gap.) "Last 7 days" and "Last backup" share
// a row if nothing that shows is between them. Otherwise each block has its own.
export function homeRows(layout: HomeLayout, isReady: (block: HomeBlock) => boolean): HomeBlock[][] {
  const rows: HomeBlock[][] = []
  for (const { block, shown } of layout) {
    if (!shown || !isReady(block)) continue
    const above = rows.at(-1)
    if (above && block !== 'calendar' && above[0] !== 'calendar') above.push(block)
    else rows.push([block])
  }
  return rows
}
