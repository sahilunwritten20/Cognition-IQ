import { expect, test } from '@playwright/test';
import { answerAllCorrectly, authHeaders, createLiveQuiz, resultRows, startExam, submitExam, timerSeconds, uiLogin, USERS } from './support';

// The promises the exam screen makes (docs/architecture/STUDENT_APP.md), checked in a real browser against the real API.
test.describe('a student taking an exam', () => {
  test('answers, sees the answers saved, submits, and the teacher sees the full score', async ({ page, request }) => {
    const quiz = await createLiveQuiz(request, { title: `Happy path ${Date.now()}` });
    await uiLogin(page, USERS.s1);
    await startExam(page, quiz.title);
    await answerAllCorrectly(page, 4);
    await expect(page.getByText('All answers saved')).toBeVisible();
    await submitExam(page);
    await expect(page.getByRole('heading', { name: 'Your exam has been submitted' })).toBeVisible();
    const row = (await resultRows(request, quiz.id, quiz.token)).find((r) => r.student.loginId === USERS.s1.loginId);
    expect(row?.score).toBe(4);
  });

  test('a refresh in the middle brings the answers back and the timer carries on (not restarted)', async ({ page, request }) => {
    const quiz = await createLiveQuiz(request, { title: `Refresh ${Date.now()}` });
    await uiLogin(page, USERS.s1);
    await startExam(page, quiz.title);
    await page.getByLabel('Right answer', { exact: true }).check();
    await expect(page.getByText('All answers saved')).toBeVisible();
    const before = await timerSeconds(page);
    await page.reload();
    await expect(page.getByLabel('Right answer', { exact: true })).toBeChecked();
    const after = await timerSeconds(page);
    expect(after).toBeLessThanOrEqual(before);
    expect(after).toBeGreaterThan(before - 60); // a few seconds passed, nothing like a restart to 30:00
    expect(after).toBeLessThan(30 * 60);
  });

  test('a lost connection loses nothing: the answer is kept, then sent when the connection returns', async ({ page, request, context }) => {
    const quiz = await createLiveQuiz(request, { title: `Offline ${Date.now()}` });
    await uiLogin(page, USERS.s1);
    await startExam(page, quiz.title);
    await context.setOffline(true);
    await page.getByLabel('Wrong answer 2', { exact: true }).check();
    await expect(page.getByText(/Connection problem|No connection/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Wrong answer 2', { exact: true })).toBeChecked(); // still what the student chose
    await context.setOffline(false);
    await expect(page.getByText('All answers saved')).toBeVisible({ timeout: 40_000 });
    await page.reload(); // proof that the SERVER has it
    await expect(page.getByLabel('Wrong answer 2', { exact: true })).toBeChecked();
  });

  test('time added by the teacher appears on the student\'s timer', async ({ page, request }) => {
    const quiz = await createLiveQuiz(request, { title: `Extension ${Date.now()}`, durationMinutes: 30 });
    await uiLogin(page, USERS.s1);
    await startExam(page, quiz.title);
    expect(await timerSeconds(page)).toBeLessThan(30 * 60 + 1);
    const r = await request.post(`/api/v1/quizzes/${quiz.id}/extend`, { headers: authHeaders(quiz.token), data: { scope: 'all', minutes: 10, reason: 'e2e: lab power cut' } });
    expect(r.ok()).toBeTruthy();
    // The screen learns of it at its next save or check; coming back to the tab triggers the check at once.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => timerSeconds(page), { timeout: 20_000 }).toBeGreaterThan(38 * 60);
  });

  test('when the teacher closes the exam, the student is told at the next save', async ({ page, request }) => {
    const quiz = await createLiveQuiz(request, { title: `Emergency ${Date.now()}` });
    await uiLogin(page, USERS.s1);
    await startExam(page, quiz.title);
    await page.getByLabel('Right answer', { exact: true }).check();
    await expect(page.getByText('All answers saved')).toBeVisible();
    const r = await request.post(`/api/v1/quizzes/${quiz.id}/emergency-close`, { headers: authHeaders(quiz.token), data: { reason: 'e2e: fire alarm' } });
    expect(r.ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Wrong answer 1', { exact: true }).check();
    await expect(page.getByRole('heading', { name: 'Your exam has ended' })).toBeVisible({ timeout: 20_000 });
  });

  test('when the time runs out the exam is submitted with the saved answers', async ({ page, request }) => {
    test.slow(); // one real minute
    const quiz = await createLiveQuiz(request, { title: `Time up ${Date.now()}`, durationMinutes: 1 });
    await uiLogin(page, USERS.s1);
    await startExam(page, quiz.title);
    await page.getByLabel('Right answer', { exact: true }).check();
    await expect(page.getByText('All answers saved')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Your exam has been submitted|Time was up|Your exam has ended/ })).toBeVisible({ timeout: 120_000 });
    await expect.poll(async () => (await resultRows(request, quiz.id, quiz.token)).find((r) => r.student.loginId === USERS.s1.loginId)?.score, { timeout: 20_000 }).toBe(1);
  });
});
