import { expect, test } from '@playwright/test';
import { totpCode } from '../../server/src/common/totp';
import { uiLogin, USERS } from './support';

// An administrator without two-factor must set it up before anything else, then sign in with the code.
// No retries: enrolling can only happen once for this account.
test.describe.configure({ retries: 0 });
test('a new administrator is forced to set up two-factor sign-in, and can then sign in with the code', async ({ page }) => {
  test.slow(); // a one-time code cannot be used twice: signing in needs the NEXT 30-second code
  await uiLogin(page, USERS.admin2);
  await expect(page.getByRole('heading', { name: 'Set up two-factor sign-in' })).toBeVisible();
  await page.goto('/users'); // trying to wander off
  await expect(page.getByRole('heading', { name: 'Set up two-factor sign-in' })).toBeVisible();

  await page.getByRole('button', { name: 'Show my setup key' }).click();
  const key = ((await page.getByLabel('Setup key').textContent()) ?? '').replace(/\s+/g, '');
  expect(key.length).toBeGreaterThanOrEqual(16);
  const enrolledAt = Date.now();
  await page.getByLabel('6-digit code').fill(totpCode(key, enrolledAt));
  await page.getByRole('button', { name: 'Turn on two-factor sign-in' }).click();
  await expect(page.getByText('Two-factor sign-in is now on')).toBeVisible();
  await page.getByRole('button', { name: 'Sign in again' }).click();

  await page.getByLabel('Login ID').fill(USERS.admin2.loginId);
  await page.getByLabel('Password').fill(USERS.admin2.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByLabel('Authenticator code')).toBeVisible();
  // The code used to enrol is spent: wait for the next 30-second step.
  await expect.poll(() => Math.floor(Date.now() / 30_000), { timeout: 40_000, intervals: [1000] }).toBeGreaterThan(Math.floor(enrolledAt / 30_000));
  await page.getByLabel('Authenticator code').fill(totpCode(key, Date.now()));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Administrator' })).toBeVisible();
});
