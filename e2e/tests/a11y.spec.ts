import { expect, test } from '@playwright/test';
import { createLiveQuiz, scan, startExam, uiLogin, USERS } from './support';

test.describe('accessibility scan', () => {
  test('sign-in page', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await scan(page, 'sign-in');
  });

  test('student screens: quiz list, start page, exam', async ({ page, request }) => {
    const quiz = await createLiveQuiz(request, { title: `A11y exam ${Date.now()}` });
    await uiLogin(page, USERS.s2);
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
    await scan(page, 'student quiz list');
    await page.getByRole('listitem').filter({ hasText: quiz.title }).getByRole('link', { name: 'View and start' }).click();
    await expect(page.getByRole('button', { name: 'Start exam' })).toBeVisible();
    await scan(page, 'quiz start page');
    await startExam(page, quiz.title);
    await page.getByLabel('Right answer', { exact: true }).check();
    await scan(page, 'exam screen');
    await page.getByRole('button', { name: 'Submit exam' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await scan(page, 'submit confirmation');
    // Finish the exam: a running attempt makes student imports wait (by design), which the administrator journey would then wait for.
    await page.getByRole('dialog').getByRole('button', { name: 'Submit exam' }).click();
    await expect(page.getByRole('heading', { name: 'Your exam has been submitted' })).toBeVisible();
  });

  test('teacher screens: quiz list, question editor, quiz builder, quiz page, monitor, results', async ({ page, request }) => {
    const quiz = await createLiveQuiz(request, { title: `A11y teacher ${Date.now()}` });
    await uiLogin(page, USERS.teacher);
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
    await scan(page, 'teacher quiz list');
    await page.goto('/questions');
    await expect(page.getByRole('heading', { name: 'Question bank' })).toBeVisible();
    await scan(page, 'question bank');
    await page.goto('/questions/new');
    await expect(page.getByRole('heading', { name: 'New question' })).toBeVisible();
    await scan(page, 'question editor');
    await page.goto('/quizzes/new');
    await expect(page.getByRole('heading', { name: 'New quiz' })).toBeVisible();
    await scan(page, 'quiz builder');
    await page.goto(`/quizzes/${quiz.id}`);
    await expect(page.getByRole('heading', { name: quiz.title })).toBeVisible();
    await scan(page, 'quiz page');
    await page.goto(`/quizzes/${quiz.id}/monitor`);
    await expect(page.getByRole('heading', { name: quiz.title })).toBeVisible();
    await scan(page, 'live monitor');
    await page.goto(`/quizzes/${quiz.id}/results`);
    await expect(page.getByRole('heading', { name: /: results$/ })).toBeVisible();
    await scan(page, 'results');
  });
});
