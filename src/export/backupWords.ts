// What "Back up and export" says about one backup (D255). Pure functions, so that the exact
// words can be tested. The rest of the page's words are in BackupPage.tsx.

import { dayHeading } from '../checkin/day.ts'
import type { Backup, BackupSummary } from './backup.ts'

export const days = (n: number) => (n === 1 ? '1 day' : `${n} days`)
const notes = (n: number) => (n === 1 ? '1 note' : `${n} notes`)

export function range({ firstDate, lastDate }: Pick<BackupSummary, 'firstDate' | 'lastDate'>): string {
  if (!firstDate || !lastDate) return ''
  if (firstDate === lastDate) return ` (${dayHeading(firstDate)})`
  return ` (${dayHeading(firstDate)} to ${dayHeading(lastDate)})`
}

// "answers for 12 days (Friday 18 December to Tuesday 29 December) and 3 notes". A note
// never makes a day count, so a backup can hold notes and no answers.
export function whatItHolds(summary: BackupSummary, withDates = true): string {
  const { dayCount, noteCount } = summary
  const parts = [
    dayCount > 0 && `answers for ${days(dayCount)}${withDates ? range(summary) : ''}`,
    noteCount > 0 && notes(noteCount),
  ].filter(Boolean)
  return parts.length === 0 ? 'no answers or notes' : parts.join(' and ')
}

// Told before a restore, only if the backup has a choice to bring back.
export function customiseChange({ stores: { settings } }: Backup): string | null {
  if (settings.colour && settings.homeBlocks) return "Your colour and what's on Home will change to the ones in the backup."
  if (settings.colour) return 'Your colour will change to the one in the backup.'
  return settings.homeBlocks ? "What's on Home will change to what is in the backup." : null
}
