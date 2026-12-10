import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createLiveQuiz, startExam, uiLogin, USERS } from './support';

/**
 * Automated accessibility scan (WCAG 2.1 A and AA rules) of every main screen. It catches roughly a third of real problems: missing labels,
 * contrast, names, roles, landmarks. It does NOT replace testing with a screen reader (docs/operations/STUDENT_APP_QA.md section F).
 * Serious and critical findings fail the run; moderate and minor ones are listed in the report.
 */
async function scan(page: Page, name: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const describe = (v: (typeof results.violations)[number]) => `${v.id} (${v.impact}): ${v.help} - ${v.nodes.length} element(s), e.g. ${String(v.nodes[0]?.target)}`;
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const minor = results.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical');
  for (const v of minor) test.info().annotations.push({ type: `a11y-${name}`, description: describe(v) });
  expect(blocking.map(describe), `accessibility problems on ${name}`).toEqual([]);
}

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
