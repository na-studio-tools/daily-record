# PMDD Tracker: instructions for Claude Code

## What this is
A free, privacy-first, phone-first installable web app (PWA) for people with possible PMDD or PME. It helps people record their symptoms day by day and share them with their doctor (D175). Non-commercial. The owner is a beginner programmer.

## How to work with me
- Every build session starts with a sync check (D29, D31). Before writing any code, ask me for the sync-check list, compare it with this file and the code, propose updates to this file, and wait for my approval.
- Explain every step in plain English. One small, testable task at a time.
- Before changing anything, list the files you'll create or change and why.
- Never overwrite working code without explaining the consequences.
- Run `npm test` after changes and report the actual result.
- Say clearly what is built, what is planned and what is mock data.
- Suggest a Git commit after each working step, and ask before committing.
- If something needs clinical or expert input, or a product decision not covered here, stop and ask. Don't guess.
- Any change to .github/workflows/ or to the network scanner (source or built-app scan) must be listed separately in the summary, under its own heading, and approved by the owner before it is committed (D77). Claude Code never runs git push; the owner pushes (D77).
- D107 (standing rule): any change to what people see or tap gets two design checks with the `low-burden-design-review` skill: while planning, before the plan is shown; and after building, before the hand test. Report each under a "Design check" heading. If nothing visible changes, say "Design check: not needed" and why. For bigger screens (the report, the appointment page), the second check runs in a new session.

## Stack (decided)
TypeScript + Vite + Preact. `idb` for IndexedDB. Vitest for tests. A hand-written service worker for offline use (see "Offline support"). Add no other libraries without asking (no CSS framework, date library, chart library or analytics). See also "Privacy rules (D33)".

## Hard rules
1. Health data never leaves the device. See "Privacy rules (D33)".
2. Never diagnose any condition, never show whether a record "meets criteria", and never advise on medication. Describe patterns as associations, never as causes. See also "Report and public wording (D79)".
3. Missing data is never zero. Unanswered items stay empty; days not recorded are shown as not recorded.
4. Never pre-fill answers from another day, and never show one day's ratings while another day is being answered (D96). A past day shows only its own saved answers.
5. The questionnaire item file lives in `private/`, which is git-ignored. Do not open, copy or quote anything in `private/`. Use placeholder items (`item01`, `item02`…) in code and tests. The real questions are never bundled into the build; they are loaded onto the device while the app is running.
6. Never describe storage as encrypted. It isn't.
7. Say "people with menstrual cycles", not "women". Don't imply everyone gets worse before a period.
8. D55: Nothing personal or identifying goes into the repository's content (files, comments, tests, commit messages). The only exception is the GitHub account name and noreply address that GitHub itself shows on commits and Actions runs (D54), and one named exception (D218, D221): on "About this app", the text may give the maker's first name in its opening line, and the maker's full name, degree and university in the bio at its end. Later, the full name may also be on the page for clinicians (not built). Nowhere else: never in a comment, a test, a commit message or this file, which say "the maker's bio". Nothing in the repo may suggest that anyone involved uses the app (D43).
9. Never put real health data in any design tool, artifact or outside service. Use mock data only, clearly labelled MOCK (D30).
10. D18: the clinician covered by D18 is never named in anything public: no file (this one included), comment, test or commit message. Refer to "D18" only.
11. D173: the app may only store answers, pass them on unchanged, show fixed information, and give counts that are easy to check by hand. Anything else needs a decision first.

## Privacy rules (D33)
Privacy by architecture is a core pillar: we never receive your data. No account, no server, no analytics, no cloud AI, no AI memory. This overrides any future feature idea.
- No network calls from app code: no fetch, XMLHttpRequest, WebSocket, EventSource, navigator.sendBeacon, or form posts to any origin. The only allowed network activity is the browser and service worker loading the app's own static files from its own host (GEN-04).
- No `<form>` elements. Use buttons.
- No third-party scripts, font services, CDNs, analytics, error reporting, ad or attribution SDKs, or AI/LLM SDKs, at runtime or as dependencies. Font files bundled inside the app are allowed (D178): their licence files go in the repo, and both fonts must be in the offline file list.
- Ask before adding any npm dependency, including ones named under Stack. Explain what it does and confirm it makes no network calls. Approved packages are listed in `scripts/approved-packages.test.ts`; only add one there after approval.
- Package scan rule (D35): before approval, scan the package's code files (.js, .mjs, .cjs, .ts and similar). It is rejected if its code uses fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon or form posts. Web addresses in comments, README or changelog are allowed. Approved under D35: idb (17 matches, all in docs or comments) and fake-indexeddb (test-only dev dependency, never ships). The Stage 5 scan of the BUILT app is the final check.
- Any future AI feature must run fully on the device, or it isn't built.
- The real question file is loaded by the person choosing a file on their device, never downloaded (R4, D5).
- Question file shape: `instrumentId`, `mode` ("licensed"), `scale` (`min` 1, `max` 6, optional `labels`: exactly 6 non-empty strings for values 1–6, shown on the check-in, D36), and `items` (exactly item01–item14, in that order, with fixed groups).
- D61: the question file must stay swappable without code changes. Item wording and scale labels come only from the file, so a new file with the same shape needs no code change. A file with a different number of items, different ids or different groups would need one.
- Scale labels and item wording are licensed. They live only in the question file, never in code, tests or this file (D36).
- D4: The daily check-in uses IAPMD's printable Premenstrual Symptom Tracker (adapted from the DRSP): 11 symptom items and 3 impact items, rated 1–6, wording unchanged except item 12 (D37). The real question file is never shared until IAPMD gives permission.
- D37: item 12 uses the instrument's original wording. This is the only change from the printed form, and a documented exception to D4.
- `npm test` scans `src/`, `public/` and `index.html` for banned network APIs and `<form>` (`scripts/check-no-network.mjs`).
- D44: `npm run check` also builds the app and scans the BUILT app in `dist/`, library code included (`--built`). It fails on any banned network API, on dev-only hand-test code, or on a file named like a question file. Vite's module-preload helper is off (`build.modulePreload.polyfill = false`). The only web-address-like strings let through are fixed labels the browser never contacts: the SVG and XLink namespace labels, and (D53) exactly `http://www.w3.org/1999/xhtml` and `http://www.w3.org/1998/Math/MathML`, which are inside Preact. No other exceptions.

## Data model (IndexedDB stores)
- `ratings`: one per date + itemId. value 1–6 or empty; firstSavedAt, lastEditedAt.
- `bleeding`: one per date; no record = not recorded. Holds the day's three answers as given: anyBleeding (yes/no), value (none, spotting or bleeding; none after a No), periodStart (yes/no; a No is saved and stays answered after a reload, D38). Empty = null. A periodStart Yes adds a confirmed `cycleStarts` entry for that date; anything else removes it, in the same step, with history.
- `cycleStarts`: confirmed period starts. date, confirmedAt, estimated.
- `history`: every edit, with old and new value, written in the same step as the change. Never a word of a note: only whether there was one (see "Notes").
- `notes`: one per day and set, test or real: the words, firstSavedAt, lastEditedAt (D161, D255). No record = no note; clearing removes it. See "Notes".
- `settings`: the loaded question file (`questionnaire`), and the entries below.
  - `lastRealInstrumentId`: the instrumentId of the last real question file, so that loading a different one can warn (D6).
  - `lastBackup`: when a backup was last saved on this device (share sheet not cancelled, or a laptop download), and when that backup file was made (D106; an older record has only the first). Kept on the device only: never in a backup, never restored.
  - D46: `persistentStorage` = the browser's answer to `navigator.storage.persist()` (`granted`, `not granted` or `unavailable`) and when it was asked. Asked once, the first time the app runs with the real question file loaded; never in TEST mode; nothing shown to the person.
  - D196, D197: `homeBlocks` = which blocks Home shows, and their order. See "Customise".
  - D199, D203: `colour` = the ID of the chosen theme. See "Look and feel".
Dates are "YYYY-MM-DD" strings. Derived values (cycle days, flags) are computed, never stored.
The database is at version 3 (`DB_VERSION`, D256). Every upgrade is all or nothing: any error undoes the whole of it, and the next opening tries again (the safety catch in `src/storage/db.ts`; every step is tested from versions 1 and 2 in `src/storage/upgrade.test.ts`). Never publish an older version again once a newer database version is out: the older app can't open the database. Fix forward, and keep version 3. This applies now: version 3 is live since the notes were published (30 Dec, version 18b5d079).
One named exception to keeping everything in the database (D256): unsaved words of a note, kept over a reload. See "Notes".

## Cycle rules
- Daily bleeding questions (D39), in this order: "Did you have any bleeding or spotting today?" then, only after Yes, "Spotting or bleeding?" and "Is this the start of your monthly period?" (asked after either answer, with a note that spotting for other reasons isn't a period start). In the check-in they come before the 14 items (`BLEEDING_FIRST` in `src/checkin/flow.ts`).
- D148: choosing "Yes" again on the same day brings back the follow-up answers as they were when "Yes" was last left, taken from history (`followUpsWhenYesWasLeft` in `src/storage/records.ts`). A follow-up that was empty then stays empty. A period start comes back with its `cycleStarts` record, confirmed at the moment "Yes" was chosen again. Never from another day or the other set of answers. "No" still clears the follow-ups. No message.
- D40: the 14 items always appear in the question file's order, after the bleeding questions. No random or user-chosen order.
- Before 03:00, the first bleeding question keeps its wording ("…today?") and shows the line "(This check-in is for <day>.)" underneath.
- A check-in before 03:00 counts as the previous day (D28). 03:00 is fixed for the MVP, not a setting.
- D147: the app keeps the check-in day as text, never as the moment it was opened, so a flight can't change it (`checkInDay` in `src/checkin/day.ts`). Each time someone comes back to the app, the day and the before-03:00 line are worked out again. If the line comes or goes, the 0.4 second guard restarts (D52), because the buttons move.
- D14 cycle-day counting uses confirmed period starts only. With no confirmed start to count from, there is no cycle day: never a guessed one.
- Forward count = (date − last period start) + 1. Backward count = date − next period start. No day 0. When a day needs one label: forward for days 1 to 10, backward for days −15 to −1; if both fit, backward wins (D134). Supplement check done.
- cycleDay() returns both counts and never picks one (D76). D9 windows: forward for days 4–10, backward for days −7 to −1. 'Day 12 of this cycle' is a plain forward count, not a D134 label (D23).
- Counts use the check-in dates as stored (D28) and calendar-date arithmetic, never times, so clock changes can't shift them.
- cycleDay() skips estimated period starts. They may be used later, on screens and in the report, if always clearly marked as an estimate (D142, not built).
- No cycle-length cap, short-cycle rule or threshold (open research task 6). Long and short cycles are just counted.
- Describe a cycle only with at least 4 rated days in days −7 to −1 and at least 4 in days 4–10. The minimum is checked per item: a partly answered day counts for the items answered.
- Answers saved more than 48 hours after their day still count, with the number added late shown beside the total (48 is a setting). Not built.
  - The three bleeding answers share one first-save time, so the late flag must also check history for follow-ups added later (D103).
- Counting (D135, D137, D139, D143–D145), not built: rated days are grouped by period; a day with only bleeding answers isn't a rated day; a cleared answer is not answered; the windows are the same at every cycle length; an overlapping day counts once, in the week before the period; question sets are never added together; changing a period start recounts everything.
- Rule functions are pure (no side effects) and tested with Vitest.

## Check-in screen
- One question per screen, Back and Next, section names and a progress bar (D63), the day at the top. Saved on every tap; tapping a chosen answer again clears it, except for a very fast second tap (D108).
- The day's note has its own button on every question (D255): see "Notes".
- D186, D187, D189 and D190 change how the check-in looks and where its buttons sit: see "Home build, part 1", "The menu" and "Home". Where they differ from a rule here, the newest wins.
- "Get help now" on every screen except the help page itself (D88), and in the open menu (D189). Its numbers are tap-to-call links (tel:999, tel:116123).
- D70 (SAF-01): the help page shows no draft label. Its two lines (999 / A&E, and Samaritans 116 123) and their links stay exactly as they are; add no new wording. The fuller D19 wording is still held back pending clinical review.
- D41, D186: an "All questions" button on every question screen, in the bottom bar between Back and Next. (On "Done" until D190. Home's "Change an answer" opens the same list.) It lists today's questions, each marked answered or empty; tapping one jumps to it. The open day only, never other days (D16, D96).
- D65 (settles D59; built 21 Dec, laptop hand test and phone check passed, pushed): no "Back to the question" button at the bottom of the "All questions" list. An X (close) button sits in a bar pinned to the top of the list, below the two floating buttons since D261 (`.list-head`), so it never scrolls away, with a large tap target and the accessible label "Close list". It returns to the question the user was on and scrolls to the top. Opened from Home, it closes back to Home (D193, D194). Tapping a list item still jumps to it (D41). D16 and D52 still apply (`scripts/list-close-wiring.test.ts`).
- D86, changed by D261: "Get help now" floats, and stays on screen while the page scrolls: see "Text size and floating buttons". It is in the page header (on every screen except the help page itself, D88), on the right, with the menu at the other end (D189), not pinned in the list bar; revisit at the clinical review of the help page.
- D52: for 400 ms after a check-in screen opens (a new question, closing the list, coming back from help or a page in the menu, the first load), the answer buttons (Yes/No, Spotting/Bleeding, period start, 1–6) ignore taps, so a double-tap can't land on an answer. Next, Back, All questions and Get help now are never blocked (exceptions: D189 for the menu, D194 for opening another screen). No message (`src/checkin/tapGuard.ts`).
- D108 (published, version 7216bfea; phone check passed 28 Dec; retested on the public code, D150): a second tap on the answer just chosen does nothing if it comes less than 0.4 seconds after the tap that chose it. It saves nothing, adds no history and leaves the "Saved" message alone. Ignored taps don't restart the time. A fast tap on a different answer still changes it, and a later tap still clears it. If a save failed and the answer went back to empty, a fast tap still saves. Two quick taps on an answer chosen earlier clear it, then choose it again. It applies to every answer button, and later to the D64 tap bar. The D52 guard doesn't change (`createRepeatTapRule` in `src/checkin/tapGuard.ts`).
- D42/D47: the app never hangs on "Loading…". An older open copy gives way to a newer version: no new saves, wait for saves in progress, close, reload. It says "Your answers are saved" only if every save in progress succeeded. Plain messages for blocked, can't open, newer version open and connection lost (`src/storage/connection.ts`).
- D147: an answer never just looks saved. If a save, or reading the day, hasn't finished after 5 seconds, or the day can't be read, no new saves start and the reload screen shows (`src/storage/stuck.ts`, `src/checkin/openDay.ts`). The 5 seconds count only on screen, and from zero again after leaving the app. A restore has no limit, and work that waits for one starts its 5 seconds when it ends. A page already leaving for another version is never interrupted. If the save finishes after all, the reload screen stays. A save that fails while the day can be read still says "Not saved. Tap your answer again."
  - The "Done" screen reads the day again each time it appears, showing only "Loading…" meanwhile, and until any save in progress has ended (D187). Once a check-in has been replaced, its late results change nothing on screen; a save still in progress stays watched, and whether it worked is noted for that day (D195).
- D48: dev-only hand-test switches (`?handtest`, `&newer`, `&stubborn`, `&pastdays`, `&record=70` and `&gap=4` for a long made-up record, a pretend clock: `&clock=2200`, `&away=3`, and saves in trouble: `&stuck`, `&failing`, `&broken`, `&late` (only the third save fails, after 3 seconds), a made-up last backup: `&backedup=3`, and a pretend text size: `&text=135`, 82 to 200, or `&text=100-165`, which changes each time you come back to the tab) in `src/devHandTest.ts`, only under `npm run dev`, always on separate made-up databases. Never in the build (checked by the built-app scan).

## Check-in changes (D63 and D88 built, D64 planned)
- D63 (D87, option C, with the D94 corrections): built 23 Dec, laptop hand test and phone check passed. D186 replaces the single bar with three, and the note now comes below them. It replaces the "N of M" counter with section progress and a progress bar with no total count. Item wording and order don't change (D4, D40). No minimum number of questions per day.
  - Sections: Bleeding · Symptoms · Impact, from the existing groups (bleeding steps, `symptom`, `impact`), following `BLEEDING_FIRST`. This replaces the Mood/Body names. No question file, stored data, backup or spreadsheet change (the spreadsheet's section column stays bleeding / symptom / impact, D72).
  - The bar shows position in today's screens (worked out fresh from the steps), never answers: answering or clearing never moves it. It is full only on the last screen. D94: the bar always leaves room for the two follow-up bleeding questions, whether or not they are asked, so changing a bleeding answer never moves it (after a "No", Next is just a bigger step). It moves only when the question on screen changes. No numbers anywhere in the progress area, no ticks on passed sections, no green or "complete" styling (`--accent` only). "Not answered yet" stays, on its own line that keeps its height when empty, so the answers don't jump.
  - The current section is marked with more than colour (e.g. bold). Section names wrap cleanly at larger text sizes.
  - No bar on "Done" (it keeps its neutral list of empty questions).
  - Note at the top of the first check-in screen only, above the first question: "Every answer saves as soon as you tap it. You can stop at any time." A pure rule `showsSavesNote(steps, currentKey)`. Reopening mid-day lands on the first gap, so no note then.
  - Screen reader: D94: the visible section row and the bar are both `aria-hidden`. A screen reader gets one hidden line instead, "Section: Symptoms" (the current section), read in its normal place before the question. It is not a live region, so it never interrupts or announces itself after a tap. No numbers, count or percentage.
  - Files: `src/checkin/flow.ts` (section of each step, bar fill, `showsSavesNote`), `src/checkin/flow.test.ts`, `src/checkin/CheckIn.tsx`, `src/index.css` (rem and colour variables only, D75), new `scripts/progress-wiring.test.ts`, CLAUDE.md.
  - Tests: the right section for each step, including after a Yes; fill depends on position only; a bleeding answer never moves the bar (D94); full only on the last screen; `BLEEDING_FIRST = false` puts Bleeding last; no bar on "Done for today"; note on the first screen only. Code-reading: no "of {steps.length}", row and bar `aria-hidden`, one "Section: …" line that is not a live region (D94), no numbers or ticks in the progress area, note above the question, D69 tests still pass.
  - Hand test (laptop, TEST mode, iPhone SE size): first screen shows the note, Bleeding current, a short bar, no "1 of 15". Yes adds two screens and the bar doesn't move. Next into the items: Symptoms current, no tick on Bleeding; skipping still moves the bar. Tapping then clearing an answer doesn't move the bar. Last impact question: full bar; "Done for today": no bar. Reload: opens at the first gap with no note. Optional VoiceOver (Cmd+F5): "Section: …" read before the question, no numbers.
  - Mood/Body (option B, an optional `section` field in the question file) is not planned. Revisit after the 3 Jan review.
- D88 (built 23 Dec, laptop hand test and phone check passed): the "Get help now" page has no "Get help now" button in its header, and nothing in its place. The row keeps its height and stays empty, so nothing jumps. The page's own button stays clearly visible: "Back" (D190), to exactly where help was opened, a page of the menu included. D70 still applies to the page's content (`scripts/help-button-wiring.test.ts`).
- D95: the TEST banner's link ignores taps for 0.4 seconds after a screen opens, so a double-tap on "Get help now" can't open "Question file" (the D52 guard). Opening the help page moves focus to its heading, for keyboards and screen readers.
- D96/D103/D104: editing past days: see "Editing past days".
- D64 (trial only): a "tap bar" on one or two items, compared with the current buttons: one bar of 6 tappable segments with the D36 labels, starting empty, neutral shading, with the D52 guard. No drag slider. Stored data doesn't change. Starts a few days after the Home build.

## Home build, part 1 (D186, D187): the look and the check-in layout
Published 28 Dec (version 11d0ca88), laptop hand test and phone check passed, including "Update now" and airplane mode. Not in this part: the menu, Home and the calendar (now built: D189, D190), notes, feedback, customise, dark mode, tap bar.
- Three separate pieces, so a designer can change one without the others: every named colour (`src/theme.css`); the greeting panel on Home and "Done" (`src/Greeting.tsx`); the frame around a question: the tab, the panel with the section bars, the bottom bar (`src/checkin/QuestionFrame.tsx`).
- Colours: only named variables, written once in `src/theme.css`. The theme's three colours (D203 to D208; Lavender until someone chooses) = today, how much of a day is answered on the calendar (D190), "Shown" on Customise (D196), the boxes on Home and the drawings: see "Look and feel". No colour or name ever says anything about a rating or a mood. Grey = a past day, the same in every theme; one switch (`.past-day`) changes the pair on the question, list and "Done" screens. Pale blue has no fixed meaning any more. Green = "saved" or "it worked". Amber with a border = something went wrong, and the TEST banner. Black = the one main button (Next, or Reload); a screen has at most one. One approved exception: "Open" on Home's calendar (D193). "Get help now" keeps a neutral outline.
- Lines (1px every 32px) on Home, the question and "Done" screens only, starting below the panel. Pinned bars are solid; the two floating buttons have no bar (D261). "Get help now" is plain cream in the device's own font: no lines, handwriting or drawings.
- Text sizes are in rem, 18px at the normal size (see "Text size and floating buttons"). D262 changes an earlier rule: at the normal size or above, answers, instructions and warnings never get smaller; if the phone asks for smaller text, they do, down to 14/17.
- Fonts: Literata 600 for headings, questions, the menu's titles and the word "Today" or "Past day"; Nanum Pen Script for greetings only, and the title of the day's note (a named exception, D255); the device's own font for the rest. They load while "Loading…" shows, for half a second at most. The choice is then fixed until the app is next opened, so text never changes width (`src/fonts.ts`). Fonts and licences are in the offline file list, but aren't needed to open the app.
- Tab: "Today" and the date, only if the phone's calendar date is the check-in date. Otherwise, such as before 03:00, "Check-in for" and the date. It changes only when a screen opens or on coming back to the app. A past day has the same tab, in grey: "Past day" and the date (D189).
- D193: the tab and the panel are 12px from the screen's edges on Home, "Done" and the questions. On the questions, what is in them stays in line with the page.
- Section bars: three, 1, 2 and 1 parts wide. Passed sections are full, later ones empty. D94 still applies.
- "✓ Saved" shows only when the newest save for that question is stored, for as long as it is on screen, and when the person comes back to it. The three bleeding questions count as one. "Not answered yet" when it is empty; nothing while a save is running or has failed (`src/checkin/saveState.ts`). Screen readers hear "Saved" or "Not saved" once after a tap, and nothing when only the question changes.
- Bottom bar: Back, All questions, Next, fixed to the bottom of the screen and as wide as the page column. "Not saved. Tap your answer again." has its own line in it, above the buttons, only on the question it belongs to. On any other question the line is a button instead: "An earlier answer wasn't saved" (screen readers: "An earlier answer wasn't saved. Check it."). Both stay on one line at 375 and 390 wide, so the last answer isn't hidden. It opens that question (the first in question order), ignores taps for 0.4 seconds after it appears and after a screen opens, and goes by the same rule as the box on "Done" (`failedLine` in `src/checkin/saveState.ts`). Never "tap your answer again" on another question: that could clear a saved answer. The bar's height is measured, so everything can be scrolled into view above it and the keyboard never leaves the focused item behind it. The page never scrolls by itself when a save fails.
- D188 (spacing, after the phone check): published 28 Dec (version ae0e917a), hand test and phone check passed.
  - Bottom bar: 12px above the buttons; below them 30px, or the home indicator's space if that is more.
  - From the panel to the question: 67px, with the status line in the middle. From the question to the answers: 16px for six answers, 22px for two. Two-answer screens have a 26px question and taller answers. The opening note comes above those 67px.
  - The question sits on the ruled lines. The note and the status line have the page colour behind their words only.
  - If answer 6 would end less than 12px above the bar (a "not saved" line isn't counted), the space closes up by just what is missing, up to 36px: 80% above the question, 20% below it (`src/checkin/spacing.ts`). Worked out when a question opens, on coming back to it, and when the window changes size. Never after a tap, a save or a "not saved" line.
  - Every answer always keeps the room for "✓ chosen", so choosing one never moves the others.
- "Done" (words: D190, see "Home"): it never says answers are saved when nothing is answered. D187: if a save failed, an amber box takes the place of the handwritten line and the small line: "An answer wasn't saved. Tap the question to check it." (or "2 answers weren't saved. Tap each question to check it."), with those questions below it and not again under "still empty". Never "All done" then. A question leaves the box once it has been opened again, or a newer save for it has worked. D253: a failed follow-up bleeding question that isn't asked, because no "Yes" is stored, leads to the first bleeding question instead. Its note is dropped only once a "No" is really stored: not when "No" is tapped, not if that "No" fails too, and not when the first question is only opened or cleared (`toCheck` in `src/checkin/saveState.ts`). D190: no "Back" or "All questions" here, only "Back to Home", which has the 0.4 second guard, because a long box can put it where Next was.
- D186, D187, named exceptions to D52: the questions in the "All questions" list and, on "Done", the listed questions, "Past days" (a past day only, D189) and "Back up now" ignore taps for 0.4 seconds after they appear. "Get help now", Back, Next and "All questions" are never blocked, except just after the menu closes (D189) or another screen opens (D194).

## The menu (D160, D189): Home build, part 2, step 1
Published 28 Dec together with Home (version e851f7b2). Laptop hand test and phone check passed, airplane mode included.
- Three lines in a circle (screen readers: "Menu"), floating since D261, at the left of the top row, on every screen except "Get help now" (D88), and never while the database can't be used. The row keeps its height.
- The menu (`src/Menu.tsx`) is the browser's own modal dialog, named "Menu". It slides in from the left in 0.22 seconds, or appears at once if the phone asks for less motion. 326px wide, always leaving at least 44px of the page, which is dimmed. × is exactly where the three lines were, in the same circle; "Get help now" is on the right. Both stay in place while the items scroll (D261).
- The coloured tabs at its edge (D235, published, version 6590698f, laptop hand test and phone check passed 29 Dec: D237; the choices made while building them are accepted): a pastel rainbow, the same in all four themes. Each item has its own colour in `src/theme.css`, named after its menu item. They are decoration only: no tab colour means anything, screen readers skip them, and none may be used for anything else. A menu item added later gets its own pastel, different from its neighbours (at least 10 apart, `scripts/theme-contrast.test.ts`).
- It closes with ×, a tap beside it, or Escape, and leads back to the same question, day and scroll position. While it is open, the page behind can't be scrolled, tapped or reached by keyboard or screen reader. Closing it moves the focus back to the three lines; a page opened from it moves the focus to its heading.
- Where the items go:
  - "Home": the Home screen, closing any past day (D190). It works out today's date again. Today's check-in stays on its question.
  - "Past days": the list. "Back up and export": the page, without "This app". "Question file": the page that was called Setup (still `setup` in the code).
  - "Daily reminder" (line: "Add it to your phone's calendar", D227), just below "Back up and export": see "Pages to read".
  - "Customise" (line: "Look and feel, and what's on Home", D199), between "Daily reminder" and "Question file": see "Customise" (D196).
  - "About this app" (`src/AboutPage.tsx`; line: "Why it was made, and the version", D223): ready to open without a connection, the version, "Update now" when a version is waiting, then "Why I made this app". See "Pages to read".
  - Each page's way back returns to where it was opened from: Home, the question, the list or the past day (D190), and to the same place on it (D263). The button says "Back". "Past days" and "All questions" keep their ×.
- All seven items fit at 375 by 647 without scrolling. While the TEST banner shows they don't, and the menu scrolls there: accepted (D232).
- For 0.4 seconds after the menu opens, ×, the area beside it and the items ignore taps.
- D189, two named exceptions to D52:
  1. For 0.4 seconds after the menu closes, however it closes, the whole page ignores taps, Back, Next and "All questions" included, so a double tap can't choose an answer or press a button on the page that has just opened. "Get help now" at the top of the page, and the help page, are never blocked.
  2. "Get help now" inside the menu ignores taps only while the menu is still sliding in (0.22 seconds), because it passes under the finger that has just tapped the three lines. With reduced motion there is no slide, so no wait.
- Opening it never interrupts a save. What a screen reader should hear about a save meanwhile is kept until the menu closes. If a save gets stuck, the menu goes and the reload screen shows (D147).
- D147: if the check-in day has changed on coming back to the app while the menu is open, it closes and Home opens, whatever page it was over.
- Removed, because the menu has them: "Setup · Back up" at the bottom of the page; the "Past days" links on the first question, in "All questions" and on "Done" for today; the pinned past-day bar and "Back to today".
- After a restore without the question file, the message says: "To see these answers in the check-in, open the menu, choose "Question file" and load your file."

## Home (D190, D193, D194): Home build, part 2, step 2
Published 28 Dec together with the menu (version e851f7b2). Laptop hand test and phone check passed, airplane mode included. Three separate pieces, so a designer can change one alone: the greeting (`src/Greeting.tsx`, its words in `src/home/greeting.ts`), the list of blocks (`src/home/HomePage.tsx`, its rules in `src/home/homeBlocks.ts`, D196) and the calendar (`src/home/Calendar.tsx`, its rules in `src/home/calendar.ts`).
- The app opens on Home. It shows only how much was answered, never a rating (hard rule 4), from the set in use, test or real (D6). "Last backup" and the reminder are about real answers only.
- Drawn once, when everything has been read, after any save in progress; until then "Loading…". The 5 second rule applies (D147). On coming back on the same day it stays as it is while it reads again, ignoring taps, and changes once if needed.
- Where each way back leads is worked out in `src/checkin/comingBack.ts`. Help goes back to exactly where it was opened; the menu's pages go back to Home, the question, the list or the past day underneath.
- D193, a named exception to D52: for 0.4 seconds after Home appears or changes, everything on it ignores taps. The menu and "Get help now" are never blocked by this.
- D194, a named exception to D52: after a tap that opens another screen from Home, a page's "Back", or a day in "Past days", the whole page ignores taps for 0.4 seconds, Back, Next and "All questions" included. ("Open" is where Next then appears.) Moving between questions doesn't change. "Get help now" and the help page are never blocked.
- The greeting, the same panel on Home and "Done":
  - Home: "Hello" (not started); "Welcome back. Start with today." (not started, after 3 or more missed days); "Welcome back. Pick up where you left off." (partly); "All done" (all answered, with an outlined "Change an answer").
  - "Done": "All done", or "That's it for today". A past day says "for this day", and has no handwritten line under "All done".
  - Before 03:00: "Check-in for" on the tab, "this day" instead of "today", "this check-in" on the buttons, and "Hello" after missed days.
  - A failed save for today (D187): the "partly" version, with "An answer wasn't saved. Carry on to check it." in the amber box. Its button opens that question. Home knows about it until that question is opened or saved again, also after a past day.
  - "Start" and "Carry on" open the question that was last on screen, or the first empty one after a reload or "Done". Keyboards and screen readers go to the day tab.
  - Handwritten lines never wrap, and never go under 26px (40px for the large ones).
- The calendar: a week or a month, Monday first, from the first recorded day to today. It starts at this week or month each time Home opens. Week or Month is kept until the app closes, not stored. A week is named after its Thursday's month.
  - Statuses come from `dayStatus` and the past-days rule (D96). "Today" is the check-in day. Only past days that can be opened are buttons; tapping one shows its date, status and "Open", which has its own 0.4 second guard.
  - The band and "Day 12 of this cycle, from 3 January": from the last confirmed period start to today (`cycleDay`). Never a forecast.
- D194: after 3 or more empty check-in days before today, with something recorded before them, "Last 7 days", the cycle line and the band are hidden. One function decides it, and the welcome too: `isAfterGap` in `src/home/lastDays.ts`.
- D195, D253, D254: a past day's failed save (published 29 Dec, version e22a7fdc; laptop hand test and phone check passed 29 Dec, but the box itself wasn't tried on a phone, because it needs a failed save). An amber box straight below the greeting: "An answer for Sunday 27 December wasn't saved. Open that day to check it." and "Open that day" (outlined). It names the day only.
  - The notes about failed saves are kept for each day in `src/checkin/daySaves.ts` while the app is open, so a save that fails after its day has closed is noted too. They are kept apart by day and by set of answers, test or real (D6). Never stored.
  - The box goes by the same rule as the one on "Done" (D187). Today's failed save is in the greeting as before, and both can show. With several past days, the newest first, then the next. Two answers on one day: the same sentence.
  - Named exception to D69, D106, D118 and D196: while the box really shows, the backup reminder and "A new version is ready" don't show on Home, because a reload would forget the note. If no box shows, they show as usual.
  - D254: while the box really shows, the greeting leaves out its small line if that says answers save in general: "Your answers so far are saved." and "Stop at any time. Every answer saves." The lines that name the day, and "The days in between can stay empty.", stay. Decided when Home is read, together with the box. "Done" doesn't change.
  - No box for a day that can't be opened (D96), such as when nothing at all is stored up to that day.
  - A reload, "Update now" or closing the app forgets it, and so does a restore, or loading or unloading a question file. A new check-in day doesn't: a failed save for the day that has just ended then shows in the box.
  - Home waits for a past day's save as it does for today's. One that never finishes still brings the reload screen after 5 seconds (D147).
- "Last 7 days": "5 of 7 days recorded", or in the record's first week "2 days recorded". Any answer counts, bleeding included; a cleared day doesn't. Hidden at 0.
- "Last backup": hidden without real answers, or when the reminder is due.

## Notes (D161, D255, D256, D258). Published (version 18b5d079)
Published 30 Dec (commit 957043f). Laptop hand test and phone check passed 30 Dec (D258). What VoiceOver says on the note's button and page is still unchecked. One optional note a day, not one per question. Nobody reads or checks it, and the app never searches, scores or looks at what is in it.
- Files: `src/storage/notes.ts` (saving), `src/notes/noteEditor.ts` (when it saves, and what may be said), `src/notes/appNotes.ts` (the write gate and the watch), `src/notes/rescue.ts` (the temporary copy), `src/notes/noteWords.ts` (the words), `src/notes/noteBox.ts` (the size of the box), `src/notes/NotePage.tsx` and `NoteButton.tsx` (the screens).
- The button: "+ Note" when there is no note, "Note" when there is one (D258, 30 Dec, changes D256 point 1), on every question, at the right of the status row, and a wide one on "Done", below the empty questions. 44px high; 38px where that row is closed up, still taking taps across 44px. The answers are in the same place with and without it. Named exception to D52: it ignores taps for 0.4 seconds after a screen opens. If the note isn't saved it is amber and says so. A note is never listed as empty.
- The page: the title gets the focus, and the phone's keyboard opens only when the box is tapped. The box is 5 to 7 lines high, so that "Done" fits on a small phone. It is marked in the same way whenever it is in use, and has no keyboard outline (D212). `autocomplete` is off; spelling and dictation stay as the phone has them.
- "Done" goes back to where the note was opened, with the focus on its button. "Get help now" and the pages in the menu come back to the note. A new check-in day opens Home. Named exceptions to D52: the whole page ignores taps for 0.4 seconds after it opens or closes, and its buttons do when a message appears or goes, because they move.
- In all words about notes, "today" is "this day" on a past day and before 03:00.
- Saving: 0.8 seconds after typing stops, at least every 5 seconds while typing, and at once on leaving the page or the app. Through the write gate and the 5 second watch, like an answer. "✓ Saved" or "✓ Note removed" shows only when exactly those words are stored.
- If a save fails, the words stay, for as long as the app is open. "Done" stays on the page the first time; a second tap tries again and then leaves either way. The note's buttons, and a box on Home, go on saying it. D254 applies beside that box too. "Done" for the day doesn't change.
- 10,000 characters at most. Longer is never cut: the page says how much to take out.
- History: one entry for each visit to the page, with only whether there was a note, and the times. Named exception to "history is only added to": that one entry is brought up to date while the visit lasts, and goes if nothing changed in the end.
- A note is not an answer. It never changes "Last 7 days", the cycle day, the welcome, a day's status or whether a day counts as recorded. An earlier day with only a note is listed as "Not recorded" and can be opened, but not the days between it and the first recorded day. Counts use `recorded`, screens use `all` (`loadDays` in `src/checkin/pastDays.ts`).
- Only the open day's own note is ever shown. No list, and nothing on Home, has a word of one. Test and real notes never mix (D6).
- The temporary copy (D256), the one named exception to keeping everything in the database. Written only when the app has to reload while a note isn't saved, in the browser's storage for that one tab (`sessionStorage`), with the day and the set. After the reload the app saves it and deletes the copy. It is also deleted if the person clears the note, and after a restore. Never in a backup, the spreadsheet or the history. If it can't be written, the reload screen shows the words, to be copied, and the app doesn't reload by itself.
  - If the stored note has changed since, it is never overwritten. The page shows the stored note, and below it the unsaved words with "Add them to the note" and "Leave them out". If the unsaved change was a clearing, the stored note stays.
- With two open copies of the app, the last save wins (D151). The upgrade to database version 3 with two copies open has been tried in Chrome (29 Dec, from version e22a7fdc): both copies moved to the new version, and every record already there was unchanged.
- Known gaps: if someone reloads or closes the app by hand while a note isn't saved, its words are lost. A stuck note holds up answers too, because both write to the history: the reload screen then comes after 5 seconds.
- Hand-test switches (D48): `&notefailing`, `&notestuck`, `&notechanged`, `&nocopy`.

## Customise: "What's on Home" (D196, D197). Published (version 246a3bdc)
Laptop hand test passed 28 Dec (D198); phone check passed 29 Dec (D211). What VoiceOver says here is still unchecked. The five choices made while building it are accepted (D198) and are in the rules below. The page is `src/CustomisePage.tsx`; its rules are pure functions in `src/home/homeBlocks.ts`. The way to "Look and feel" is above it (D199).
- Three blocks can be hidden, or moved up and down: Calendar, Last 7 days, Last backup. That is the normal order, all shown, until someone changes it. The welcome and today's check-in always stay at the top.
- Home follows the stored order and leaves out what is hidden. A past day's failed save, a note that isn't saved, a due backup reminder, or "A new version is ready", one of them at most and in that order (D253, D255), always shows straight below the greeting, whatever is hidden. "Last 7 days" and "Last backup" are side by side when nothing that shows is between them; otherwise each takes the full width. A block with nothing to show today, such as after a gap, counts as not showing.
- Accepted (D197): hiding the calendar also hides the cycle day line, which is inside it. "Shown" on a block that isn't on Home at the moment, such as "Last 7 days" after a gap, has no explanation.
- Every change saves at once, through the write gate and the 5 second watch (D147). It is applied to what is stored at that moment, in one step, so quick changes are all kept, in the order they were tapped. With two open copies, the last change to the same thing wins.
- The page changes only once the save has worked, so it never looks saved when it isn't. If a save fails, "Not saved. Try again." shows in amber inside the row that was tapped, until a change to that row works.
- Three short waits, named exceptions to D52, 0.4 seconds each: up and down after a move (from the tap, and again once the rows have moved); a second tap on the same "Shown" or "Hidden", like D108; every button in the rows when "Not saved" appears or goes, because the rows below it move.
- Up on the first row and down on the last look faint and do nothing, but a keyboard can reach them. After a move the focus stays on the same button of the row that moved. Screen readers hear each change once, such as "Calendar moved down, 2 of 3". Each button's name says its row.
- The buttons never shrink, wrap or go under 44 by 44. On a narrow screen the block's name takes two lines instead.
- Stored as `homeBlocks` in `settings` (no database version change), only once something has been changed. Test and real answers share it, because it holds no answers. If it is missing or damaged, or doesn't name exactly these three blocks, the order is the normal one, and a block is hidden only if the entry clearly says so. If only this setting can't be read, Home still opens, in the normal order; the Customise page shows the reload screen.
- In the backup since format 2, with the colour (D196, D255), never in the spreadsheet. A restore replaces the phone's own choice, on every kind of restore, if the backup has one. A damaged choice is left out of the file, and one in a file is ignored: neither ever stops a backup or a restore.
- When a new block is added to Home, decide what happens to the order people have already chosen: today, an entry that doesn't name every block goes back to the normal order.

## Look and feel (D199, D201, D203 to D208). Published (version 246a3bdc)
Laptop hand test passed (D209); phone check passed 29 Dec, grey past days included (D211). What VoiceOver says here is still unchecked. The four themes are accepted as built, including the five choices made while building them (D209). It changes D196: the four themes are built, light only. Dark mode still waits, and the page doesn't mention it.
- Opened from the black card at the top of Customise, that page's one black button. "Back" returns to Customise. The page is `src/look/LookPage.tsx`; its rules are in `src/look/themes.ts`.
- Four themes, in this order: Lavender (the normal one), Matcha, Cocoa, Blueberry. Their IDs in the code and in the stored choice are `lavender`, `matcha`, `cocoa` and `blueberry`. Once this is published, a name can change but an ID never does.
- A theme is three colours. Their values are only in `src/theme.css`, one block for each theme, so a designer can change them in one place. Nothing else changes with the theme:
  - strong: today's accent, "all answered", and links. In the drawings: the mug, the notebooks' covers and the leaves.
  - soft: today's panel, a chosen answer, and "partly" (with its strong outline).
  - second: the boxes "Last 7 days", "Last backup" and the backup reminder, on Home and on "Done", and the button for the day's note (D255), on past days too. In the drawings: the flower and the ribbons.
  - The same in every theme: the menu's tabs (D235), the band behind the current cycle, grey for a past day, amber for a problem, green for "saved" or "it worked", the black button, the page, the lines, the grey outlines, and the white and black in the drawings.
- "Why?" in the backup reminder is in the main text colour, still underlined: the accent is too faint on some second colours.
- `scripts/theme-contrast.test.ts` checks the values, that text is at least 4.5 to 1 and the calendar's outlines at least 3 to 1 (the 2.95 exception of D201 is gone), and that no soft or second colour looks like the past-day grey, or a second colour like the amber.
- Each button shows its three colours as discs. After the name, hidden words tell screen readers the colours, such as "brown, pale pink and pale lavender" (`THEME_COLOURS` in `src/look/themes.ts`). If a colour changes, check its words too.
- Choosing works like "What's on Home": the write gate, the 5 second watch, and nothing changes until the save has worked. The last colour tapped wins, also while another is still saving. A quick second tap on the same colour does nothing. "Not saved. Try again." shows below the four buttons, so none of them moves. Screen readers hear only the name, such as "Cocoa chosen", once. Nothing moves or changes size.
- The colour is read together with the question file, before the first screen, so no other colour ever shows first. Missing, damaged or unreadable: Lavender, and the app opens as normal. On this page only, a setting that can't be read shows the reload screen.
- Another open copy takes the new colour over when it is next opened, or when its "Look and feel" page is opened, never by itself.
- The picture at the top, with "Preview" above it in quiet text (D201), is only a picture: nothing in it can be tapped or reached by keyboard, screen readers skip all of it, and its words can't be selected. Its days are made up.
- Stored as `colour` in `settings` (no database version change). In the backup since format 2, and brought back by a restore, the same as `homeBlocks` (D255). Never in the spreadsheet. Test and real answers share it.
- After a tap that opens this page, the whole page ignores taps for 0.4 seconds, as in D194.
- For the designer (D209):
  - Lavender's second colour, a sage, is close to the green of "it worked". On a question the note's sage button is in the same row as the green "✓ Saved" (D256).
  - Cocoa: "all answered" days are a reddish brown, and many period apps mark period days in red or pink. Its two pale colours are the closest to the past-day grey, together with Lavender's sage.

## Page titles (D200, D201). Published (version 246a3bdc)
Laptop hand test passed (D209); phone check passed 29 Dec (D211).
- Customise, "Look and feel", "Back up and export", "Daily reminder" (D227, published, version 4f71789a, phone check passed 29 Dec: D234), "Question file", "About this app" and "Get help now": the title is 29px, starts at the same height on each page, and has 16px below it (24px on "Get help now"). One rule in `src/index.css` (`.screen > h2`). The fonts are as before: serif on the first six, the device's own on "Get help now" (D186).
- "Get help now": its two lines are 20px, 24px apart, and "Back" is 60px high with bold 19px words. The words, links and order are unchanged (D70), and so is the empty top row (D88). It fits a 375 by 647 screen without scrolling.
- "Past days" and "All questions" keep their smaller titles, because those sit in a pinned bar. The questions, Home and "Done" are unchanged.

## Pages to read (D223, D230). Published (version 4f71789a)
Laptop hand test and phone check passed 29 Dec (D233, D234). What VoiceOver says here is still unchecked. The choices made while building it are accepted (D233). The spacing on "Daily reminder" stays as it is, although "Back" is just out of view at 375 by 647 (D233).
- "Why I made this app" is on "About this app", below the version and "Update now", which must always be in view without scrolling at 375 by 647. "Back" is at the end.
- Its words are approved exactly as they are. `scripts/about-page.test.ts` checks them by fingerprint, so the test doesn't repeat the maker's bio, and checks that the maker is named nowhere else in the repo (hard rule 8, D218, D221).
- "Daily reminder" (`src/DailyReminderPage.tsx`, D227, D229, D231): fixed steps for adding a daily event to the phone's own calendar by hand. On an iPhone or iPad it also has a button: see "Daily reminder". It stores nothing, and the app never says a reminder is set, because it can't know.
- On these pages (class `reading`): 28px above a subheading and 8px below it. The page title and other pages don't change.

## Daily reminder: the button (D226, D228, D229, D236, D237). Published (version 6590698f)
Laptop hand test and phone check passed 29 Dec (D237). The choices made while building it are accepted. It works in a Home Screen app on an iPhone: the phone first asks whether to show a calendar invite, then opens the event, then leads back to the app. The event repeats every day, and its alert comes at the chosen time (D253).
- "Add to my calendar" opens the phone's own calendar with an event ready to add. Its rules are in `src/dailyReminder.ts`, the page is `src/DailyReminderPage.tsx`, and the file is made by the offline worker (`src/offline/sw.js`).
- It shows only on an iPhone or iPad (an iPad can say it's a Mac, so touch is checked too), and only if the worker in charge says it can make the file. The worker is asked when the menu opens, so the page is drawn once. No answer within a second, as from an older worker, is a no. Everywhere else the page has only the steps.
- D250 (published, version e22a7fdc; laptop hand test and phone check passed 29 Dec): straight below the button, only where the button shows: "Your phone may ask to show a calendar invite from this app's web address. You can allow it." The line never moves: a message comes under it.
- The time starts at 20:00 each time the page opens, and is never stored.
- A tap waits for saves in progress (`savesDone` in `src/storage/connection.ts`, which leaves the gate open), asks the worker again, then opens the address in the same tab. Another tap does nothing for 2 seconds, or until the person comes back to the page.
- The two messages, in an amber box under the button and its line: "Choose a time first." and "Nothing was added. You can use the steps below instead." They go at the next tap, or when the time changes. Named exception to D52: "Back" ignores taps for 0.4 seconds when a message appears or goes, because it moves.
- The address is `daily-check-in.ics` in the app's own folder, with only a time and a start date. The worker accepts a real time, and today or tomorrow by the phone's own clock. Anything else there leads back to the app. The start is today if the time is still to come, otherwise tomorrow, at the moment of the tap (not the 03:00 rule).
- The file: one event, "Daily check-in", every day with no end, 5 minutes long, marked as free, with an alert at the start. The time has no time zone. It has a length and no end time, so a clock change can't stretch it. Only the alert has a description, "Daily check-in", because the standard asks for one. Nothing in the file or its name says what the app is for.
- Known limit: if the worker goes in the moment between its last answer and the page opening the address, the time and the date reach the host.
- HOW TO TAKE THE BUTTON OUT, if it fails on a phone: in `src/dailyReminder.ts`, change `BUTTON_IS_ON` from `true` to `false`, run `npm run check` (every test still passes), commit, and the owner pushes. After the update, every device has only the steps. Nothing else needs to change. If a phone shows a blank page, closing the app fully and opening it again leads to Home. Never delete the Home Screen app: that can erase the answers.

## Outlines (D212, D232). Published (version 4f71789a)
Laptop hand test and phone check passed 29 Dec (D233, D234): no box shows on an iPhone any more. The choices made while building it are accepted (D233).
- Titles, the greeting, the day tab and the menu itself get the focus, for screen readers, but never have an outline, because they can't be pressed. Where the focus goes hasn't changed.
- Buttons and links have one only while a keyboard is in use (`src/keyboard.ts`, drawn in `src/index.css`). A key going down means a keyboard, except Shift, Control, Alt or Meta alone. A finger, pen or mouse going down means not, and never a click, because Enter and Space make a click too.
- A field, such as the time on "Daily reminder", gets the same outline while a keyboard is in use, and otherwise keeps the browser's own (D236).
- Never draw an outline from `:focus-visible`: on some iPhones it also says yes after a tap (WebKit bug 278019).
- `CustomisePage.tsx` and `QuestionFrame.tsx` still use `:focus-visible`, on purpose (D232). They decide about scrolling, not drawing, and a screen reader makes no key presses, so the new signal could leave an item hidden behind the bottom bar. See the known gaps.

## Editing past days (D96, D103, D104), built 23 Dec, laptop hand tests and phone check passed
D189 replaced the pinned past-day bar, "Back to today" and most "Past days" links (published 28 Dec).
- Hard rule 4 applies. A past day shows only its own saved answers.
- Days run from the first recorded day up to yesterday (D28 days). Missed days in that range can be filled in, with no time limit. No earlier days, except a day that has a note (D256; see "Notes"), and no future dates. A day whose answers were all cleared still counts when finding the first recorded day.
- Existing save times are kept, and history keeps the old value. No database change.
- A day with no record shows, on its first screen: "Only fill in what you remember. It's fine to leave this day empty." It replaces the D63 note there. D103: the note is chosen when the day opens and never swapped or removed after an answer, so the answer buttons don't move.
- D189: "Past days" is in the menu, and as a link on "Done" of a past day only, with the 0.4 second guard. Home's calendar opens a past day too (D190), by the same rules. The questions in the "All questions" list use the guard too (D186).
- D104: closing the past days list with × returns to where it was opened from, on the same day.
- The list is newest first. Each day shows its date and one of "All answered", "Partly answered", "Not recorded". No ratings, no colours. All answered = all 14 items and the first bleeding question, and after a Yes both follow-ups. Dates are listed by calendar day, never by adding 24 hours (D103).
- An unfinished day opens at its first empty question; a fully answered one opens on its "All questions" list. A day with an answer that wasn't saved opens at that question instead, wherever it is opened from (D253). Opened from Home, that list closes back to Home; from "Past days", to that day (D194).
- D189: a past day has the same tab as today, joined to the panel, in grey: "Past day" and the date, on the questions and on "Done". On its questions, "All questions" in the bottom bar has the same outline colour as "Back", so it doesn't look switched off (D203 to D208). The "All questions" list has the date in its heading. The way back to today is "Home" in the menu.
- App wording that says "today" uses the date or "on this day" instead ("Did you have any bleeding or spotting on this day?"). Item wording from the question file never changes. The before-03:00 line shows on today's check-in only.
- D147: a past day stays open only until the check-in day changes. Coming back to the app on another check-in day opens Home without asking. Help and the pages in the menu stay open, with Home underneath, unless the menu itself was open (D189); the "Past days" list is read again, and "All questions" closes. On the same check-in day nothing moves. A save in progress goes to the day it was made for (`src/checkin/comingBack.ts`). "Home" works out today's date again. A full reload opens on Home. Loading or unloading a question file, or restoring a backup, closes the past day, and "Back" leads to Home (D103, D194).
- Opening help, a page in the menu or "All questions" from a past day and coming back returns to the same day and question (D103).
- D103, a named exception to D52: the days in the list ignore taps for 0.4 seconds after a screen opens. "Get help now" is never blocked, and shows on the past days list and every past-day screen.
- D194: today's check-in stays open underneath a past day, so its question and any failed save are kept. Each has its own day in its key, so an answer always goes to the day it was given on. Only the one on screen reacts to "All questions", sets the room for the bottom bar, tells screen readers anything or takes the focus. A new check-in day, a restore, or loading or unloading a question file replaces both.
- D194: a past day opened from Home or "Past days" moves keyboards and screen readers to its tab, so the "Section" line and the note come next. A fully answered one: to the heading of its list.
- The backup reminder is never on a past day (D69).
- Test and real answers never mix, in the list or on a past day (D6).

## New and changed screens (D75)
- Any new or changed screen uses relative text sizes (`rem` or `em`, never `px` for text), so the phone's text-size setting can apply. Everything that isn't words is in px (D262). And only the colour variables in `src/theme.css` (never a colour written directly), so dark mode can be added later.
- The base text size in `src/index.css` is 18px. On an iPhone or iPad it follows the phone's setting, from 14/17 of that to twice (D260).

## Test answers are kept apart (D6)
- Every rating is saved with the instrumentId it was answered under. Placeholder TEST items use the instrumentId `placeholder`; a real question file may not use that id.
- Bleeding answers, period starts and history are saved as either `test` (while the placeholder items are in use) or `real` (while a real question file is loaded).
- Test answers never appear in the real check-in, history views, reports or exports. Every read must say which set it wants. Test answers are kept, not deleted.
- When the real file is loaded, the real check-in starts clean.
- The question file is loaded on the "Question file" page (in the menu, D189) and kept in the `settings` store; it is checked by the loader again every time the app opens. "Unload questionnaire" goes back to the TEST items and never deletes answers. Loading a file with a different instrumentId shows a warning, because ratings under the old id won't show.

## Progress feedback (D23): the calendar, the cycle day and "Last 7 days" are on Home (D190, built); the rest is planned. Show facts, never interpretation.
- After saving: "Saved. Day N of this cycle" (forward count), not built. With no period start at all, show no cycle day. An estimated start may be used only if it is clearly marked as an estimate (D142, not built).
- Before the next period starts, show only a plain fact, such as "You've recorded 5 of the last 7 days". No forecast (D141).
- Calendar of recorded and not-recorded days, with no severity colours.
- Partial days count for the items answered, and are shown as partial.
- No scores, streaks, forecasts, summaries or good/bad colours.
- Hard rule 4 (D16) still applies.

## Report and public wording (D79, D83)
These rules cover the clinician report and the appointment page.
- a) The report always shows the raw daily ratings.
- b) Only simple, checkable counts: days rated, and how often each item was rated at each level. No scores, thresholds, comparisons between the premenstrual and post-period weeks, or "meets criteria" statements. D9's minimum number of rated days still applies: it describes how complete the record is, not the symptoms.
- c) ICD-11 headings are layout labels only, with no tick, verdict or summary against them.
- d) User-facing text in the app and report never uses diagnose, detect, predict or their other forms (such as "diagnosis"), "screening", "screened", "screen for", or "meets criteria". `npm test` checks this (D84, see "The word check"). Also banned: finds, spots, measures, triage, symptom checker, prognosis, "risk of". Whole words only. An approved list holds the exact sentences and titles that may use them (D174), and only the owner adds to it. For now it holds one whole sentence, from "About this app": "It doesn't diagnose anything, and it doesn't replace your doctor." Only that sentence, in full.
- e) Public wording is "record your symptoms and share them with your doctor", never "helps you get diagnosed". A "not a medical device" disclaimer is not relied on. Recheck these rules once the report mock-up exists.
- f) Report (D130–D132, D136, D146, D168–D171), not built: one report for everyone, with its date; fixed headings in a fixed order; every recorded day; plain, formal, direct words a non-specialist can follow (D167); each cycle's length plus the same fixed line; a fixed "What this record doesn't cover" section and a fixed clinician guide, never changed by the ratings; "none reported" and "not answered" look different.

## The word check (D84, D174, D253). Built and published 29 Dec
Laptop hand test passed 29 Dec on version e22a7fdc. It runs on the computer only, so there is nothing to check on a phone.
`scripts/word-check.ts`, run by `npm test`. It fails if the app's own text uses a banned word: those in rule d above; "woman", "women", "female", "females" (D15); every form of "encrypt" (hard rule 6).
- It checks every piece of text in `src/`, `index.html` and the styles, labels for screen readers, the page title and the calendar file included. Never comments, names in the code, test files or `private/`. It reads the code with Vite, so there is no new package.
- If it fails, change the wording. Don't add to the approved list: ask the owner (D174). A sentence passes only if it is used whole, and one that is no longer in the app must come off the list.
- It can't see words put together while the app runs, the question file, the phone's own messages, the font licences, anything outside the app such as GitHub's description, or what a sentence means.

## Build order (D26, D34)
1. Basic check-in, working on a phone. No offline support at first: the app needs a connection to open, but data still stays on the device. Offline support came after cycle-day counting (D74) and is published (D121).
   Export and backup follow soon after, because iOS may clear stored data (R1). Done 20 Dec.
   D62: export and backup come before offline support and cycle-day counting. Ship nothing that changes the database, offline support included, until export exists (R1 risk).
2. Static report and appointment-page mock-up with clearly labelled MOCK data.
3. D23 progress screens, after clinical review (D251).

## Export and backup (D34, D62, D68)
Done 20 Dec (D34, D62, D67, R1). D67: the spreadsheet was part of the Sat 26 Dec hard deadline; met.
Part 1, backup and restore: built 20 Dec, in `src/export/` (not in `CheckIn.tsx`). Phone hand test passed 20 Dec, steps A–G, in the Home Screen app: new version and help page, reminder placement (D69), a closed share sheet not counted, Save to Files → On My iPhone, the file present in Files, a restore onto a phone that already holds records blocked and nothing changed. Step G: Cancel inside the Files screen is reported as "Not saved", so "Last backup" stays accurate. Restore drill passed (step H): D71 condition met; offline support may follow.
Part 2, the spreadsheet (D7): built 20 Dec (`src/export/spreadsheet.ts`). Laptop smoke test passed; phone hand test S1–S9 passed. The page is headed "Back up and export" (back up, restore, spreadsheet), the same as its name in the menu (D189).
- D71: a passed phone hand test of backup and restore meets D62's safety condition, but only after a successful restore drill (step H: restoring the backup file into a Safari Private tab on the same phone, without loading the question file there). The drill has passed, so this condition is met.
D68 rules:
1. The backup leaves out the question file's wording and scale labels. It keeps only the loaded file's instrumentId and load time (D4, D36).
2. The backup is the real record only, real notes included (D255). Test answers, test notes and their history are never in it, the same rule as the spreadsheet (D6).
3. Restoring onto a phone that already holds real records, or only a real note (D255), is blocked by default. "Replace everything on this phone" first saves a safety backup, then asks a second time, then replaces the real record in one step. Never merge. Test answers are never touched.
4. Spreadsheet: item ids only (item01…) plus a section column. No item wording.
5. Spreadsheet: real answers under every instrumentId, with an instrumentId column.
6. Spreadsheet: no late flag for now; `first_saved_at` and `last_edited_at` are enough. The late flag belongs to the grid and report later (D10).
7. Saving uses the phone's share sheet. Laptop browsers fall back to a download. Wording on the page: "Choose where to save it. On My iPhone keeps it on this phone, so it's lost if the phone is lost. For a safer copy, use AirDrop to send it to your own computer. iCloud Drive or another app sends a copy to your own account." (D152; the same under the backup, the safety backup and the spreadsheet)
8. Backup reminder: shown when real answers or notes exist (D255) and it is due on that screen (D106, below). Wording: "Your answers are stored only on this phone. Back up to keep a safe copy." with a "Why?" link that opens: "Your answers can be lost if this app is deleted, if the phone is lost or broken, or if iOS clears its data. A backup saved off this phone covers all three." (D152). It never blocks answering. Where it shows: D69.
9. Build order: backup and restore first, then a phone hand test, then the spreadsheet.
- D69, D190: the backup reminder shows in two places only: on Home, straight below the greeting (D196), and last on "Done" for today. Never on a question or a past day. On Home it takes the place of "Last backup".
- D106: when the reminder is due (`src/export/reminderDue.ts`). Never been a backup: due on both screens. Home: 7 or more days after the last one. "Done for today": from the third check-in day after it (Monday, then Thursday), and only if a real answer or note was added, changed or cleared since the backup FILE WAS MADE, not since Save was tapped. A backup dated in the future counts as due on both. It never depends on what the answers are. Only a backup that was really saved changes either time.
- How it works: the backup is a JSON file named `daily-record-backup-YYYY-MM-DD.json` (`…-before-restore.json` for the safety backup), made on the device. Every file is checked in full before a restore, and messages never quote it. A restore is one all-or-nothing step and doesn't change the database version (D62). History entries get new ids but keep their order and times. A restore never changes the loaded question file or the D46 storage answer.
- Format 2 (D255): notes, `homeBlocks` and `colour` are new. Files of format 1 still restore, and leave the phone's two choices alone. Older versions of the app refuse a format 2 file with their own message about a newer version. A file whose history holds any word of a note, or anything about a note besides whether there was one, is refused (D256).
- A backup counts only if the share sheet wasn't cancelled (checked on the phone, including Cancel inside Files).
- No network code: the file is made in memory and handed to the share sheet, or downloaded from a local `blob:` link.
- D72 (spreadsheet):
  1. After a bleeding "No", the two follow-ups are blank with the status "not asked".
  2. Each instrumentId gets its own full set of item rows across the date range. The bleeding rows appear once per date with instrument_id blank.
  3. The section column is bleeding / symptom / impact, matching the code groups. D63's display grouping doesn't change the spreadsheet.
  4. A rating answered then cleared has the status "cleared", with its save times.
  5. Times are UTC as stored, in columns ending `_utc`.
  6. The spreadsheet is a third section on the same page, headed "Back up and export".
- How the spreadsheet works:
  - The file is `daily-record-YYYY-MM-DD.csv` (UTF-8 with a byte-order mark, CRLF line ends).
  - Columns: `instrument_id, date, section, question_id, answer, status, first_saved_at_utc, last_edited_at_utc`.
  - One row per date per question: `bleeding_any`, `bleeding_type`, `period_start`, then item01–item14 (D40 order).
  - Every date from the first recorded day to the export day (D28) is included.
  - Statuses: answered, not answered, not asked, cleared, day not recorded. Missing is blank, never 0.
  - The code is never given the question file, so no wording can get in.
  - It is never given the notes either, and the page says they are left out (D255). It only takes ratings and bleeding answers.
  - Cells that could be read as formulas get a leading `'`.
  - The three bleeding rows share the day's bleeding record save times.
  - With no ratings at all, there are no item rows.
  - Saving the spreadsheet never counts as a backup.

## Offline support (D105, D117 to D121): published 24 Dec, laptop hand test and first phone check passed
D121: published 24 Dec (commit a90af9b, version 7df99991). The live network check and the first phone check passed, including opening in airplane mode. An update does reach a phone (D122, 28 Dec, version 7216bfea).
D117 is the later additions, already included in rules 6 to 9. D118, D119 and D120 are the lists after rule 10; where they differ from a rule, the newest wins.
1. A hand-written service worker, at one fixed address that never changes (`sw.js`, next to `index.html`), saves the app's own files and lets the app open without a connection. It handles only this app's files on its own host. It never reads, changes or deletes IndexedDB, and never saves the question file or any answer.
2. The list of files and the version code are made during the build, so the worker changes whenever any app file changes.
3. It saves the whole set of files or nothing. It bypasses the browser's normal cache when saving them, because GitHub Pages lets an old `index.html` be reused for about 10 minutes.
4. It answers only from saved files. For anything not saved, it doesn't respond, so the browser handles it. No "fetch(" call and no scanner exception. One named exception (D236): it makes the calendar file for "Daily reminder" itself, at one fixed address, reading and saving nothing. Nothing at that address is ever passed on to the host.
5. A new version never takes over by itself while the app is open. It applies after the app has been fully closed and reopened, or when someone taps "Update now". The only exceptions are rule 7 (a newer copy needs the database) and rule 9 (the remove worker).
6. When a new version is waiting, show "A new version is ready. Your saved answers won't change." with an "Update now" button.
   - Only on Home, in the same place as the reminder, and last on "Done" for today (D190). Never blocking answers and never moving the answer buttons.
   - If the backup reminder is due on that screen, show only the reminder. The message follows the reminder rule of the screen it is on (D106), so it may show where the reminder is hidden because nothing has changed.
   - Whether to show it is decided when the screen opens, and on Home also on coming back to the app. It never appears or disappears while someone is on the screen.
   - "Update now" ignores taps for 0.4 seconds after a screen opens (a named exception to D52, like D103).
   - "Update now" stops new saves, waits for any save in progress, lets the new version take over, then reloads once. Wording while it updates: D118.
   - If the new version hasn't taken over within a few seconds, it reloads anyway, so the app is never left open but unable to save.
7. The D42/D47 reload never loops. If a newer version needs a database upgrade, the new worker is in charge before the old copy reloads. The same goes for the "Reload" button on the "A newer version of this app is open" screen. If the new worker can't be fetched (no connection), there is one reload at most, which ends on that screen with its button.
8. The "About this app" page, in the menu (D189; before that a section on "Back up and export"), shows "Ready to open without a connection: Yes" or "Not yet", and a short version code. The code that works these out lives outside `src/export/`. Nothing pops up about being offline.
9. A separate, tested "remove offline support" worker is kept ready but not published. Published at the same address, it takes over, deletes only this app's saved files, unregisters itself and reloads open pages. It reloads a page only if it found saved files to delete. Otherwise the app would register it again after each reload and loop forever.
   - To use it: change the one marked word in `vite.config.ts` from `normal` to `remove`, run `npm run check`, commit, and the owner pushes. Each phone cleans itself up the next time the app is opened with a connection. To bring offline support back, change the word back and publish again.
   - WARNING: never fix a stuck phone by deleting the Home Screen app or clearing website data. That can erase the answers.
10. No web app manifest. The service worker doesn't run under `npm run dev`.

D118:
- "Update now" also appears on "About this app" (D189), with the same sentence, whenever a new version is waiting, even when the backup reminder is due. Reason: an ignored backup reminder hides the message on the other two screens, and on an iPhone "Update now" may be the only way to get the new version. It waits for a restore in progress, the same as for any save.
- On a fresh opening, the app looks for a version that is already waiting before the first screen is shown, so the message can appear there too. This never holds up opening the app: if the answer doesn't come almost at once, it carries on without it.
- After "Update now" is tapped: "Updating…" while saves finish, then "Updating… Your answers are saved." only if every save succeeded, or "Updating… Please check your last answer after the page opens." if one failed. Never "A newer version of this app has opened", because it hasn't yet. The D47 wording stays as it is for the case it was written for.
- If saved files are missing, the worker removes itself and lets the browser load the app: one reload at most, never a loop, even if the browser is slow to let go of the worker. It never touches IndexedDB. A missing favicon alone doesn't trigger it.
- The local server for the hand test serves only the built app's folder, only to this laptop (127.0.0.1), and can never serve `private/` or any other project file (tested).
- A test checks that `dist/` holds exactly one worker, and that a normal build has the offline one, never the remove one.

D119:
- An error while reading the saved files counts as a missing file: the worker sends the browser to load the app directly. A worker that fails to remove itself, or is slow to, must not stop that. Still never a loop.
- Once the app has opened at an address ending in `?direct`, it removes that ending without reloading, so a later reload can be answered by the worker again.
- "Updating…" and "Updating… Your answers are saved." are in the calm green box. The amber box is kept for when a save failed (D186).
- When a save failed, "Please check your last answer after the page opens." stays on screen for 5 seconds before the reload, in the D47 version too. All other messages keep their 1.5 seconds. No safety timer may cut it short: a page that has begun to leave never starts a second reload, and the remove worker reloads from outside only pages that don't answer it.

D120:
- The remove worker asks each open page to reload itself, and reloads from outside only the pages that don't answer.
- Once a page has begun to leave for another version, a second reason to leave is ignored.
- The D42/D47 route uses the same code as "Update now" (`moveToNewVersion` in `src/offline/updates.ts`), including the 20-second limit on waiting for saves.

How to test it: `node scripts/offline-hand-test.mjs` (laptop only, placeholder questions, in a Chrome Guest window).

Can only be checked on an iPhone, in the Home Screen app (still to do unless marked done):
- Done (D121): Opening in airplane mode, after opening once with a connection and seeing "Ready to open without a connection: Yes".
- Done (28 Dec, version 7e41504e): "Update now".
- Done (28 Dec): fully closing the app (swiping it away) and reopening it brings in a waiting version.
- Whether coming back to the app after a long time looks for a new version.
- Whether iOS keeps the app's saved files over time, and whether the app opens normally if it has cleared them.
- The remove worker's reload.
- The update message and "About this app" with the largest text size and with VoiceOver.
- On Customise and "Look and feel", whether VoiceOver says a change twice, because the button itself changes too (D197, D199).
- Done (29 Dec, version 4f71789a): no box around titles, or around the three lines when the menu closes (D212, D234).
- What VoiceOver says on "Daily reminder" and in "Why I made this app" (D234), the button, the time and the two messages included (D236).
- Done (29 Dec, version 6590698f): the button on "Daily reminder" opens the event and leads back to the app; the event repeats every day, and its alert comes at the chosen time (D237, D253).
- The button on "Daily reminder": adding it twice; using it without a connection (D253).
- Notes (D255, D256): whether the keyboard ever covers the line being typed; whether the two floating buttons do (D263: if so, they should scroll away with the page while the keyboard is open); whether the faint lines scroll with the words; what VoiceOver says on the page, on the buttons and after a failed save; the note's button beside "✓ Saved" in daylight, in all four colours; whether the temporary copy is gone once the app has been closed.
- The four colours in daylight and at low brightness (D199).
- The text size (D260): whether the app opens in the phone's size at once, at the smallest, the normal and the largest setting, the larger accessibility sizes included; whether it changes while the app stays open, such as from Control Centre, and on coming back; the size set only for this app in the phone's settings, if a Home Screen app has one.
- The two floating buttons (D261): whether the blur looks right and scrolling stays smooth; whether they stay in place when the page is pulled past its end; "Increase Contrast"; "Back" to the same place.

A reload or "Update now" always opens Home (D190).

## Hosting (D27)
GitHub Pages, public repo. The questionnaire item file never goes in the repo.
- D54 (replaces D50): the repo lives in a free GitHub organisation, `na-studio-tools`, owned by the owner's existing account. The organisation hosts only this app. The app's address is `https://na-studio-tools.github.io/daily-record/`; its browser storage is separate from the personal `github.io` address. (Every repo in one organisation shares `<org>.github.io` and with it one browser storage area, so no other site may live there.) The organisation and repo names are permanent. Nothing in the code depends on them.
- Relative base path (`base: './'` in `vite.config.ts`), so the build works under `https://<username>.github.io/<repo>/`. Check locally with `npm run preview:subfolder`, then open `http://localhost:4173/subfolder-check/`.
- `.github/workflows/pages.yml` publishes on every push to main. It runs `npm ci` and `npm run check` and publishes nothing if anything fails. Only GitHub's official actions, each pinned to an exact commit: checkout, setup-node, configure-pages, upload-pages-artifact (which uses upload-artifact inside), deploy-pages.
- The published app starts with the TEST items until a question file is loaded on the device.
- D60: GitHub security, done outside the code (20 Dec): two-factor sign-in on the account, two-factor required for the organisation, and the "Protect main" ruleset on `main`. A normal push-and-deploy worked afterwards.

## Devices
- D51: the laptop is for development only. Never export from the laptop.
- iOS: the question file is loaded, and check-ins are done, only in the Home Screen app, never in a Safari tab. On iOS, the Home Screen app and Safari keep separate storage.
- The question file reaches a phone by AirDrop only, saved to On My iPhone (not iCloud Drive). Never email it or put it in a cloud folder.

## Stage 5: done (Sat 19 Dec)
- Published at https://na-studio-tools.github.io/daily-record/ by the Pages workflow, on every push to `main` (D54, D56).
- Live network check on the laptop passed (GEN-04): only the app's own files from its own host, and nothing sent when answering. Next time, run it in a Chrome Guest window: browser extensions add their own rows.
- Installed on a phone from the Home Screen, with the question file loaded there (never in a Safari tab).
- Also done in Stage 5: D42/D47 (upgrades never hang), D44 (built-app scan), D46 (persistent storage), D52 (double-tap guard), relative base path, commit author set to the GitHub noreply address in this repo's local git config only.
- D57: commits were rewritten before the first push (done). Checked 20 Dec: every author and committer address on `main` is the GitHub noreply address.

## Planned, not built (D8, D110, D111, Home build)
- Home build (D128, D129, D160, D162, D178; replaces D109): parts 1 and 2 are published, see above. "What's on Home" (D196) and the four themes (D199, D203 to D208) are published too (D211). Notes are published (30 Dec, version 18b5d079): see "Notes". Not built: feedback, dark mode. The look: cream background, a theme of three colours (Lavender unless someone chooses another), two bundled fonts, a Home screen and menu, tighter check-in layout. Green means "saved" or "it worked", never how a day felt. A chosen answer always keeps its thick outline and "✓ chosen", so colour is never the only sign. "Get help now" has no handwriting, lines or drawings. Colour never judges a rating.
  - The design is final (D182): "Welcome back. Start with today." after 3 or more missed days; "✓ Saved" above the question; no cycle day or band before the first period start; "5 of 7 days recorded" hidden while that welcome shows; the week starts on Monday.
- D8, D179: no push notifications. A button makes a repeating daily reminder for the phone's own calendar, on the device, with a neutral title and a time the person chooses. Built (D227, D236): see "Daily reminder".
- D110: deleting all data comes after the Home build, in its own session.
- D263: following the phone's text size on Android too, before the beta.
- D263: a line on "Look and feel" saying that the text follows the phone's size. It comes together with light or dark, and only once a phone check has shown that it is true.
- D256: deleting all data must also remove the temporary copy of unsaved notes (`drop` in `src/notes/rescue.ts`).
- D111: deleting all data goes through a backup first, needs "delete" to be typed, and is never one tap from anywhere. The backup can be skipped on purpose. If it isn't skipped, the "delete" step appears only once the backup has really been saved; cancelling the save doesn't count. The box for typing "delete" must be at least 16px in size, written in `rem` (D75).

## Text size and floating buttons: what was decided (D259 to D263)
- D259: this build comes before deleting all data.
- D260: the text follows the iPhone's setting, up to twice the normal size.
- D261: "Get help now" and the menu button float and stay on screen, at every size.
- D262: the details of both. Below the normal size the text gets smaller too, down to 14/17 of it.
- D263 (30 Dec), how the open questions were settled:
  1. At normal size nothing changes at 390, 375 and 667 wide. At 320 wide only what was already cut off or touching changes. Calendar days may be 40px wide there: an accepted exception to 44px, because seven of 44px don't fit.
  2. Handwriting never goes below its normal size.
  3. "Back" returns to the same place on the page after "Get help now" and the pages opened from the menu, unless what is underneath has changed.
  4. The menu's × has the same circle as the menu button.
  5. Below normal, words in tight places get smaller too, down to 13px. Handwriting is the exception.

Built 30 Dec, not published: the text follows the phone, the layout holds at every text size, and two buttons float (D260 to D263). Laptop hand test passed 30 Dec (version bd5e62e5). Phone check still to do.
- The phone's size (`src/textSize.ts`): on an iPhone or iPad only, never on a Mac, the app asks the browser how large the phone's own text is (`-apple-system-body`). 17 is the normal size and gives 18px; the rest go in step, from 14.8px to 36px. Anything else gives 18px. It is read before the first screen is drawn, and again when it changes while the app is open and on coming back. Nothing is stored, and nothing in the app sets it.
- It is read from an empty box of one letter (`.phone-size`). It must stay measurable, so never `display: none`. Screen readers, keyboards and taps never reach it, and it doesn't make the page longer or wider.
- HOW TO TURN IT OFF, if it goes wrong on a phone: in `src/textSize.ts`, change `FOLLOWS_PHONE` from `true` to `false`, run `npm run check` (every test still passes), commit, and the owner pushes. Everyone then gets the normal size. The two buttons still float.
- One number decides every text size: the page's base (`src/textSize.ts`). In `src/index.css` only words and the space between their lines are in rem. Margins, padding, icons and the smallest size of a button are in px, and don't change. The top of that file explains how a size is written.
- At larger sizes, "nothing cut off or hidden" comes before the older layout rules. These hold at the normal size and below only: handwriting, the day and the names on one line; all seven menu items, "Update now", "Back" on "Get help now" and "Done" on the note in view without scrolling; Customise's buttons in one line with the name; no answer hidden behind the bottom bar; one line for "not saved" in that bar. Handwriting still never wraps: it stops growing where the panel ends.
- These grow all the way: questions, answers, instructions, messages, "Get help now" the page. These grow only as far as the width allows: the bottom bar, whose buttons always stay in one row; "Get help now" the button; the note's button and the words beside it; section names; the calendar's month, days and numbers; "✓ chosen"; the titles of the two lists; handwriting.
- Nothing is under 13px, a box to type in is never under 16px, and handwriting is never under its normal size. `scripts/text-size-wiring.test.ts` works out every size at five widths.
- When the size changes while the app is open, whatever was measured is measured again, and the whole page ignores taps for 0.4 seconds, "Get help now" excepted: a named exception to D52. The note's box may then change height even while someone is typing.
- The calendar: the space for the key and the tapped day is as high as the longest day needs, so nothing below it moves after a tap.
- The picture on "Look and feel" keeps its size, because it is a drawing.
- The two floating buttons (D261), at every text size: the menu, a circle, and "Get help now". They stay at the top of the screen while the page scrolls under them. There is no bar behind them, and a tap between them reaches the page. On the "Get help now" page neither shows (D88).
  - Named exception, for these two only, to "no see-through or blurred bars" in the design skill: the colour of a card at 72%, with a blur and a soft shadow (`--floating` in `src/theme.css`). Solid if the browser can't blur, or if the phone asks for more contrast or less see-through. The words on them are at least 4.5 to 1 over every named colour in every theme, black included (`scripts/theme-contrast.test.ts`).
  - "Past days" and "All questions" keep a solid strip behind their title and ×, below the two buttons and up to the top of the screen.
  - A keyboard never leaves the focused item behind them (`src/topButtons.ts`). On a small screen the TEST banner can't push them off it.
  - D52, D189 and D194 still apply: "Get help now" is never blocked, except while the menu slides in.
  - The note page: while someone types, the box scrolls to just below the two buttons if it fits there. No other moving by script.
- "Back" and × return to the same place on the page (`src/samePlace.ts`, D263), after "Get help now" and after a page opened from the menu. The page underneath has to show the same things as before; if a block has come or gone, a new check-in day has begun, or a backup or question file has replaced the answers, it starts at the top. So also if the calendar was on another month, because Home opens at this month. It gives up after a second, or as soon as the person does anything. Then the page ignores taps for 0.4 seconds. Everything else starts at the top, as before: the next question, "Back to Home", "Home" in the menu, "Look and feel", a page opened from a button on another page.
- What changed at 320 wide at the normal size: the calendar's key takes two lines, so it stays inside its card, and the card is higher; today's ring and the ring of a tapped day no longer touch their neighbours.

## Next tasks (D66), by "done by" date
Every session still starts with the sync check. Decisions to expect at the next sync check: D264 onwards (D257 needs nothing in the code; D259 to D263 are the text size and floating buttons session; D255, D256 and D258 are the notes session, in "Notes"; D183 is covered; D245, D246 and D249 need nothing in the code; D214 to D217, D219, D220, D222, D224 and D225 need nothing in the code; D191 and D192 need nothing in the code; D185 is about the report mock-up, nothing for the code). D78, D80–D82, D112–D116, D123, D126, D127, D155–D159, D163–D166, D172, D176, D177 and D179 are project direction, nothing for the code.
Build order (D251, with the change in D259; replaces D89 and D181; this order wins over any other in this file). Each is its own session:
  1. Three small changes (D252; published, version e22a7fdc, laptop hand test and phone check passed 29 Dec): the line under the reminder button (D250), a past day's failed save shown on Home (D195, D253, D254), the word check (D84, D174).
  2. Notes (D161, D255, D256): published 30 Dec (version 18b5d079), laptop hand test and phone check passed (D258). The Customise choices, `homeBlocks` and `colour`, joined the backup file with them.
  3. Text that follows the phone's text size, with the calendar fix, and two floating buttons (D259 to D263). Built 30 Dec, laptop hand test passed 30 Dec, not published. Phone check still to do.
  4. Deleting all data (D110, D111). It goes online on Sat 2 Jan at the earliest (D259).
  5. The tap bar trial (D64).
  6. Light or dark.
  - Waiting for clinical review: the cycle view, the report, and the D23 progress screens, with D138's prompt among them (D253).
  - The Feedback page: just before the beta, after clinical review of its wording (D200, D253).
- D200: everything on the final mock-up is finished before the beta.
- D238 to D244, D248: an appointment page and new lines for "Get help now" are drafted, outside the repo. Neither is built until a clinician has reviewed it. The live "Get help now" page doesn't change (D70). The report mock-ups are drafted outside the repo too.
- D247: no Home button beside the three lines.
- D147 (D180, three data-safety fixes), D148 and D106 (with the D152 wording): published 28 Dec (version 7e41504e), laptop hand test and phone check passed.
- D91: the design-review skill is added: `.claude/skills/low-burden-design-review/SKILL.md`. When to use it: D107.
- D92: test deleting only with made-up answers, in a guest or private window.
- D93: offline support is its own session, never combined with other work.
1. Cycle-day counting (D14, D74): functions (D76) and supplement check done. The counting rules (D135–D145) come next, not built.
2. Offline support (the service worker): published 24 Dec, first phone check passed (D121). Still to do: the rest of the iPhone-only list. See "Offline support". The two floating buttons and the list bar (D65) already leave room for `viewport-fit=cover`, if it is ever added; the other pages don't.
3. The review, by Sun 3 Jan.
- D77 open item: done (D85). `Edit(./package.json)`, `Bash(npm install *)`, `Bash(npm i *)` and `Bash(npm uninstall *)` are on the ask list in `.claude/settings.json`. The owner edits that file by hand.
- D84 word check: built, see "The word check". Known exception for later: the name of IAPMD's "PMDs Self Screen" link (D21).
- SAF-01: settled by D70. Checked on the live app 20 Dec: no draft label, both lines shown. The fuller D19 wording is still held back pending clinical review.

## Not now
- D25 "How I'd describe it" line (needs clinical review first).
- D133, D170: no new daily items. One optional question about other conditions comes later, with no separate version of the app.
- D138 (a gentle prompt on "Done for today" for a question left empty 3 days running): with the D23 progress screens, after clinical review of its wording (D253).
- npm's 5 "moderate" security warnings. All come from Preact's build helper (`@preact/preset-vite`), which runs on the computer only and isn't shipped. npm's suggested fix (`--force`) makes breaking changes.
- Network scanner gaps 3, 4, 7, 8 (later task; gap 6 moved into Stage 5, D44): bare `fetch` without a bracket; `//host` addresses without http; WebRTC and WebTransport; a narrow exception for the service worker.
- D73 (long-term goal, not in the MVP plan): display customisation (theme, text size, font, dark mode, language). Following the phone's text size is built (D260); light or dark is planned before the beta (D200, D251).

## Not now / before wider release
- Known gaps to fix before wider release:
  - Safari doesn't tell the app about "Reduce Transparency" (checked in a Mac's Safari engine, 30 Dec), so on an iPhone the two floating buttons stay a little see-through with it on. "Increase Contrast" does make them solid (D263).
  - At 320 wide and twice the text size, a long word (about 13 letters or more) in "All questions" can stick out of its button by a few pixels. Likely fix: `min-width: 0` on `.list-title`. Do it in the next build.
  - A failed save of an answer is forgotten when the app reloads or closes, and Home says nothing about a day that can't be opened (D195, D253). The calendar shows what is really stored.
  - If changing an answer fails, the question later shows the older, stored answer with "✓ Saved", on today's check-in and on a past day (D254).
  - The cycle line and the band come back the day after a gap, when a period may have started without being recorded. How to show the cycle day after a gap is still open (D194).
  - On an iPhone with the Safari fault in "Outlines", a tap can count as a keyboard where the app decides about scrolling, on Customise and on the questions (D232). The page may then scroll a little, to bring the item with the focus into view. Nothing is lost or changed.
  - A tap ignored by a 0.4 second guard (D52, D189, D193, D194, D197) or the fast second tap rule (D108) gives no sign.
  - Can still hang on "Loading…" or with no message: opening the database or reading the question file; the "Past days" list; the three "Getting … ready" lines on "Back up and export"; a stuck restore; a stuck load or unload of a question file.
  - The "Loading…" screen while the database opens has no "Get help now", against D88.
  - D151: a question file that can't be read must show a message, not the TEST items.
- The D152 wording names AirDrop and On My iPhone, so it needs other wording for Android and Windows.
- D149: a Content Security Policy in index.html. D154: check `navigator.storage.persisted()` on each opening.
- Accepted for now (D151): switching apps across 03:00 moves an unfinished check-in to the new day; a screen left on overnight stays on yesterday; two open copies can undo each other.
- Before any record passes a year: show the year in dates.
- Parked: a very long list of past days if a phone's clock was once set years back.
- D56: consider pushing with a fine-grained token limited to this repository instead of the browser sign-in. (Branch protection and two-factor sign-in moved to D60.)
- D153: the future privacy page says a phone's own backup may include the answers and the question file, but we can't promise that it does or that they would come back.
- D256, for the privacy page and the beta information sheet: dictation or an added keyboard may send the words of a note elsewhere, which the app can't see or stop; and backups saved earlier keep words that were deleted later.

## Still open (ask, don't decide)
A rule for very short cycles (open research task 6).
