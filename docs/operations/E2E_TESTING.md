# Browser end-to-end tests and component tests

Three layers, each catching a different kind of mistake:

| Layer | What it proves | Where | Run with |
|---|---|---|---|
| Logic tests | The rules and the autosave engine (no browser) | `client/tests/*.test.ts` | `npm test -w client` |
| Screen tests | Each screen behaves (sign-in, exam, quiz list, monitor, dialogs) with the API replaced by a stand-in, in a simulated browser (jsdom) | `client/tests/ui/*.test.tsx` | `npm test -w client` |
| Browser tests | The real client talking to the real API in a real browser: the whole classroom story, failures, accessibility | `e2e/tests/*.spec.ts` | `npm run test:e2e` |

## Running the browser tests (Windows)
```powershell
npm install
cd e2e
npx playwright install chromium        # once: downloads the browser
cd ..
npm run test:e2e                        # starts the API and the client by itself, runs everything, writes e2e/playwright-report
npm run report -w e2e                   # opens the report (screenshots and traces of any failure)
```
The API for these tests is `server/tests/e2e-server.ts`: the real application, an **in-memory database** and fixed accounts (`e2e.teacher`, `e2e.s1`, `e2e.s2`, `e2e.s3`, `e2e.new`, and two administrators: `e2e.admin` with two-factor already on and `e2e.admin2` without it).
Nothing outside your computer is touched. **Stop any `npm run dev` servers on ports 4000 and 5173 first** (the tests reuse a running server locally, and the sign-in tests assume a freshly seeded database).
`LOAD_TEST_MODE` is on in this server only so that one machine is not rate limited per IP.

## What the browser tests cover
- **auth**: wrong password, session surviving a refresh, sign-out, forced password change that cannot be skipped.
- **student-exam** (desktop and a phone-sized browser): full exam and score; refresh in the middle (answers back, timer not restarted); lost connection then recovery, verified from the server's side; teacher-added time appearing on the timer; the teacher closing the exam; time running out (one real minute) submitting the saved answers.
- **teacher-journey**: write a question, see the editor refuse a bad one, build a quiz with the "what is still missing" list, publish, a student starts, the monitor shows them working, extra time with a reason, the student submits, close, release results, the student sees the review, CSV download with the byte-order mark.
- **admin-journey** and **two-factor**: an administrator enrols two-factor from scratch and signs in with the code; then adds, renames and archives a department, creates a teacher (the temporary password appears once and forces a change), searches people, assigns the teacher, imports a class list (the bad row is refused, the good ones are created, the passwords download once and a new student must change theirs), corrects an enrolment, checks the audit log contains no password, and scans every administrator screen.
- **a11y**: an automated WCAG 2.1 A/AA scan of the sign-in page, every main student screen (list, start, exam, submit dialog), every main teacher screen and (inside the admin journey) every administrator screen. Serious and critical findings fail the run; the rest are listed in the report's annotations.

## What they do not cover (still manual)
Real screen readers (the scan finds about a third of accessibility problems), real phones on real networks, a HOD's two-factor sign-in (covered by component tests and the manual checklists), the college's own data, and load (`LOAD_TESTING.md`).

## In CI
`.github/workflows/e2e.yml` runs the browser tests on every pull request and keeps the report for 14 days. The unit, screen and server tests run in `ci.yml`.

## If a test fails
Open the report: each failure has a screenshot and a **trace** (every click, request and screen, step by step). Ask first "is this a real bug, or a changed label?": the tests find controls by what a person sees (button and field names), so renaming a button needs the test updated too.
