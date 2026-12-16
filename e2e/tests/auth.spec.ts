import { expect, test } from '@playwright/test';
import { USERS, uiLogin } from './support';

test.describe('signing in', () => {
  test.describe.configure({ retries: 0 }); // one test changes a password for good: repeating it would fail for a different reason
  test('a wrong password is explained, and a right one opens the quiz list', async ({ page }) => {
    await uiLogin(page, { loginId: USERS.s1.loginId, password: 'not-the-password' });
    await expect(page.getByRole('alert')).toContainText('Invalid login ID or password');
    await page.getByLabel('Password').fill(USERS.s1.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
  });

  test('the session survives a page refresh, and signing out ends it', async ({ page }) => {
    await uiLogin(page, USERS.s1);
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible(); // nothing reachable without signing in again
  });

  test('a student with a college-issued password must choose their own before anything else', async ({ page }) => {
    await uiLogin(page, USERS.fresh);
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await page.goto('/results'); // trying to wander off
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();

    await page.getByLabel('Password you were given').fill(USERS.fresh.password);
    await page.getByLabel('New password', { exact: true }).fill('My-Own-Password-2026');
    await page.getByLabel('New password again').fill('My-Own-Password-2026');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();

    // The password they were given no longer works; the new one does.
    await page.getByRole('button', { name: 'Sign out' }).click();
    await uiLogin(page, USERS.fresh);
    await expect(page.getByRole('alert')).toContainText('Invalid login ID or password');
    await page.getByLabel('Password').fill('My-Own-Password-2026');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
  });
});
