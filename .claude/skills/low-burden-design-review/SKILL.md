---
name: low-burden-design-review
description: Use when planning, building or reviewing any change to what people see or tap in the daily check-in app, such as screens, buttons, messages, wording or accessibility. Checks that the app stays easy to use on a bad day.
---

# Low-burden design review

Find what makes this app harder than it needs to be for someone with fatigue, brain fog, anxiety or low mood, and recommend the few changes that help most. The aim is a calm, quick, trustworthy check-in that people can keep up for two full cycles. It is not an eye-catching interface or more time in the app.

## When to use it

- **While planning a visible change:** put the proposal through the four gates and the checklist before showing the plan. Say what you changed because of them. If the request itself fails a gate, say so and suggest an alternative.
- **After building, before the hand test:** review the finished change in full, using "How to review" and "Report format".
- **When asked for a review** of a screen or flow that already exists.

## Ground rules

1. **Review only.** Don't change any file during a review. Report, then wait for approval. Fixes come afterwards.
2. **CLAUDE.md wins.** Read it first. If a rule here conflicts with it, follow CLAUDE.md and point out the conflict.
3. **Stay offline.** Don't fetch design rules from the web, install packages or run other design tools as part of a review.
4. **Placeholder questions and made-up answers only.** Never open, quote or screenshot the private question file or a real record.
5. **Say what you couldn't check.** Reading code doesn't show how a screen looks or feels. List what needs a hand test on a real phone.

## The four gates

Drop any idea that fails one:

1. **Less effort on a bad day:** fewer taps, less reading, less to remember or decide.
2. **Nothing leaves the phone:** no network code, outside fonts, analytics or accounts.
3. **The questionnaire stays as it is:** same wording, order, 1–6 scale and labels, with no default or pre-filled answer.
4. **No interpretation:** no scores, forecasts, good or bad days, or colours that judge a rating.

## How to review

1. Name the screen or flow and the one thing the person is trying to do there.
2. Read its code, styles and tests. Ask for a phone-width screenshot if appearance matters.
3. Walk through it four times: a normal day; a very bad day; coming back after several missed days; and using VoiceOver with the largest text size.
4. Count the taps and the words that must be read to finish.
5. Check it against the list below, put findings through the four gates, then report.

## Checklist

**Clear and predictable**
- The screen answers: where am I, what do I do, how do I get out?
- One main action per screen. Controls look and sit the same everywhere.
- Controls have visible text labels. An icon alone is used only if it is widely understood, and it has an accessible name.
- Nothing moves or changes unless the person caused it.

**Easy to read**
- Short sentences, common words, literal language, no double negatives.
- One instruction at a time. Extra explanation is optional, behind a clear link.
- Nothing has to be remembered from an earlier screen.
- There is clear space between lines, between columns and between words. Check tables, labels and headings at full size, not only the gaps between rows.
- Every subtitle has clear space below it, and slightly more above it, so it's plain which rows it belongs to.
- Row and group titles stay in their own column and never run into the data.

**Hard to get wrong**
- Every answer saves at once, and the app says so honestly.
- Back always works, and an answer is easy to change.
- Unanswered is shown as "not answered", never as zero or "none".
- Confirm only what can't be undone, such as deleting everything. Say exactly what will be lost and offer a backup first.
- Error messages say what happened, whether answers are safe, and what to do next.

**Comfortable to tap**
- Aim for targets of at least 44 by 44 CSS pixels, with space between neighbours.
- Show the pressed state as the finger goes down, and act when it lifts.
- Keep the short guard that ignores answer taps just after a screen opens. A tap it ignores must not look accepted.

**Right on a phone**
- Fixed bars clear the status bar and home indicator. If `viewport-fit=cover` is used, add safe-area padding in the same change.
- Text inputs are at least 16px, so iOS doesn't zoom in. Never disable zoom.
- Hover styles apply only on devices that can hover.
- Check the installed Home Screen app as well as the browser tab.

**Accessible**
- Text meets WCAG 2.2 AA contrast: 4.5:1, or 3:1 for large text.
- Colour is never the only signal.
- New screens use relative text sizes and colour variables, and still work at the largest text size.
- Focus order, headings, names and state changes make sense in a screen reader.
- Motion is rare, brief and never needed for meaning. Respect the reduced-motion setting.

**Kind**
- A gap never implies the person forgot, failed or felt well. Coming back starts with today.
- Part of a day still counts, but is never shown as complete.
- Reminders to back up are calm and never block answering.
- "Get help now" stays easy to find, with nothing beside it that could be tapped by mistake.

## Don't suggest

- Streaks, points, badges, confetti, rankings or guilt-based messages.
- Push notifications, or anything that needs an account or server.
- Drag sliders, red-to-green scales, or showing yesterday's answers during today's check-in.
- See-through or blurred bars behind text, or decorative animation.
- A visual restyle, new font or component library, unless asked for.

## Report format

Start with one sentence: can someone finish this on a very bad day, and what is most likely to stop them?

Then give **at most three recommendations**, most helpful first. For each:

- **Problem:** what happens, on which screen (`file:line`), and in which walk-through
- **Change:** the smallest fix
- **Basis:** a CLAUDE.md rule, published guidance, or your own judgement; say which
- **Risk:** what it could break, and how to test it
- **Size:** small, medium or large

Then list, briefly:

- **Working well:** what must not be lost
- **Parked:** other findings, one line each
- **Check by hand:** what needs a real phone or real people

If nothing important is wrong, say so. Don't invent findings to fill three places. This review doesn't replace testing with people who live with these symptoms, or clinical review of health wording.

## Sources

Written for this project, informed by:
- W3C, *Making Content Usable for People with Cognitive and Learning Disabilities*
- W3C, *Web Content Accessibility Guidelines 2.2*
- NHS digital service manual, question pages
- Emil Kowalski, `apple-design` and `mobile-native` skills (MIT licence)
