# Pilot plan (guide Phase 13)

**Purpose:** prove, with one real class and real exams, that the system is acceptable, before any wider rollout. A pilot is not a demo: it has exit criteria and a decision.
All numbers below are PROPOSED for the sponsor to change.

## Before the pilot (gates)
- [ ] D-06 signed, **D-07 named**, D-15 named support contacts written into `RUNBOOK-exam-day.md`; D-01 to D-05, D-11, D-12 signed.
- [ ] Pilot class, division, subject(s), teacher and a **sample roster CSV** received (about 100 students); the login-ID format confirmed (D-10).
- [ ] Staging mirrors production; `scripts\verify-all.ps1` all PASS; the manual checklists `STUDENT_APP_QA.md` and `TEACHER_APP_QA.md` done on staging.
- [ ] Load test run on staging and the report accepted (`LOAD_TESTING.md`); one restore drill recorded (`BACKUP_RESTORE.md`).
- [ ] Monitoring delivering to named people (`MONITORING.md`); two SUPER_ADMIN accounts with 2FA.
- [ ] Students and the teacher briefed; a one-page student guide (sign in, choose a password, what "All answers saved" means, what to do if the page closes: sign in and choose Resume).

## Sequence
1. **Import and set up** (admin, a day or more before): import the roster outside any exam window, hand out the one-time passwords (D-06: treat the export file as a secret and delete it after use), students sign in and choose passwords **early** (this is also the pre-login window that avoids a login rush).
2. **Dry run** (a short, ungraded quiz, in the real room on the real devices and Wi-Fi): everyone signs in, starts, answers 5 questions, submits. Deliberately try: refresh, a Wi-Fi drop, a phone. Fix what appears. The teacher practises extra time, reopen and emergency close on this dry run.
3. **First real quiz** (low stakes, 20-30 minutes). Follow `RUNBOOK-exam-day.md` exactly; the technical lead present; every interruption written in the log below.
4. **Review**, fix, then a **second, longer quiz** (the real use: 30-60 minutes, results released with the chosen visibility), and one **result correction** exercise if a real key problem occurs (otherwise rehearse it on a copy).
5. **Pilot report and decision** (below).

## Exam-day log (one per quiz)
| Time | What happened (who, which student/device, error text) | Action taken | Resolved? | Lost data? |
|---|---|---|---|---|
| | | | | |

Also record: students expected / signed in / started / submitted / auto-submitted; any extra time or reopen granted (the system keeps the audit trail); support requests; the teacher's own notes.

## After every quiz (the reconciliation, 15 minutes)
- In the results table: **enrolled = completed + did not start + not finished**, and "being marked" is zero.
- Spot-check 5 students' answers in the teacher's "Answers" view against what they remember or a printed copy.
- Review the audit log for the quiz (`GET /audit?targetId=<quizId>` as SUPER_ADMIN): every extension, reopen, close and release has a reason.
- Back up before and after (`BACKUP_RESTORE.md`).

## Exit criteria (PROPOSED)
| # | Criterion | Evidence |
|---|---|---|
| 1 | **No student lost an answer the screen had shown as saved**, in any quiz | Exam-day logs; spot checks; reconciliation |
| 2 | Every attempt was graded exactly once and the scores reconcile with the roster | Results table |
| 3 | No sev1 incident without a documented, rehearsed recovery; every sev2 explained | Log + alerts history |
| 4 | Students could take the exam unaided: at least 90% needed no help beyond the briefing | Support request count |
| 5 | The teacher ran a quiz, extra time, a reopen and a result release without developer help | Teacher's report |
| 6 | Autosave p95 under 500 ms and no autosave error alert during the real quizzes | Monitoring |
| 7 | Backup restored in a drill within the agreed RPO/RTO (15 / 60 minutes proposed) | Drill record |
| 8 | The accessibility findings (QA checklists, scan) are fixed or accepted by the college | QA records |
| 9 | Privacy: no real student data outside the agreed systems; export files deleted | D-06 adviser |

## Decision and sign-off
- **Go** (one department): all criteria met, signatures below, release approval archived.
- **Go with conditions:** criteria 4 or 8 partly met with a dated fix list.
- **No-go:** criterion 1, 2 or 9 failed, or a sev1 without recovery: fix, repeat the pilot.

| Role | Name | Decision / date |
|---|---|---|
| Product owner | | |
| Technical lead | | |
| Pilot teacher | | |
| College go-live approver | | |
