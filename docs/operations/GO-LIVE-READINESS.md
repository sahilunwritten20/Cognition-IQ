# Go-live readiness tracker

Mapped line by line to the guide's **Section 19: Final go/no-go checklist**. The guide's principle: *"Do not call Cognition IQ production-ready because code is deployed.
Call it ready only when agreed requirements are implemented, security and reliability tests pass, recovery is rehearsed, and a real pilot has been accepted."*

**Status key:** `VERIFIED` = you ran the tests and they passed (Steps 1-10). `BUILT` = implemented with tests, but the tests have not been run by you yet (Steps 11-12c: run `scripts\verify-all.ps1`).
`OPEN` = needs people, a provider or a real event: code cannot do it. Update this file as evidence arrives; archive the `verify-*.txt` files it produces under `docs/operations/evidence/`.

## Product and policy (all OPEN: decisions by people)
| Checklist item | Evidence / where | Status | Owner | Date |
|---|---|---|---|---|
| R1 scope and role responsibilities approved | Guide Section 2; `docs/architecture/*` | OPEN | Sponsor | |
| D-01 to D-05, D-11, D-12, D-15 approved | `docs/decisions/DECISION_REGISTER.md` (signature column) | OPEN | Named owners | |
| Pilot class, teacher and sponsor confirmed; **D-07 named** | Register D-07; a pilot class roster CSV is still needed | OPEN | Sponsor | |
| **D-06 privacy/retention and D-08 language/accessibility reviewed** | Register D-06 (DPDP Act, minors), D-08; `SECURITY_REVIEW.md` item 2 | OPEN | College admin + privacy adviser | |

## Engineering
| Checklist item | Evidence / where | Status | Owner | Date |
|---|---|---|---|---|
| Client and API build from a clean checkout | `scripts\verify-all.ps1` (npm ci, typecheck, lint, test, build); `.github/workflows/ci.yml` | Server VERIFIED; client build BUILT | Tech lead | |
| Auth, permission matrix and response allow-list tests pass | `server/tests/security.test.ts` (route sweeps), `auth.test.ts`, module tests; `client/tests/static.test.ts` | Server VERIFIED (745 tests at Step 9); client BUILT | Tech lead | |
| Academic setup, imports, assignments, question and quiz flows work | Server module tests, `e2e.test.ts` (API, all roles); browser: `e2e/tests/admin-journey.spec.ts`, `teacher-journey.spec.ts`; manual: `ADMIN_APP_QA.md`, `TEACHER_APP_QA.md` | API VERIFIED; screens and browser BUILT | Tech lead | |
| Start, snapshot, autosave, resume, deadline, sweeper, submit and grading work | `attempts.test.ts`, `e2e.test.ts`; `client/tests` (autosave engine, exam screen); `e2e/tests/student-exam.spec.ts` | API VERIFIED; client and browser BUILT | Tech lead | |
| Monitoring and recovery actions are audited | `monitor.test.ts` (extend, reopen, emergency close, audit viewer); `metrics-endpoint.test.ts` (audit-failure counter) | VERIFIED (monitor); BUILT (metrics) | Tech lead | |

## Quality and operations
| Checklist item | Evidence / where | Status | Owner | Date |
|---|---|---|---|---|
| End-to-end flow succeeds on staging | `docs/operations/E2E_TESTING.md` (browser suite runs locally and in CI); **repeat on the staging server by hand with `STUDENT_APP_QA.md` and `TEACHER_APP_QA.md`** | OPEN | QA + pilot teacher | |
| Security and concurrency tests pass; **load evidence supports the agreed capacity** | Security tests above; `LOAD_TESTING.md` scripts and `load:verify` are ready; **the measured report (`LOAD_REPORT_TEMPLATE.md`) does not exist yet** | OPEN | Tech lead | |
| Backup restore and runbooks rehearsed; incident contacts named | `BACKUP_RESTORE.md` + `restore:check` ready; runbooks exist; **no drill has been done and the contacts in `RUNBOOK-exam-day.md` are blank** | OPEN | Tech lead + sponsor | |
| Production HTTPS, secure cookies, unique secrets, least-privilege database access, monitoring and alerts verified | The server refuses to start without https/secure cookies and with weak or repeated secrets; `DEPLOY-CLIENT.md`; `MONITORING.md` + `ops/prometheus/` are ready; **hosting hardening, a secrets manager, a database role with least privilege and live alert delivery are not done** | OPEN | Tech lead + IT | |
| SUPER_ADMIN secured with 2FA; no shared default password remains | Enforced by the application (mandatory 2FA, forced password change, two-admin recovery); **verify on the real system and create the second administrator** | OPEN | Tech lead | |
| Pilot sign-off and release approval archived | `PILOT-PLAN.md` (exit criteria and sign-off sheet) | OPEN | Sponsor | |

## Before real student data (the guide's hard gates)
- [ ] D-06 signed (privacy review, including whether any students are minors).
- [ ] D-07 named.
- [ ] Independent penetration test of the deployed staging system (`SECURITY_REVIEW.md` item 1).
- [ ] Secrets manager in place; `TWO_FACTOR_ENCRYPTION_KEY` backed up under seal.
- [ ] Encrypted backups running; one restore drill done and recorded.

## What the assistant could NOT verify (so it is not claimed)
Anything that needs the code to run: the client tests, type-check, lint and build; the screen (jsdom) tests; the browser end-to-end and accessibility scan; the metrics integration tests;
k6 and the restore drill. All are written and, where possible, partly checked, but only your run turns them into evidence. Run `scripts\verify-all.ps1` and send me the summary.
Real screen-reader testing, real phones on real networks, and the college's own data are also outside what code can prove.

## Sign-off (from the guide)
| Role | Name | Decision / date |
|---|---|---|
| Product owner | | |
| Technical lead | | |
| Pilot teacher | | |
| College go-live approver | | |
