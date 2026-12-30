# Teacher and HOD web app (Step 12)

Same stack as the student app (React + Vite + strict TypeScript, no UI or router library). The teacher screens are a **separate, lazily loaded chunk**:
students never download them (enforced by `client/tests/static.test.ts`).

## Screens
| Route | Screen | TEACHER | HOD |
|---|---|---|---|
| `/` | Quiz list (filters, state badges, live refresh) | own quizzes | department, read-only |
| `/questions`, `/questions/new`, `/questions/:id` | Question bank: filter, search, create, edit, archive/restore | yes (private bank, D-13) | no |
| `/quizzes/new`, `/quizzes/:id/edit` | Quiz builder (drafts only) | yes | no |
| `/quizzes/:id` | Quiz page: facts, publish checklist, pause/resume/close/unpublish, new access code, eligible students | yes | read |
| `/quizzes/:id/monitor` | **Live monitor** | yes (+ actions) | read-only |
| `/quizzes/:id/results` | Results: summary, table, CSV, release/take back, visibility, **correct the marking** | yes | read + CSV |
| `/quizzes/:id/attempts/:attemptId` | One student's answers against the key, grading history | yes | read |
The administrator screens are in `docs/architecture/ADMIN_APP.md`. HOD and administrators first meet the **two-factor setup** screen (mandatory); after enabling it they sign in again with the code.

## Rules the screens follow
- **The server is the authority.** Forms mirror its rules (`core/questionForm.ts`, `core/quizForm.ts`) only to save a round trip and explain problems early. Every server refusal is shown in plain words; field-level validation details are mapped back to the fields.
- **Every consequential action asks for a reason** (pause, close, unpublish, take results back, change visibility after release, extend time, reopen, emergency close, correct marking): it goes to the audit log. A correction after release also needs the **name of the approver** (D-03/D-05).
- **The access code is shown once**, straight from the response that created it, kept only in memory and lost when the page is left. It cannot be retrieved later: regenerate instead.
- **Quiz times are typed and shown in the college time zone** (`Asia/Kolkata`), converted to UTC for the server, whatever the teacher's computer is set to (`core/zoned.ts`, tested across daylight-saving changes).
- **Drafts only are editable.** Publishing is blocked in the UI while the checklist shows problems (start/end, duration, total marks, pass marks); the server re-checks everything.
- **Edits use optimistic revisions:** a question or quiz changed elsewhere is refused with a clear message instead of being overwritten. Only changed fields are sent.
- **Question text is rendered as plain text.** Question and option text, student names and reasons are never interpreted as HTML.

## The live monitor
Polls `GET /quizzes/:id/monitor` as the server suggests (`pollAfterSeconds`, never faster than 5 s), backs off 10, 20, 40, 60 s after failures, **does not poll while the browser tab is hidden** and refreshes at once when it is shown again. Between polls the countdowns and "updated N s ago" move locally.
Shows counts (can take it, working, no save for a while, not started, submitted, auto-submitted, not graded) and one row per student, problems first. "No save for a while" is a hint, never an action.
Actions (teacher only): **extra time** (everyone still working, or only the selected students; 1-120 minutes), **reopen** a finished attempt, **close attempts past their deadline**, **emergency close**. Results say how many were affected, capped, or already expired.

## Correcting the marking (Runbook B)
Results page > "Correct the marking": for each question choose *no change*, *the key was wrong: pick the correct option*, or *faulty question: give everyone the marks*. The dialog loads the quiz's questions from the teacher's bank (note: current wording; a question edited after the exam shows its new text), asks for the reason (and the approver once results are released), applies it, and reports how many attempts were re-marked. If some could not be updated, **Finish the correction** retries them. Old grades stay in each attempt's history.

## CSV export
Fetched with the session (so the same permissions apply) and saved with a byte-order mark added back (browsers' `fetch` strips it), so Excel shows Marathi/Hindi names correctly. Formula-looking cells are neutralized by the server.

## Known limits (R1)
No bulk question import, no images or formulas in questions, no per-student shuffle (R2), no editing of a published quiz (unpublish first, only possible before any attempt), no notification when a quiz is about to start. The regrade dialog shows the question's current wording.
Test coverage: the form and helper logic is unit-tested (`client/tests`); the screens are covered by the component tests and the Playwright end-to-end tests (Step 12b) and by `docs/operations/TEACHER_APP_QA.md`.
