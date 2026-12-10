import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collegeLocal, uiLogin, USERS } from './support';

// The whole classroom story, driven through the screens by a teacher and (in a second browser) a student.
test.describe.configure({ mode: 'serial' });

test.describe('a teacher runs a quiz from start to finish', () => {
  const title = `Journey quiz ${Date.now()}`;
  const questionText = `Which structure is last in, first out? (${Date.now()})`;
  let teacher: Page;
  let student: Page;
  let quizUrl = '';

  test.beforeAll(async ({ browser }) => {
    teacher = await (await browser.newContext()).newPage();
    student = await (await browser.newContext()).newPage();
  });
  test.afterAll(async () => {
    await teacher.context().close();
    await student.context().close();
  });

  test('signs in and writes a new question', async () => {
    await uiLogin(teacher, USERS.teacher);
    await expect(teacher.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
    await teacher.getByRole('link', { name: 'Question bank' }).click();
    await teacher.getByRole('link', { name: 'New question' }).click();
    await teacher.getByLabel('Question', { exact: true }).fill(questionText);
    await teacher.getByLabel('Option 1 text').fill('Stack');
    await teacher.getByLabel('Option 2 text').fill('Queue');
    await teacher.getByLabel('Option 3 text').fill('Heap');
    await teacher.getByLabel('Option 1 is the correct answer').check();
    await teacher.getByRole('button', { name: 'Create question' }).click();
    await expect(teacher.getByRole('link', { name: new RegExp(questionText.slice(0, 30)) })).toBeVisible();
  });

  test('the editor explains a mistake before saving', async () => {
    await teacher.getByRole('link', { name: 'New question' }).click();
    await teacher.getByLabel('Question', { exact: true }).fill('Only one option?');
    await teacher.getByLabel('Option 1 text').fill('Alone');
    await teacher.getByRole('button', { name: 'Create question' }).click();
    await expect(teacher.getByText('Give at least 2 options.')).toBeVisible();
    await teacher.getByRole('link', { name: 'Cancel' }).click();
  });

  test('builds a quiz, sees what is still missing, saves it as a draft and publishes it', async () => {
    await teacher.goto('/quizzes/new');
    await teacher.getByLabel('Title').fill(title);
    await teacher.getByLabel('Subject').selectOption({ label: 'DS101 - Data Structures' });
    await teacher.getByLabel(/FYCS.*division A/).check();
    await teacher.getByRole('button', { name: 'Add', exact: true }).nth(0).click();
    await teacher.getByRole('button', { name: 'Add', exact: true }).nth(0).click(); // the list shortens as questions are added
    await teacher.getByRole('button', { name: 'Add', exact: true }).nth(0).click();
    await expect(teacher.getByText('Set the start time.')).toBeVisible(); // the checklist says what is missing
    await teacher.getByLabel('Opens').fill(collegeLocal(-5 * 60_000));
    await teacher.getByLabel('Closes').fill(collegeLocal(3 * 3_600_000));
    await teacher.getByLabel('Time allowed (minutes)').fill('20');
    await teacher.getByLabel('Pass marks (optional)').fill('1');
    await teacher.getByLabel('What students see afterwards').selectOption({ label: 'Score and their answers' });
    await expect(teacher.getByText('Everything needed to publish is in place.')).toBeVisible();
    await teacher.getByRole('button', { name: 'Save draft' }).click();

    await expect(teacher.getByRole('heading', { name: title })).toBeVisible();
    quizUrl = new URL(teacher.url()).pathname;
    await expect(teacher.getByText('Everything needed is in place.')).toBeVisible();
    await teacher.getByRole('button', { name: 'Publish' }).click();
    await expect(teacher.getByText('Live now')).toBeVisible();
  });

  test('the student sees it and starts; the teacher watches them on the live monitor', async () => {
    await uiLogin(student, USERS.s1);
    await student.getByRole('listitem').filter({ hasText: title }).getByRole('link', { name: 'View and start' }).click();
    await student.getByLabel(/I have read the instructions/).check();
    await student.getByRole('button', { name: 'Start exam' }).click();
    await student.getByLabel('Right answer', { exact: true }).or(student.getByLabel('Stack')).first().check();
    await expect(student.getByText('All answers saved')).toBeVisible();

    await teacher.goto(`${quizUrl}/monitor`);
    const row = teacher.getByRole('row', { name: new RegExp(USERS.s1.name) });
    await expect(row).toContainText('Working', { timeout: 20_000 });
  });

  test('the teacher gives extra time with a reason, and the monitor shows it', async () => {
    await teacher.getByRole('button', { name: 'Give extra time' }).click();
    const dialog = teacher.getByRole('dialog');
    await dialog.getByLabel('Extra minutes (1 to 120)').fill('5');
    const confirm = dialog.getByRole('button', { name: 'Give extra time' });
    await expect(confirm).toBeDisabled(); // no reason yet
    await dialog.getByLabel(/Reason/).fill('Slow computers in the lab');
    await confirm.click();
    await expect(teacher.getByText(/Extra time given to 1 student/)).toBeVisible();
    await expect(teacher.getByRole('row', { name: new RegExp(USERS.s1.name) })).toContainText('+5 min', { timeout: 20_000 });
  });

  test('the student submits; the teacher closes the quiz and releases the results', async () => {
    await student.getByRole('button', { name: 'Submit exam' }).click();
    await student.getByRole('dialog').getByRole('button', { name: 'Submit exam' }).click();
    await expect(student.getByRole('heading', { name: 'Your exam has been submitted' })).toBeVisible();

    await teacher.goto(quizUrl);
    await teacher.getByRole('button', { name: 'Close the quiz' }).click();
    await teacher.getByRole('dialog').getByLabel(/Reason/).fill('Everyone has finished');
    await teacher.getByRole('dialog').getByRole('button', { name: 'Close the quiz' }).click();
    await expect(teacher.getByText('Closed', { exact: true })).toBeVisible();

    await teacher.goto(`${quizUrl}/results`);
    const row = teacher.getByRole('row', { name: new RegExp(USERS.s1.name) });
    await expect(row).toContainText('Submitted');
    await teacher.getByRole('button', { name: 'Release results to students' }).click();
    await teacher.getByRole('dialog').getByRole('button', { name: 'Release now' }).click();
    await expect(teacher.getByText(/Results released/)).toBeVisible();
  });

  test('the student sees the released result with a review of their answers', async () => {
    await student.getByRole('link', { name: 'Back to my quizzes' }).click();
    await student.getByRole('link', { name: 'My results' }).click();
    await expect(student.getByText(title)).toBeVisible();
    await student.getByRole('link', { name: 'See my answers' }).click();
    await expect(student.getByRole('heading', { name: 'Your answers' })).toBeVisible();
    await expect(student.getByText('Correct answer').first()).toBeVisible();
  });

  test('the results download as a CSV that Excel opens correctly', async () => {
    await teacher.goto(`${quizUrl}/results`);
    const [download] = await Promise.all([teacher.waitForEvent('download'), teacher.getByRole('button', { name: /Download as CSV/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/^results-.*\.csv$/);
    const path = await download.path();
    const text = readFileSync(path, 'utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff); // byte-order mark, so Excel reads Marathi/Hindi names correctly
    expect(text).toContain(USERS.s1.name);
  });
});
