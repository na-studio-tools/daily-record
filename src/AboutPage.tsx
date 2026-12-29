// "About this app" (D105 rule 8, D118, D189): whether the app would open without
// a connection, which version is open, and "Update now" when a version is waiting.
// Below that, why the app was made (D223, D230). Its words are approved exactly as they
// are: scripts/about-page.test.ts fails if one changes. The maker's bio at the end is the
// one place in the repo that may name the maker (D218, D221).

import { useEffect, useRef, useState } from 'preact/hooks'
import { UpdateMessage } from './offline/UpdateMessage.tsx'
import { offline, runningVersion } from './offline/updates.ts'

export function AboutPage({ onUpdateNow, onClose }: { onUpdateNow: () => void; onClose: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null) // null = still asking

  useEffect(() => {
    let current = true
    offline.isReady().then((answer) => current && setReady(answer))
    return () => {
      current = false
    }
  }, [])

  // As on the help page (D95): the menu item that opened this page is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <section class="screen reading">
      <h2 ref={heading} tabIndex={-1}>About this app</h2>
      <p>Ready to open without a connection: <strong>{ready === null ? '…' : ready ? 'Yes' : 'Not yet'}</strong></p>
      <p>Version: {runningVersion()}</p>
      <UpdateMessage giveWayToBackupReminder={null} onUpdateNow={onUpdateNow} />

      <h3>Why I made this app</h3>
      <p>Hi, I'm Nikhita. I care about people being taken seriously when they talk about their health.</p>
      <p>When I started telling people I was building this app, they opened up to me. Some had never linked their moods to their cycle. I don't think doctors are the problem. I think both sides need something clearer to talk about.</p>
      <p>When symptoms seem to follow your cycle, doctors often need to see them written down every day, over at least two cycles. That's a lot to ask when you're already having a hard time, so I wanted to make it easier.</p>
      <h3>Why your answers stay on your phone</h3>
      <p>What you write here is personal. There's no account, no ads and no tracking. I never receive your answers, so I can't read, sell or lose them. You choose who to share them with.</p>
      <p>There are downsides. If you lose your phone, I can't get your answers back, so please keep a backup somewhere else. Anyone who can unlock your phone could open the app. GitHub, the company that hosts the app, can see your internet address when the app loads or updates, but never your answers.</p>
      <h3>What I hope it does</h3>
      <p>I hope it makes it easier to record your symptoms and share them with your doctor. I especially want it to work well for people of colour, and for anyone who has found it hard to be taken seriously.</p>
      <p>The app is free. It doesn't diagnose anything, and it doesn't replace your doctor.</p>
      <h3>Who made this app</h3>
      <p>I'm Nikhita Attaluri, and I made this app in my own time. I studied Medical Biosciences with Management at Imperial College London, and I care about building health tools carefully. I'm not a doctor.</p>

      <nav class="nav">
        <button type="button" onClick={onClose}>Back</button>
      </nav>
    </section>
  )
}
