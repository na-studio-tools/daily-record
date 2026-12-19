# PMDD Tracker: instructions for Claude Code

## What this is
A free, privacy-first, phone-first installable web app (PWA) for people with possible PMDD or PME. It helps them record daily symptoms prospectively and prepare a clear summary for a clinician. Non-commercial. The owner is a beginner programmer.

## How to work with me
- Every build session starts with a sync check (D29, D31). Before writing any code, ask me for the sync-check list, compare it with this file and the code, propose updates to this file, and wait for my approval.
- Explain every step in plain English. One small, testable task at a time.
- Before changing anything, list the files you'll create or change and why.
- Never overwrite working code without explaining the consequences.
- Run `npm test` after changes and report the actual result.
- Say clearly what is built, what is planned and what is mock data.
- Suggest a Git commit after each working step, and ask before committing.
- If something needs clinical or expert input, or a product decision not covered here, stop and ask. Don't guess.

## Stack (decided)
TypeScript + Vite + Preact. `idb` for IndexedDB. Vitest for tests. A hand-written service worker for offline use (deferred until after the first phone version, D34). Add no other libraries without asking (no CSS framework, date library, chart library or analytics). See also "Privacy rules (D33)".

## Hard rules
1. Health data never leaves the device. See "Privacy rules (D33)".
2. Never diagnose any condition, never show whether a record "meets criteria", and never advise on medication. Describe patterns as associations, never as causes.
3. Missing data is never zero. Unanswered items stay empty; days not recorded are shown as not recorded.
4. Never pre-fill answers from another day, and never show other days' ratings during a check-in.
5. The questionnaire item file lives in `private/`, which is git-ignored. Do not open, copy or quote anything in `private/`. Use placeholder items (`item01`, `item02`…) in code and tests. The real questions are never bundled into the build; they are loaded onto the device while the app is running.
6. Never describe storage as encrypted. It isn't.
7. Say "people with menstrual cycles", not "women". Don't imply everyone gets worse before a period.
8. Nothing personal or identifying goes in this repository. It will be public.
9. Never put real health data in any design tool, artifact or outside service. Use mock data only, clearly labelled MOCK (D30).
10. D18: the clinician covered by D18 is never named in anything public: no file (this one included), comment, test or commit message. Refer to "D18" only.

## Privacy rules (D33)
Privacy by architecture is a core pillar: we never receive your data. No account, no server, no analytics, no cloud AI, no AI memory. This overrides any future feature idea.
- No network calls from app code: no fetch, XMLHttpRequest, WebSocket, EventSource, navigator.sendBeacon, or form posts to any origin. The only allowed network activity is the browser and service worker loading the app's own static files from its own host (GEN-04).
- No `<form>` elements. Use buttons.
- No third-party scripts, fonts, CDNs, analytics, error reporting, ad or attribution SDKs, or AI/LLM SDKs, at runtime or as dependencies.
- Ask before adding any npm dependency, including ones named under Stack. Explain what it does and confirm it makes no network calls. Approved packages are listed in `scripts/approved-packages.test.ts`; only add one there after approval.
- Package scan rule (D35): before approval, scan the package's code files (.js, .mjs, .cjs, .ts and similar). It is rejected if its code uses fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon or form posts. Web addresses in comments, README or changelog are allowed. Approved under D35: idb (17 matches, all in docs or comments) and fake-indexeddb (test-only dev dependency, never ships). The Stage 5 scan of the BUILT app is the final check.
- Any future AI feature must run fully on the device, or it isn't built.
- The real question file is loaded by the person choosing a file on their device, never downloaded (R4, D5).
- Question file shape: `instrumentId`, `mode` ("licensed"), `scale` (`min` 1, `max` 6, optional `labels`: exactly 6 non-empty strings for values 1–6, shown on the check-in, D36), and `items` (exactly item01–item14, in that order, with fixed groups).
- Scale labels and item wording are licensed. They live only in the question file, never in code, tests or this file (D36).
- D4: The daily check-in uses IAPMD's printable Premenstrual Symptom Tracker (adapted from the DRSP): 11 symptom items and 3 impact items, rated 1–6, wording unchanged except item 12 (D37). The real question file is never shared until IAPMD gives permission.
- D37: item 12 uses the instrument's original wording. This is the only change from the printed form, and a documented exception to D4.
- `npm test` scans `src/`, `public/` and `index.html` for banned network APIs and `<form>` (`scripts/check-no-network.mjs`).

## Data model (IndexedDB stores)
- `ratings`: one per date + itemId. value 1–6 or empty; firstSavedAt, lastEditedAt.
- `bleeding`: one per date; no record = not recorded. Holds the day's three answers as given: anyBleeding (yes/no), value (none, spotting or bleeding; none after a No), periodStart (yes/no; a No is saved and stays answered after a reload, D38). Empty = null. A periodStart Yes adds a confirmed `cycleStarts` entry for that date; anything else removes it, in the same step, with history.
- `cycleStarts`: confirmed period starts. date, confirmedAt, estimated.
- `history`: every edit, with old and new value, written in the same step as the change.
- `notes`: per date or cycle.
- `settings`: questionnaire mode, persistent-storage result, schema version.
Dates are "YYYY-MM-DD" strings. Derived values (cycle days, flags) are computed, never stored.

## Cycle rules
- Daily bleeding questions (D39), in this order: "Did you have any bleeding or spotting today?" then, only after Yes, "Spotting or bleeding?" and "Is this the start of your monthly period?" (asked after either answer, with a note that spotting for other reasons isn't a period start). In the check-in they come before the 14 items (`BLEEDING_FIRST` in `src/checkin/flow.ts`).
- D40: the 14 items always appear in the question file's order, after the bleeding questions. No random or user-chosen order.
- Before 03:00, the first bleeding question keeps its wording ("…today?") and shows the line "(This check-in is for <day>.)" underneath.
- A check-in before 03:00 counts as the previous day (D28). 03:00 is fixed for the MVP, not a setting.
- Forward count = (date − last period start) + 1. Backward count = date − next period start. No day 0. When both apply, prefer the backward count.
- A period start saved as estimated counts as not confirmed.
- Describe a cycle only with at least 4 rated days in days −7 to −1 and at least 4 in days 4–10.
- Ratings saved more than 48 hours after the day they describe are flagged as late, never excluded (48 is a setting).
- Rule functions are pure (no side effects) and tested with Vitest.

## Check-in screen
- One question per screen, Back and Next, "N of M" progress, the day at the top. Saved on every tap; tapping a chosen answer again clears it.
- "Get help now" on every screen. Its numbers are tap-to-call links (tel:999, tel:116123). Wording is a DRAFT awaiting clinical review.
- D41: an "All questions" button on every check-in screen, next to "Get help now". It lists today's questions, each marked answered or empty; tapping one jumps to it. Today only, never other days (D16).

## Test answers are kept apart (D6)
- Every rating is saved with the instrumentId it was answered under. Placeholder TEST items use the instrumentId `placeholder`; a real question file may not use that id.
- Bleeding answers, period starts and history are saved as either `test` (while the placeholder items are in use) or `real` (while a real question file is loaded).
- Test answers never appear in the real check-in, history views, reports or exports. Every read must say which set it wants. Test answers are kept, not deleted.
- When the real file is loaded, the real check-in starts clean.
- The question file is loaded on the Setup screen and kept in the `settings` store; it is checked by the loader again every time the app opens. "Unload questionnaire" goes back to the TEST items and never deletes answers. Loading a file with a different instrumentId shows a warning, because ratings under the old id won't show.

## Progress feedback (D23), built in step 3. Show facts, never interpretation.
- After saving: "Saved. Day N of this cycle" (forward count). If the period start isn't confirmed (including estimated starts), show no cycle day, never a guessed one.
- Days recorded against the minimum (4 rated days in −7..−1, 4 in 4..10). The −7..−1 count is provisional until the next period starts, and says so.
- Calendar of recorded and not-recorded days, with no severity colours.
- Partial days count towards the minimum but are shown as partial.
- A "pick up with today" screen after gaps.
- No scores, streaks, forecasts, summaries or good/bad colours.
- Hard rule 4 (D16) still applies.

## Build order (D26, D34)
1. Basic check-in, working on a phone. No offline support at first: the app needs a connection to open, but data still stays on the device. Offline support comes next (D34).
   Export and backup follow soon after, because iOS may clear stored data (R1).
2. Static report and appointment-page mock-up with clearly labelled MOCK data.
3. D23 feedback screens.

## Hosting (D27)
GitHub Pages, public repo. The questionnaire item file never goes in the repo.

## Next session (Sat 19 Dec)
Start with the sync check as usual, then, in this order:
1. **D42: database upgrade must never hang.** (Handle `versionchange`, `blocked` and an unexpected close.) If an older copy of the app (another tab, or the phone app in the background) holds the database open, it must give way: close its connection and reload onto the new version. If the upgrade is still blocked, show "This app is open in another tab or window. Close it and this page will carry on." instead of "Loading…". If the database can't be opened at all, say so plainly. The automatic reload must never lose a saved answer. Tests: recreate a blocked upgrade; a half-done check-in is still there after the reload. Files: `src/storage/db.ts`, `src/app.tsx`.
2. **Stage 5: on the phone.**
   - Turn on Remote Control.
   - I create a GitHub account: free plan, "Keep my email addresses private" on, and the GitHub noreply address for commits.
   - D44: extend the network scan to the BUILT app (`dist/`, library code included, gap 6) and run it before the first push. This is the final check (D35). If it flags Vite's module-preload polyfill, turn the polyfill off (`build.modulePreload.polyfill = false`) instead of adding a scanner exception. If that causes any problem, stop and ask.
   - Publish to GitHub Pages (fix the sub-folder paths).
   - After publishing, live network check: during a check-in, the browser's network log shows requests only for the app's own files on its own host (GEN-04).
   - AirDrop `private/questions.json` to the phone's Files app. Never email it or put it in a cloud folder.
   - Open the app on the phone, Add to Home Screen, load the file, and check that a check-in saves.
   - D46: the first time the app runs with the real question file, call `navigator.storage.persist()` once and save the result in settings. Show no alarming message either way.
   - Not in Stage 5: offline support and cycle-day counting (Sun 20 Dec).
     - D42/D47: once a service worker caches the app, a reload could reopen the old cached version and loop. Make sure the new version takes over before an old copy reloads, and add a test for it.

## Not now
- D25 "How I'd describe it" line (needs clinical review first).
- npm's 5 "moderate" security warnings. All come from Preact's build helper (`@preact/preset-vite`), which runs on the computer only and isn't shipped. npm's suggested fix (`--force`) makes breaking changes.
- Network scanner gaps 3, 4, 7, 8 (later task; gap 6 moved into Stage 5, D44): bare `fetch` without a bracket; `//host` addresses without http; WebRTC and WebTransport; a narrow exception for the service worker.

## Still open (ask, don't decide)
A rule for very short cycles.
