# Cognition IQ

Secure college-wide quiz and exam platform. See the Master Execution Guide v2.0 for the plan.
Status: **Step 12 - teacher and HOD web app, quality gates and operations** (browser tests, monitoring and alerts, go-live tracker, pilot plan). Admin screens: Step 13.

Status: **Step 12 - teacher and HOD web app** (question bank, quiz builder, live monitor with recovery controls, results and corrections). Admin screens: Step 13.

Status: **Step 11 - student web app** (sign-in, exam with autosave and a device copy, results). Teacher and admin screens: Steps 12-13.


## Prerequisites
Node 20+, Docker (for local MongoDB + Redis). The first `npm test` downloads a MongoDB binary
(needs internet once) for the in-memory test database.

## Run locally
```bash
npm install
docker compose up -d
cp server/.env.example server/.env     # then fill in every value (see comments in the file)
npm run dev:server                     # http://localhost:4000/ready
npm run dev:client                     # http://localhost:5173
```

## Create the first SUPER_ADMIN
Add to `server/.env` (temporarily): `SEED_ADMIN_LOGIN_ID`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD`
(12+ chars), then:
```bash
npm run seed:admin -w server
```
Remove the `SEED_*` lines afterwards. First login forces a password change and 2FA enrolment.

Keep **two** SUPER_ADMIN accounts (create the second from the admin API). Lost authenticator or
password? See `docs/operations/RUNBOOK-admin-recovery.md`.

## Hosting layout
The web app calls the API at `/api/v1` **on its own origin**, so serve both from ONE address through a reverse proxy (cookies are
`SameSite=Strict`). In development the Vite proxy does it. Outside development use https, `COOKIE_SECURE=true` and set
`TRUST_PROXY_HOPS` to the number of proxies in front of the API. Full guide with an Nginx example: `docs/operations/DEPLOY-CLIENT.md`.

## Go-live
`docs/operations/GO-LIVE-READINESS.md` maps the guide's go/no-go checklist to evidence and shows what is still open; `docs/decisions/DECISION_REGISTER.md` is the one-page sign-off sheet;
`docs/operations/PILOT-PLAN.md` is the pilot with its exit criteria. `scripts\verify-all.ps1` runs every automated check and writes one evidence file.

## Monitoring
Metrics, alert rules and what they mean: `docs/operations/MONITORING.md` (`METRICS_TOKEN` turns `GET /metrics` on; rules in `ops/prometheus/`).

## Tests in a browser
Logic, screen and browser tests, and the accessibility scan: `docs/operations/E2E_TESTING.md` (`npm run test:e2e`).

## Teacher and HOD web app
Screens, rules and the correction flow: `docs/architecture/TEACHER_APP.md`. Manual checklist: `docs/operations/TEACHER_APP_QA.md`.


## Student web app
Architecture, what happens in every failure (refresh, outage, extension, two tabs, time up): `docs/architecture/STUDENT_APP.md`.
Manual checklist to run before the pilot: `docs/operations/STUDENT_APP_QA.md`. Client tests: `npm test -w client`.

## Importing students
1. Download the template, fill it (only these columns are accepted: `loginId,name,rollNo,departmentCode,classCode,divisionName`).
2. Upload it, review the preview and any row errors, then confirm (`skipInvalid=true` imports just the valid rows).
3. Download the temporary passwords **once** (they are wiped after download or 24 h), hand them out in person.
Run big imports outside exam windows: in production set `IMPORT_WORKER=off` on the API and run the worker as its own
process (`npm run start:worker -w server`). Lost a passwords file? Use bulk reissue. Rows auto-delete after
`IMPORT_RETENTION_DAYS`. Details: `docs/architecture/ADR-003-import-jobs.md`, `docs/operations/RUNBOOK-imports.md`.

## Exam engine
Design, error codes and the client contract: `docs/architecture/EXAM_ENGINE.md`. Settings: `EXAM_GRACE_SECONDS` (default 15) and `SWEEPER`
(`inline` or `off`). In production run `npm run start:worker -w server` (import worker + deadline sweeper) and set `IMPORT_WORKER=off`, `SWEEPER=off`
on the API. Imports automatically wait while an exam is running.

## Results
Roster table, CSV, publication rules, the audited regrade and what students see: `docs/architecture/RESULTS.md`.
Setting: `DISPLAY_TIMEZONE` (default Asia/Kolkata) for CSV times; stored times stay UTC.

## Running a live exam
`docs/architecture/MONITOR.md` (what each control does) and `docs/operations/RUNBOOK-exam-day.md` (what to do when). Setting: `MONITOR_STALL_SECONDS` (default 90).

## Security
What is verified by tests, what CI enforces, and what is still OPEN (pen test, privacy review, hosting hardening, web app review):
`docs/security/SECURITY_REVIEW.md`. CI also runs dependency audit and secret scanning (`.github/workflows/security.yml`).

## Load testing and backups
Run the load scenarios on staging and prove no acknowledged answer is lost: `docs/operations/LOAD_TESTING.md` (k6 scripts in `load/k6`).
Backups and the restore drill with measured RPO/RTO: `docs/operations/BACKUP_RESTORE.md`. Report templates are next to them.

## Checks (same as CI)
```bash
npm run lint && npm run typecheck && npm test && npm run build
```

## API so far (`/api/v1`)
| Area | Endpoints |
|---|---|
| Auth (public) | `POST /auth/register`, `/auth/login`, `/auth/2fa/verify`, `/auth/refresh`, `/auth/logout` |
| Auth (bearer) | `GET /auth/me`, `POST /auth/change-password`, `/auth/2fa/setup`, `/auth/2fa/enable` |
| Admin (SUPER_ADMIN) | `GET/POST /admin/users`, `POST /admin/users/:id/{approve,reject,deactivate,activate,reset-password,reset-2fa}` |

| Academics reads (SUPER_ADMIN; HOD = own department only) | `GET /academics/{departments,years,classes,divisions,subjects,enrollments,teaching-assignments}` |
| Academics writes (SUPER_ADMIN) | `POST /academics/{departments,years,classes,divisions,subjects,enrollments,teaching-assignments}`, `PATCH .../:id`, `POST .../:id/archive`, `POST /academics/years/:id/set-current`, `POST /academics/teaching-assignments/:id/revoke`, `PATCH /academics/staff/:id/department` |
| Teacher | `GET /academics/teaching-assignments/mine` |

| Student import (SUPER_ADMIN) | `GET /imports/students/template`, `POST /imports/students` (raw `text/csv` body, optional `?academicYearId=`), `GET /imports`, `GET /imports/:id`, `GET /imports/:id/rows`, `POST /imports/:id/{confirm,retry,cancel}`, `POST /imports/:id/credentials/export` (one-time), `POST /imports/credentials/reissue` (fresh passwords for a set of students) |

| Question bank (TEACHER; SUPER_ADMIN read-only, audited) | `GET/POST /questions`, `GET /questions/my-subjects`, `GET/PATCH /questions/:id`, `POST /questions/:id/{archive,restore}` |

| Quizzes (TEACHER own; HOD and SUPER_ADMIN read-only) | `GET/POST /quizzes`, `GET/PATCH /quizzes/:id`, `GET /quizzes/:id/eligible-students`, `POST /quizzes/:id/{publish,unpublish,pause,resume,close,code/regenerate}` |
| Student | `GET /student/quizzes` (eligible quizzes with availability and reasons) |

| Exam engine (STUDENT) | `POST /student/quizzes/:id/start`, `GET /student/attempts/:id`, `PUT /student/attempts/:id/answers` (cumulative autosave), `POST /student/attempts/:id/submit` |

| Results (TEACHER own; HOD/SUPER_ADMIN read-only) | `GET /quizzes/:id/results`, `GET /quizzes/:id/results/export` (CSV) |
| Results actions (TEACHER own) | `POST /quizzes/:id/{finalize-expired,results/publish,results/unpublish,results/visibility,regrade,regrade/resume}`, `GET /quizzes/:id/attempts/:attemptId` |
| Released results (STUDENT) | `GET /student/results`, `GET /student/quizzes/:id/result` |

| Live monitor (TEACHER own; HOD/SUPER_ADMIN read-only) | `GET /quizzes/:id/monitor` (poll every ~10 s; `?view=summary` for counts only) |
| Recovery (TEACHER own; SUPER_ADMIN for the emergency ones) | `POST /quizzes/:id/extend`, `POST /quizzes/:id/emergency-close`, `POST /quizzes/:id/attempts/:attemptId/reopen` (teacher only) |
| Audit log (SUPER_ADMIN, read-only) | `GET /audit` |

Cookie-based endpoints need the header `X-Requested-With: cognition-iq` (CSRF defence).
Errors use `{ error: { code, message, requestId, details? } }`.

## Rules
- Branch + pull request only; CI must be green. Never commit secrets.
- Record decisions in `docs/decisions/` and architecture in `docs/architecture/`.
