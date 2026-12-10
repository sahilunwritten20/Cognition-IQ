import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const USERS = {
  teacher: { loginId: 'e2e.teacher', password: 'Teacher-Pass-2026' },
  s1: { loginId: 'e2e.s1', password: 'Student-Pass-2026', name: 'Asha Patil' },// Fixed dummy E2E credential.
  s2: { loginId: 'e2e.s2', password: 'Student-Pass-2026', name: 'Bhavesh Kulkarni' },// Fixed dummy E2E credential.
  fresh: { loginId: 'e2e.new', password: 'Temp-Pass-2026' },
};
type Account = { loginId: string; password: string };

/** Headers a legitimate browser client sends to the API. */
const HEADERS = { 'X-Requested-With': 'cognition-iq', Origin: 'http://localhost:5173' };

export async function apiToken(request: APIRequestContext, u: Account): Promise<string> {
  const r = await request.post('/api/v1/auth/login', { headers: HEADERS, data: { loginId: u.loginId, password: u.password } });
  expect(r.ok(), `API login of ${u.loginId}`).toBeTruthy();
  return ((await r.json()) as { accessToken: string }).accessToken;
}
export const authHeaders = (token: string) => ({ ...HEADERS, Authorization: `Bearer ${token}` });

/** The teacher creates and publishes a quiz through the API (fast set-up for tests whose subject is the student side). */
export async function createLiveQuiz(request: APIRequestContext, opts: { title?: string; durationMinutes?: number; questions?: number } = {}): Promise<{ id: string; title: string; token: string }> {
  const token = await apiToken(request, USERS.teacher);
  const h = authHeaders(token);
  const mine = (await (await request.get('/api/v1/academics/teaching-assignments/mine', { headers: h })).json()) as { items: Array<{ subject: { id: string }; class: { id: string }; division: { id: string } }> };
  const a = mine.items[0];
  if (!a) throw new Error('the seeded teacher has no assignment');
  const bank = (await (await request.get(`/api/v1/questions?subjectId=${a.subject.id}&status=active&pageSize=100`, { headers: h })).json()) as { items: Array<{ id: string }> };
  const now = Date.now();
  const title = opts.title ?? `E2E quiz ${now}`;
  const created = await request.post('/api/v1/quizzes', {
    headers: h,
    data: {
      title, subjectId: a.subject.id, targets: [{ classId: a.class.id, divisionId: a.division.id }],
      items: bank.items.slice(0, opts.questions ?? 4).map((q) => ({ questionId: q.id })),
      startAt: new Date(now - 5 * 60_000).toISOString(), endAt: new Date(now + 3 * 3_600_000).toISOString(),
      durationMinutes: opts.durationMinutes ?? 30, maxAttempts: 1, accessMode: 'scheduled', resultVisibility: 'score_and_answers', passMarks: 2,
    },
  });
  expect(created.status(), 'create quiz').toBe(201);
  const quiz = (await created.json()) as { id: string };
  const pub = await request.post(`/api/v1/quizzes/${quiz.id}/publish`, { headers: h, data: {} });
  expect(pub.ok(), 'publish quiz').toBeTruthy();
  return { id: quiz.id, title, token };
}

export async function uiLogin(page: Page, u: Account): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Login ID').fill(u.loginId);
  await page.getByLabel('Password').fill(u.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** From the student's quiz list: open the quiz, tick the box, press Start. */
export async function startExam(page: Page, title: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('listitem').filter({ hasText: title }).getByRole('link', { name: 'View and start' }).click();
  await page.getByLabel(/I have read the instructions/).check();
  await page.getByRole('button', { name: 'Start exam' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
}

/** The timer as seconds ("29:41" -> 1781, "1:00:00" -> 3600). */
export async function timerSeconds(page: Page): Promise<number> {
  const text = (await page.getByRole('timer').textContent()) ?? '';
  const parts = text.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return Number.NaN;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** Chooses "Right answer" on each of the questions, one after the other. */
export async function answerAllCorrectly(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await page.getByLabel('Right answer', { exact: true }).check();
    if (i < count - 1) await page.getByRole('button', { name: 'Next' }).click();
  }
}

export async function submitExam(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Submit exam' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit exam' }).click();
}

/** "2026-11-20T09:00": the wall-clock time in the college time zone, `offsetMs` from now (what a datetime-local box expects). */
export function collegeLocal(offsetMs: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(Date.now() + offsetMs));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}

export interface ResultRow { student: { loginId: string }; score: number | null; status: string }
export async function resultRows(request: APIRequestContext, quizId: string, token: string): Promise<ResultRow[]> {
  const r = await request.get(`/api/v1/quizzes/${quizId}/results?pageSize=100`, { headers: authHeaders(token) });
  expect(r.ok(), 'results').toBeTruthy();
  return ((await r.json()) as { items: ResultRow[] }).items;
}
