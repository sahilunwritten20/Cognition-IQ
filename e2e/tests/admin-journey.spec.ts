import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectHeading, scan, uiLogin, uiLoginAdmin, watchPage } from './support';

// One administrator session (a rotating refresh cookie cannot be shared between tests), the whole setup story through the screens.
// No retries: the authenticator code of this minute is spent by the first attempt, and the accounts it creates cannot be created twice.
test.describe.configure({ mode: 'serial', retries: 0 });

const CSV = ['loginId,name,rollNo,departmentCode,classCode,divisionName', 'imp.one,Import One,21,CS,FYCS,A', 'imp.two,Import Two,22,CS,FYCS,A', 'imp.bad,Bad Row,23,NOPE,FYCS,A'].join('\n');

test.describe('an administrator sets up the college', () => {
  let admin: Page;
  let problems: string[] = [];
  let teacherPassword = '';
  let studentPassword = '';

  test.beforeAll(async ({ browser }) => {
    admin = await (await browser.newContext()).newPage();
    problems = watchPage(admin);
  });
  test.afterAll(async () => {
    await admin.context().close();
  });

  test('signs in with the password and the authenticator code', async () => {
    await uiLoginAdmin(admin);
    // exact: the placeholder page for other staff says "Hello, College Administrator", which must not pass for the real home page
    await expectHeading(admin, 'Administrator', problems); // on failure this says what the screen shows instead
    await expectHeading(admin, 'Setting up the college', problems);
  });

  test('adds, renames and archives a department; the form explains a bad code', async () => {
    await admin.getByRole('link', { name: 'College structure' }).click();
    await admin.getByRole('button', { name: 'Add a department' }).click();
    await admin.getByLabel('Code', { exact: true }).fill('x');
    await admin.getByLabel('Name', { exact: true }).fill('Mathematics');
    await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(admin.getByText(/The code is 2 to 20 letters/)).toBeVisible();
    await admin.getByLabel('Code', { exact: true }).fill('math');
    await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    const row = admin.getByRole('row', { name: /MATH/ });
    await expect(row).toContainText('Mathematics'); // the code was stored in capitals

    await row.getByRole('button', { name: 'Rename' }).click();
    await admin.getByLabel('Name', { exact: true }).fill('Applied Mathematics');
    await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(admin.getByRole('row', { name: /MATH/ })).toContainText('Applied Mathematics');

    await admin.getByRole('row', { name: /MATH/ }).getByRole('button', { name: 'Archive' }).click();
    await admin.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
    await expect(admin.getByRole('row', { name: /MATH/ })).toHaveCount(0);
    await admin.getByLabel('Show archived items').check();
    await expect(admin.getByRole('row', { name: /MATH/ })).toContainText('Archived');
  });

  test('creates a teacher; the temporary password is shown once and forces a change at first sign-in', async ({ browser }) => {
    await admin.getByRole('link', { name: 'People' }).click();
    await admin.getByRole('button', { name: 'New staff account' }).click();
    await admin.getByLabel('Full name').fill('Prof. N. Joshi');
    await admin.getByLabel('Login ID', { exact: true }).fill('Joshi.Teacher'); // exact: the search box above is "Find by name or login ID"
    await admin.getByRole('dialog').getByRole('button', { name: 'Create account' }).click();
    await expect(admin.getByText(/Choose the department/)).toBeVisible(); // a teacher needs a department
    await admin.getByLabel('Department', { exact: true }).selectOption({ label: 'CS - Computer Science' });
    await admin.getByRole('dialog').getByRole('button', { name: 'Create account' }).click();
    teacherPassword = ((await admin.getByLabel('Temporary password for joshi.teacher').textContent()) ?? '').trim();
    expect(teacherPassword.length).toBeGreaterThanOrEqual(10);
    await admin.getByRole('button', { name: 'I have given it to them' }).click();
    await expect(admin.getByText(teacherPassword)).toHaveCount(0); // gone for good

    const other = await (await browser.newContext()).newPage();
    await uiLogin(other, { loginId: 'joshi.teacher', password: teacherPassword });
    await expect(other.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await other.context().close();
  });

  test('finds people by name or login ID', async () => {
    await admin.getByLabel('Find by name or login ID').fill('e2e.s');
    await admin.getByRole('button', { name: 'Search' }).click();
    await expect(admin.getByRole('row', { name: /Asha Patil/ })).toBeVisible();
    await expect(admin.getByRole('row', { name: /Prof. N. Joshi/ })).toHaveCount(0);
  });

  test('assigns the new teacher to a class and subject', async () => {
    await admin.getByRole('link', { name: 'Assignments' }).click();
    await admin.getByRole('button', { name: 'Assign a teacher' }).click();
    const dialog = admin.getByRole('dialog');
    await dialog.getByLabel('Teacher').selectOption({ label: 'Prof. N. Joshi' });
    await dialog.getByLabel('Subject').selectOption({ label: 'DS101 - Data Structures' });
    await dialog.getByLabel('Class').selectOption({ label: 'FYCS - First Year BSc CS' });
    await dialog.getByLabel('Division').selectOption({ label: 'A' });
    await dialog.getByRole('button', { name: 'Assign' }).click();
    await expect(admin.getByRole('row', { name: /Prof. N. Joshi/ })).toContainText('DS101');
  });

  test('imports a class list: checks it, skips the bad row, downloads the passwords once', async ({ browser }) => {
    await admin.goto('/imports/new');
    await admin.getByLabel('The class list (CSV file)').setInputFiles({ name: 'class-a.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') });
    await expect(admin.getByText(/3 students found/)).toBeVisible();
    await admin.getByRole('button', { name: 'Check the file' }).click();
    await expect(admin.getByRole('heading', { name: /Check the result/ })).toBeVisible();
    await expect(admin.getByRole('row', { name: /imp\.bad/ })).toBeVisible(); // the problem row, with its reason
    const create = admin.getByRole('button', { name: 'Create 2 accounts' });
    await expect(create).toBeDisabled(); // a file with problems cannot be confirmed by accident
    await admin.getByLabel(/skip the 1 with problems/).check();
    await create.click();

    await expect(admin.getByText('Completed', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(admin.getByRole('row', { name: /imp\.one/ })).toContainText('Done');
    await admin.getByRole('button', { name: 'Download the passwords (once)' }).click();
    await expect(admin.getByText(/only once/i)).toBeVisible();
    const [download] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Download now' }).click()]);
    const text = readFileSync(await download.path(), 'utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const line = text.split(/\r?\n/).find((l) => l.includes('imp.one')) ?? '';
    studentPassword = (line.split(',')[6] ?? '').replace(/"/g, '').trim();
    expect(studentPassword.length).toBeGreaterThanOrEqual(8);
    await expect(admin.getByText(/downloaded once and are no longer stored/)).toBeVisible();
    await expect(admin.getByRole('button', { name: 'Download the passwords (once)' })).toHaveCount(0);

    const student = await (await browser.newContext()).newPage();
    await uiLogin(student, { loginId: 'imp.one', password: studentPassword });
    await expect(student.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await student.context().close();
  });

  test('corrects one enrolment', async () => {
    await admin.getByRole('link', { name: 'Enrolments' }).click();
    await admin.getByLabel('Class', { exact: true }).selectOption({ label: 'FYCS' });
    const row = admin.getByRole('row', { name: /Import One/ });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Change' }).click();
    await admin.getByLabel('Roll number').fill('99');
    await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(admin.getByRole('row', { name: /Import One/ })).toContainText('99');
  });

  test('the audit log shows what was done, and never a password', async () => {
    await admin.getByRole('link', { name: 'Audit log' }).click();
    await admin.getByLabel('What').selectOption({ label: 'Student imports' });
    await admin.getByRole('button', { name: 'Show' }).click();
    await expect(admin.getByText('Downloaded the temporary passwords').first()).toBeVisible();
    await admin.getByLabel('What').selectOption({ label: 'User administration' });
    await admin.getByRole('button', { name: 'Show' }).click();
    await expect(admin.getByText('Created an account').first()).toBeVisible();
    for (const secret of [teacherPassword, studentPassword]) await expect(admin.locator('body')).not.toContainText(secret);
  });

  test('every main administrator screen passes the automated accessibility scan', async () => {
    for (const [path, heading, name] of [['/', 'Administrator', 'admin home'], ['/users', 'People', 'people'], ['/structure', 'College structure', 'structure'], ['/assignments', 'Teaching assignments', 'assignments'], ['/enrollments', 'Enrolments', 'enrolments'], ['/imports', 'Imports', 'imports'], ['/imports/new', 'New student import', 'new import'], ['/imports/reissue', 'Reissue passwords', 'reissue'], ['/audit', 'Audit log', 'audit log']] as const) {
      await admin.goto(path);
      await expect(admin.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await scan(admin, name);
    }
  });
});
