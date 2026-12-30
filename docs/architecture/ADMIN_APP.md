# Administrator web app (Step 13)

Same stack as the student and teacher apps. The administrator screens are a **separate, lazily loaded chunk** (`routes/AdminRoutes.tsx`): nobody else downloads them
(enforced by `client/tests/static.test.ts`). Every screen is for `SUPER_ADMIN` only; the server enforces that on every call, and the route sweep in `security.test.ts` proves it.

## Screens
| Route | Screen | What it does |
|---|---|---|
| `/` | Administrator home | A **setup checklist** in the right order (department, academic year, classes, divisions, subjects, teachers, assignments, students) with the next step highlighted; pending approvals; the latest import |
| `/users` | People | Filter by role and status, **search by name or login ID**; create staff accounts; approve or reject pending accounts; deactivate and reactivate; reset a password; reset two-factor; set a staff member's department |
| `/structure` | College structure | Five tabs: departments, academic years (make one current), classes, divisions, subjects. Add, rename, archive; "show archived" |
| `/assignments` | Teaching assignments | Assign a teacher to subject + class + division (choices narrow to the teacher's department and the class's divisions); end an assignment |
| `/enrollments` | Enrolments | Filter by class and division; correct one student (division, roll number); enrol a late joiner |
| `/imports`, `/imports/new`, `/imports/:id`, `/imports/reissue` | Student imports | Template download, file pre-check, **check before anything is created**, confirm, live progress, retry, cancel, the **one-time temporary-password download**, password reissue |
| `/audit` | Audit log | Read-only, newest first; filter by kind of action, dates (whole days in India time) and one item's id |
Staff of other roles never see these screens (they get their own app); HOD and administrators first meet the **two-factor setup** screen (mandatory).

## Rules the screens follow
- **The server is the authority.** Forms (`core/adminForms.ts`, `core/importView.ts`) mirror its rules only to explain problems early; every server refusal is shown in plain words, with field-level details mapped back to the fields.
- **Nothing is ever deleted.** Structure items are archived (hidden from new choices, history kept); accounts are deactivated, not erased.
- **Reasons.** Rejecting, deactivating, resetting two-factor and reissuing passwords ask for a reason that goes to the audit log.
- **No self-service foot-guns.** An administrator cannot deactivate, reset the password of, or reset the two-factor of **themselves** from the screen (the server also refuses).
- **Temporary passwords are shown once** (account creation, password reset) in a copy-once box that disappears when closed; the student-import passwords are downloaded **once** from a job, after a confirmation that says so. They are never stored in the page and never appear in the audit log (a defensive filter hides anything in an audit summary that looks like a secret, and a browser test checks the audit page never contains one).
- **Imports are safe by design:** the file is checked first (nothing is created); a file with problem rows cannot be confirmed unless the administrator ticks "skip the rows with problems"; the job runs in the background (the page checks every 3 seconds) and **waits while an exam is running**; failed rows can be retried; the CSV is saved with a byte-order mark so Excel keeps Marathi/Hindi names.
- **Search is literal.** What is typed into a search box is matched as plain text on the server (escaped before it becomes a pattern), so `.*` or `(` find nothing and break nothing.

## Setup order (what the home page guides)
1. A department. 2. The current academic year (the Indian year runs June to May; the form suggests it). 3. Classes (department + year). 4. Divisions (every class needs one). 5. Subjects.
6. Teacher accounts (a department is required). 7. Teaching assignments. 8. Import the class lists. Then teachers can build quizzes.

## Not in this release
Bulk edit of users, audit export, self-service password reset (R2: administrators reset), HOD and teacher views of the audit log (D-18), editing a student's own details (name, login ID: re-import or contact the developer), more than 100 items in one structure list or 100 teachers in the assignment dialog (paging is in the lists, not yet in the dialog),
and cross-listing a student in two classes of one year (D-14).
Test coverage: form and import logic (`client/tests/adminLogic.test.ts`), the screens (`client/tests/ui/admin-ui.test.tsx`), the server search (`server/tests/admin-search.test.ts`), the whole journey and the accessibility scan in a browser (`e2e/tests/admin-journey.spec.ts`, `two-factor.spec.ts`), and `docs/operations/ADMIN_APP_QA.md`.
