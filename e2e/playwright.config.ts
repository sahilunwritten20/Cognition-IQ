import { defineConfig, devices } from '@playwright/test';

// Starts the real API (in-memory database, fixed accounts: server/tests/e2e-server.ts) and the real client (Vite), then drives them in a browser.
// One worker, in order: the tests share one database and create their own quizzes.
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'en-IN', timezoneId: 'Asia/Kolkata' },
  webServer: [
    { command: 'npm run e2e:server -w server', url: 'http://localhost:4000/health', reuseExistingServer: !process.env.CI, timeout: 180_000, stdout: 'pipe', stderr: 'pipe' },
    { command: 'npm run dev -w client', url: 'http://localhost:5173', reuseExistingServer: !process.env.CI, timeout: 120_000 },
  ],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // The exam is the screen most likely to be used on a phone: run its tests on a phone-sized browser too.
    { name: 'phone', testMatch: /student-exam\.spec\.ts/, use: { ...devices['Pixel 7'] } },
  ],
});
