# Student web app (Step 11)

React 18 + Vite + TypeScript (strict), plain CSS, **no UI library and no router library** (fewer moving parts to audit). Screens: sign in
(with the authenticator step when a role needs it), forced password change, quiz list, quiz start, **the exam**, released results with answer review.
Teacher, HOD and admin screens come in Steps 12-13; staff who sign in here see a short notice and a Sign out button.

## Layers
```
pages/*.tsx        screens (thin)            -> app/*   AuthContext, router, API wrapper, error texts
app/api.ts         one function per endpoint -> core/http.ts
core/http.ts       fetch wrapper: CSRF header, bearer token in MEMORY, one shared token refresh, timeouts, ApiError
core/autosave.ts   the autosave engine (no React, no browser: every dependency injected, fully unit-tested)
core/backup.ts     the device copy (localStorage, never throws)
core/clock.ts      server-synced display clock
```
The safety-critical logic (HTTP, autosave, device copy, clock) is plain TypeScript with injected dependencies, so it is tested without a browser.

## What the exam screen guarantees
The server remains the authority (deadline, grading, one active attempt). The browser's job is to never lose an answer and to be honest about it.

| Situation | What the student sees | What really happens |
|---|---|---|
| Chooses an answer | "Saving..." then "All answers saved" | Written to the device **immediately**; sent within 3 s, batched with other changes |
| Wi-Fi drops / server restarts / 429 / 5xx | "Connection problem. Trying again..." then "No connection. Your answers are kept on this device" | Retries after 2, 4, 8... up to 30 s (with jitter); each request carries **everything not yet acknowledged**, with a higher sequence number; reconnecting (`online` event) sends at once |
| Refresh, closed tab, browser crash | Sign in if asked, then **Resume** | Server answers + unsent answers from the device are merged; unsent ones are sent first; the **timer continues** (the deadline is the server's) |
| Refresh while the server is unreachable | "Cannot reach the server" + **Continue my exam** | The exam is rebuilt from the copy on the device (questions have no key); answers sync when the server returns |
| Teacher extends time | Timer jumps up | The new deadline arrives with the next save or the 2-minute check; **at zero the app asks the server first**, so an extension is never missed |
| Student's clock is wrong, laptop sleeps | Correct timer | The clock follows the server; elapsed time is the larger of monotonic and wall time (a changed clock cannot add time) |
| Time is up | "Submitting..." then "Time was up" | Asks the server; if time really ended it submits everything pending; the server auto-submits with the last saved answers; if the network is down it **retries every 5 s** |
| Submit button | Confirmation with unanswered count | Delivers pending answers, then submits with the rest attached; idempotent |
| Teacher closes the exam / reopens an attempt | "Your exam has ended" / reopened attempt shows as **Resume** | The next save gets 409 ATTEMPT_FINISHED; reopen is visible in the quiz list |
| Signed out (refresh token refused) | Return to sign-in | Answers stay on the device; after signing in, **Resume** sends them |
| Same attempt open in two tabs | One tab shows "could not be saved" after repeated conflicts | A stale reply means *our changes were not applied*: the engine resends above the server's sequence (last writer wins per question). Use ONE tab |
| Browser blocks storage | Warning banner | Server-side saving still works |

## What is stored on the device (and for how long)
`localStorage` keys `ciq:attempt:<attemptId>:pending | :answers | :payload`: unsent answers, every chosen answer, and the exam as shown (question text and
options; **never an answer key, never a token or password**). Removed when the attempt ends, and anything older than 3 days is swept at the next exam.
The access token is kept **in memory only**; the refresh token is an HttpOnly cookie the page cannot read.
**Shared lab PCs** (decision D-19): signing out during an exam does not erase the unsent answers (they are needed to resume). Use one browser profile per student or clear
site data between sessions.

## Security properties (enforced by `client/tests/static.test.ts`)
- No HTML injection or dynamic code anywhere: question and result text is rendered as text only.
- Browser storage is touched only by `app/storage.ts`, and the device copy never contains the word "token".
- The only code that knows an answer key is the released-results screen; the exam screen and the autosave engine never do.
- Every request goes through the single HTTP client.

## Accessibility
Skip link; focus moves to the content on each page change; every control is a real button, link, radio or input with a visible 3 px focus ring; 44 px minimum touch targets;
status messages use `role="status"` / `role="alert"`; the timer has `role="timer"` and the 10, 5 and 1 minute warnings are announced politely once; the question navigator
exposes "answered / not answered / current"; colours never carry meaning alone (text labels and icons accompany them); `prefers-reduced-motion` respected; works at 200% zoom and on phones.
**Not yet verified with real assistive technology** (NVDA, VoiceOver, TalkBack): see the QA checklist and the open items in the security review.

## Browser support
Current Chrome, Edge, Firefox and Safari (last two versions), Chrome on Android, Safari on iOS. ES2022. No Internet Explorer.

## Known limits (R1)
- English only (D-20). Strings are in the components; an i18n pass is needed for Marathi/Hindi.
- Navigation away from the exam is warned about, not blocked; there is no proctoring (no tab-switch detection, no fullscreen lock): the plan's R1 scope.
- If the refresh token itself expires or is revoked mid-exam, the student must sign in again (answers are kept).
- The automated tests cover the logic (52 tests) but not the React screens. Run `docs/operations/STUDENT_APP_QA.md` before the pilot; Playwright end-to-end tests are an open item.
