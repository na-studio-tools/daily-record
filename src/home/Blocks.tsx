// The two small green blocks below the calendar on Home (D190): "Last 7 days" and
// "Last backup". Side by side; if only one shows, it takes the full width. Green
// means the record is looked after, never how a day felt.

import { dayHeading } from '../checkin/day.ts'

export function Blocks({ recorded, lastBackup, onBackUp }: {
  recorded: string | null // "5 of 7 days recorded". null: hidden.
  lastBackup: string | null // the date. null: hidden.
  onBackUp: () => void
}) {
  if (recorded === null && lastBackup === null) return null
  return (
    <div class="blocks">
      {recorded !== null && (
        <section class="block">
          <h3>Last 7 days</h3>
          <p class="block-main">{recorded}</p>
        </section>
      )}
      {lastBackup !== null && (
        <section class="block">
          <h3>Last backup</h3>
          {/* If it needs two lines, the day and the month stay together. */}
          <p>{dayHeading(lastBackup).replace(/ (?=\S+$)/, '\u00a0')}</p>
          <button type="button" onClick={onBackUp}>Back up</button>
        </section>
      )}
    </div>
  )
}
