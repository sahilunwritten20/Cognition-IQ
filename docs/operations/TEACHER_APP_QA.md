# Teacher app: manual QA checklist (before the pilot, and after changes to the teacher screens)

Use a teacher with at least one subject/class/division assignment and a few students. Keep two browsers open: the teacher's and a student's (a private window).

## A. First login and roles
- [ ] A new teacher is forced to choose a password, then lands on "My quizzes". A new HOD is forced to choose a password, then to **set up two-factor**, then signs in with the code.
- [ ] A HOD sees "Quizzes of your department" with no "New quiz" button; opening a quiz shows no Edit / Publish / Pause / Close; the monitor and results show **no** extra-time, reopen, close or correction buttons; typing `/questions` shows "Page not found".

## B. Question bank
- [ ] Create a multiple-choice question (4 options, one correct), a true/false question, and one with only 2 options (blank rows ignored). Each appears in the list.
- [ ] Validation: no correct option, two correct, duplicate options (try different capitals/spaces), marks 0 or 1.234, empty text: each shows a clear message next to the field.
- [ ] Edit a question (change text, marks, an option, which option is correct, clear the topic). Open the same question in a second tab, save in tab 1, then save in tab 2: tab 2 explains it was changed elsewhere.
- [ ] Archive a question: it leaves the picker for new quizzes; a quiz that already uses it still works. Restore it.
- [ ] Search and filters (subject, type, difficulty, active/archived/all) and paging behave.

## C. Quiz builder and publishing
- [ ] New quiz: subject choice shows only your subjects; classes/divisions shown are only those you teach for that subject; changing the subject clears the choices.
- [ ] Add questions from the picker; reorder with Up/Down; override marks for one; the total updates; remove one.
- [ ] Set times: the list shows them in India time even if the computer is in another zone; "end before start" and "duration longer than the window" are explained.
- [ ] "Before you can publish" lists what is missing and disappears when complete; save the draft; reopen it: everything is as left.
- [ ] Publish: students in the chosen division see it at the right time; students of other divisions do not. With an access code: the code is shown ONCE, a refresh of the page does not show it again.
- [ ] Pause (new starts blocked, a running student unaffected), Resume, New access code (old code stops working), Unpublish before anyone starts (back to draft) and after a student started (refused with a clear message).

## D. Live monitor
- [ ] Counts and rows update on their own roughly every 10 s; students who start, answer and submit show correctly; a student who closes the browser becomes "No save for a while" after about 90 s.
- [ ] Switch to another tab for a minute and back: it refreshes at once; stop the API briefly: a calm "Cannot refresh right now" message, and it recovers by itself.
- [ ] **Extra time**: all, then only selected students; the student's timer rises within about 2 minutes; asking for 0 or 121 minutes is refused with a message.
- [ ] **Reopen** a submitted student: they see "Resume exam" with answers intact; refused after results are released.
- [ ] **Close attempts past their deadline** after the deadline; **Emergency close** (with a reason): the quiz closes, running students are submitted, the student sees "Your exam has ended".
- [ ] "Answers" opens a student's attempt with their choices against the key.

## E. Results
- [ ] The summary matches the table; students who never started are listed as "Did not start".
- [ ] "Download as CSV" opens correctly in Excel, including a Marathi/Hindi name and a name starting with `=`.
- [ ] Release is refused while attempts are running or being marked, and works after the quiz is over; choose "score only" then "score and answers" and check what the student sees.
- [ ] "Take results back" hides them again. Changing the visibility after release asks for a reason.
- [ ] **Correct the marking**: wrong key on one question: choose the right option, give a reason: scores change, history shows the earlier grade; after release the approver's name is required; "award everyone" on a faulty question works.

## F. Accessibility and devices
- [ ] Everything above works with the keyboard only; dialogs trap focus, close with Escape and return focus to the button that opened them.
- [ ] 200% zoom and a tablet in landscape: tables scroll sideways inside their frame, nothing is cut off.
- [ ] Screen reader smoke test (NVDA/VoiceOver): the quiz list table, the monitor's counts, and a dialog are announced sensibly.

Record the date, browsers and any failures in the pilot log.
