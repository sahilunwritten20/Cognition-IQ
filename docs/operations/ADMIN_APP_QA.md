# Administrator app: manual QA checklist (before the pilot, and after changes to the administrator screens)

Use a staging system with one test department, class and a few test students. Keep a second browser window for the people you create.

## A. Sign-in and security
- [ ] A new administrator is forced to choose a password, then to **set up two-factor** (the setup key and a code from the phone), then signs in again with the code. Nothing else is reachable before that.
- [ ] A wrong authenticator code is explained; the same code cannot be used twice.
- [ ] On your own row in People there is no Deactivate, Reset password or Reset two-factor.
- [ ] A teacher or student who types `/users` or `/audit` in the address bar never sees these screens.

## B. College structure (in this order)
- [ ] Add a department (bad code `x` is explained; `cs` is stored as `CS`), an academic year (the suggestion follows today's date; end before start is explained), make it current, add a class, a division, a subject.
- [ ] Rename each; archive one: it disappears from lists and from new choices, "Show archived items" shows it greyed; nothing already linked to it breaks.
- [ ] The home page's checklist ticks off each step and points to the next.

## C. People
- [ ] Create a teacher (department required) and a HOD: the temporary password appears once, can be copied, and is gone after closing; that person's first sign-in forces a new password (and, for the HOD, two-factor).
- [ ] Search by part of a name and of a login ID, with capitals; searching `.*` or `(` shows nobody and no error.
- [ ] Approve and reject a pending account; deactivate (a reason is required) and reactivate; reset a password (new temporary password shown once; the old one stops working); reset a HOD's two-factor.
- [ ] Set a teacher's department; assign the teacher to subject + class + division; the teacher then sees that subject in the quiz builder.

## D. Student import
- [ ] Download the template; a file with the wrong header, semicolons, or no students is explained **before** upload.
- [ ] A file with one bad row (unknown class code) shows that row with its reason; the confirm button stays disabled until you tick "skip the rows with problems"; the good rows are created, the bad one is not.
- [ ] While the job runs the page updates by itself; start an exam in another quiz and check a second import waits until the exam is over.
- [ ] "Download the passwords (once)" explains it is once only; the CSV opens in Excel with Marathi/Hindi names intact; the button is gone afterwards and the page says the passwords were downloaded and are no longer stored.
- [ ] A student signs in with the temporary password and must choose their own.
- [ ] Reissue for a class, a division, an earlier import and a list of login IDs: each shows who is affected before anything changes, and the old passwords stop working only after confirmation.
- [ ] Retry works after a deliberately failed row; cancel works before the job runs.

## E. Enrolments and audit
- [ ] Move a student to another division and change a roll number; a quiz aimed at the old division no longer includes them.
- [ ] The audit log shows each action above in plain words with who did it; filtering by kind and by day works; **no password or key appears anywhere**; there is no button that can change or delete an entry.

## F. Accessibility and devices
- [ ] Everything works with the keyboard only; dialogs trap focus, close with Escape and return focus; tabs on College structure are reachable and announced as tabs.
- [ ] A tablet and a laptop at 200% zoom: wide tables scroll inside their frame.
- [ ] Screen reader smoke test (NVDA/VoiceOver): the People table, the import preview, and the one-time password box are announced sensibly.
Record the date, browsers and any failures in the pilot log.
