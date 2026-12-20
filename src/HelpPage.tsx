// "Get help now". D70: shown without a draft label. Keep these two lines and
// their links exactly as they are. The fuller D19 wording is held back
// pending clinical review.
// The numbers are tap-to-call links: on a phone they open the phone's own
// dialler. They are not internet requests.

export function HelpPage({ onClose }: { onClose: () => void }) {
  return (
    <section class="screen help">
      <h2>Get help now</h2>
      <p>
        If you're in danger or might act on thoughts of harming yourself, call{' '}
        <a href="tel:999">999</a> or go to A&amp;E.
      </p>
      <p>
        To talk to someone now: Samaritans, call <a href="tel:116123">116 123</a> (free, any time).
      </p>
      <nav class="nav">
        <button type="button" onClick={onClose}>Back to check-in</button>
      </nav>
    </section>
  )
}
