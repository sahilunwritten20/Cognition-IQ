# Decision register (consolidated)

One page for sign-off. D-01 to D-15 are the guide's (Section 3); D-16 to D-21 were added while building. **Every default below is PROPOSED and implemented so
engineering could proceed; nothing is binding until the named approver signs.** "Hard gate" items must be signed before the stage shown. Details are in the linked records.

| ID | Decision | PROPOSED default (as implemented) | Where it lives | Owner | Needed by | Signed (name, date) |
|---|---|---|---|---|---|---|
| D-01 | Result visibility and who may change it | Hidden by default; teacher chooses hidden / score only / score and answers per quiz; students see results only after the teacher releases them; changes after release need a reason and are audited | [D-01](D-01-result-visibility.md), `RESULTS.md` | Product owner / exam coordinator | Quiz sign-off | |
| D-02 | Who grants extra time or reattempts | Teacher for their own quiz (reason mandatory, audited); SUPER_ADMIN for emergencies. Reopening an attempt replaces extra attempts | [D-02/D-15](D-02-D-15-exam-day-powers.md), `MONITOR.md` | Exam coordinator / HOD | Before exam engine | |
| D-03 | Answer-key change after an exam | Audited regrade that keeps the original and corrected grades; approver named after release | [D-03/D-05](D-03-D-05-corrections.md), `RESULTS.md` | Subject lead / exam committee | Before grading | |
| D-04 | Pass marks, grace marks, negative marking, rounding | No negative marking, no grace marks, optional per-quiz pass mark, round half-up to 2 decimals | `EXAM_ENGINE.md` (grading) | Exam committee | Before scoring tests | |
| D-05 | Mark edits after publication | Only through the audited correction workflow with a reason and the exam controller's name | [D-03/D-05](D-03-D-05-corrections.md) | Exam controller | Before publication | |
| D-06 | **Privacy, retention, deletion (India DPDP Act review)** | No destructive bulk deletion (archive, not delete); audited export and correction; minimal data fields; import files purged after `IMPORT_RETENTION_DAYS`; **review whether any students are minors under the Act** | `SECURITY_REVIEW.md` item 2 | College admin + qualified legal/privacy adviser | **HARD GATE: before ANY real student data** | |
| D-07 | **Named product owner and go-live approver** | None assumed: must be named | `GO-LIVE-READINESS.md` | College sponsor | **HARD GATE: before the pilot** | |
| D-08 | Languages and accessibility | English interface; question text accepts Unicode (Marathi/Hindi); accommodations through per-student extra time; automated accessibility scan in CI | [D-19-D-21](D-19-D-21-student-app.md) (D-20), `STUDENT_APP.md`, `E2E_TESTING.md` | College / accessibility coordinator | UI freeze | |
| D-09 | Hosting, budget, support owner, expected concurrency | India-region hosting where available; 2+ API instances; dedicated paid MongoDB tier; capacity to be **measured** (not assumed) | `LOAD_TESTING.md`, `DEPLOY-CLIENT.md` | Sponsor / IT / finance | Before production | |
| D-10 | Login identifier and account recovery | Students: college student ID / roll number as the login ID; staff: college email; administrator-initiated reset in R1 (temporary password, forced change); self-service reset in R2. *The system stores the login ID as a typed identifier: the college must confirm the exact format (student ID / roll number, staff email) before the first import* | `ADR-002-auth.md`, `ADR-003-import-jobs.md`, `RUNBOOK-admin-recovery.md` | College IT | Phase 4 | |
| D-11 | Late-entry rule | A student's deadline is the earlier of (start + duration) and the quiz window's end, unless extended by an audited action | [D-11/D-12](D-11-D-12-deadlines.md), `EXAM_ENGINE.md` | Exam coordinator | Phase 7 | |
| D-12 | Network grace window | The server accepts autosave and submit up to 15 seconds after the deadline (`EXAM_GRACE_SECONDS`); later ones are refused and the server auto-submits | [D-11/D-12](D-11-D-12-deadlines.md) | Exam coordinator | Phase 8 | |
| D-13 | Question approval before use | Not required in R1: each teacher's questions are private to them (teacher-owned); a review workflow in R2 | [D-13](D-13-question-bank-policy.md), `QUESTION_BANK.md` | Exam committee | Phase 6 | |
| D-14 | Concurrent enrollments / cross-listing | One active enrollment per student per academic year | `ACADEMIC_MODEL.md` | Exam coordinator | Phase 5 | |
| D-15 | Delegated powers and exam-day escalation | HOD read-only; teacher may pause, extend, reopen and close their own quiz; SUPER_ADMIN may emergency-close and extend; **named support contacts per exam** (fill in `RUNBOOK-exam-day.md`) | [D-02/D-15](D-02-D-15-exam-day-powers.md) | College sponsor | Before pilot | |
| D-16 | Quiz access mode | `scheduled` (anyone eligible during the window), `code`, or `both`; the access code is shown once | [D-16](D-16-quiz-access-mode.md), `QUIZZES.md` | Exam coordinator | Before pilot | |
| D-17 | Which attempt counts when several are allowed | The best score (ties: the earliest) | [D-17](D-17-official-attempt.md), `RESULTS.md` | Exam committee | Before pilot | |
| D-18 | Who may read the audit log | SUPER_ADMIN only; HOD and teacher views are not enabled | [D-18](D-18-audit-visibility.md) | College sponsor / privacy adviser | With D-06 | |
| D-19 | Device copy of an exam on shared PCs | Unsent answers and the exam text (no answer key, no token) are kept in the browser while an attempt runs, removed when it ends, swept after 3 days; labs use separate profiles or clear site data | [D-19-D-21](D-19-D-21-student-app.md), `STUDENT_APP.md` | College IT / privacy adviser | Before pilot | |
| D-20 | Languages in R1 | English only | [D-19-D-21](D-19-D-21-student-app.md) | College sponsor | Before pilot | |
| D-21 | One origin for the web app and the API | Served from one address through a reverse proxy (`TRUST_PROXY_HOPS` set correctly) | [D-19-D-21](D-19-D-21-student-app.md), `DEPLOY-CLIENT.md` | Technical lead | Before production | |

## Signing
A decision is binding when its owner writes name and date in the last column (or the college's own approval record is referenced there). Change the default in the system first if the approver chooses differently,
update the linked record, and keep the old text in git history. Do not start the pilot with an empty D-07 or D-06 row.
