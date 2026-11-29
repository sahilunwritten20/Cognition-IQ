# Student app: manual QA checklist (run before the pilot, and after any change to the exam screen)

The logic is covered by automated tests; the screens are not. Use the seeded load-test data or a small test class. Tick each line. Use Chrome DevTools (F12) > Network for throttling.

## A. Sign-in and first login
- [ ] A student with a temporary password is forced to the "Choose a new password" page and cannot open any other page (try typing `/results` in the address bar).
- [ ] Wrong password shows a plain message; 10 wrong attempts lock the account (message, not a crash).
- [ ] After choosing a password the quiz list opens; reloading the page keeps the session; **Sign out** returns to the sign-in page.

## B. Quiz list and start
- [ ] A live quiz shows "View and start"; a future quiz shows "This quiz has not started yet."; a paused one shows the paused message.
- [ ] A quiz with an access code rejects a wrong code with a clear message, accepts the right one.
- [ ] Start is impossible without ticking the instructions box. Double-clicking Start creates ONE attempt.

## C. Exam basics
- [ ] Choose, change and clear an answer; the navigator turns green for answered questions; Previous/Next work; the whole exam can be done with the keyboard only (Tab, arrows on radio buttons, Space, Enter).
- [ ] "Saving..." changes to "All answers saved" within about 3 seconds; the teacher's monitor shows the student as running.
- [ ] Submit shows the correct answered/unanswered counts; Escape closes the dialog; after submitting, the page says so and the quiz list no longer offers Resume.

## D. Failures (the point of this app)
- [ ] **Refresh** mid-exam (F5): the exam returns with all answers; the timer is the same as before the refresh.
- [ ] **Close the tab** and reopen the site: sign in, **Resume**: answers and time are right.
- [ ] **Go offline** (DevTools > Network > Offline) and answer 3 questions: the banner says answers are kept on the device; go **online**: they are sent within seconds (check the teacher's monitor or reload and see them).
- [ ] **Offline, then refresh the page**: "Cannot reach the server" with **Continue my exam**; answer a question; go online: it syncs (you may need to press Try again once, then Resume).
- [ ] **Stop the API** for 60 seconds while answering, then start it: no answer lost, banner clears.
- [ ] **Two tabs** on the same attempt: answer in both; one eventually shows a clear error; no crash; after closing one tab the other keeps working.
- [ ] **Change the PC clock** an hour forward and back: the timer does not jump or give extra time.
- [ ] **Laptop sleep** for 5 minutes mid-exam, then wake: the timer is right within a few seconds.
- [ ] Teacher **extends** time by 5 minutes: the timer goes up within 2 minutes (or immediately after the next answer); at zero with an extension pending, the exam does NOT submit.
- [ ] Let the time **run out** with unanswered questions and some unsent answers (go offline for the last minute): "Submitting..." retries; when online, the exam is submitted with the saved answers; the teacher's results show it as auto-submitted.
- [ ] Teacher **emergency-closes** the quiz: within a few seconds of the next save the student sees "Your exam has ended".
- [ ] Teacher **reopens** a submitted attempt: the student's quiz list shows **Resume exam** and the answers are intact.

## E. Results
- [ ] Before publication: "No results have been released yet." After publication (score only): score and pass/fail, no answers. (score and answers): the review shows the student's own choice and the correct answer per question.

## F. Devices and accessibility
- [ ] A phone (portrait) and a tablet: nothing is cut off; touch targets are easy; the exam is usable one-handed.
- [ ] 200% browser zoom: usable. Windows High Contrast / forced colours: usable.
- [ ] With a screen reader (NVDA on Windows, VoiceOver on iOS/macOS, TalkBack on Android): sign in, start, answer 3 questions, hear the "5 minutes remaining" announcement, submit. Note anything unclear.
- [ ] Run the browser's Lighthouse accessibility audit on the sign-in page, quiz list and exam page: no critical findings.

Record the date, the browser/device list and any failures in the pilot log.
