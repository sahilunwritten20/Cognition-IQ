import { describe, expect, it } from 'vitest';
import { ApiError, HttpClient, type FetchFn } from '../src/core/http';
import { inDepartment, newUserBody, normalizeCode, suggestAcademicYear, validateAssignment, validateCodeAndName, validateDivisionName, validateEnrollment, validateNewUser, validateYear } from '../src/core/adminForms';
import type { ImportJob } from '../src/core/adminTypes';
import { ACTION_GROUPS, buildAuditParams, describeAction, summaryText } from '../src/core/auditView';
import { MAX_BYTES, buildReissue, canCancel, canConfirm, canRetry, credentialsState, isActive, jobTitle, needsSkipInvalid, parseLogins, precheckCsv } from '../src/core/importView';

const NOW = Date.parse('2026-11-20T10:00:00.000Z');
const job = (over: Partial<ImportJob> = {}): ImportJob => ({
  id: 'j1', type: 'students', status: 'completed', academicYearId: 'y1', reason: null, selector: null, purgeAt: null, fileName: 'class-a.csv',
  counts: { total: 3, ready: 0, invalid: 0, done: 3, failed: 0 }, attempts: 1, createdAt: '2026-11-20T09:00:00.000Z', startedAt: null, finishedAt: null,
  credentialsExpiresAt: '2026-12-20T09:00:00.000Z', credentialsExported: false, credentialsPurged: false, credentialsAvailable: true, ...over,
});

describe('new account form', () => {
  const ok = { name: 'Dr. S. Rao', loginId: 'Rao.Teacher', role: 'TEACHER' as const, departmentId: 'd1' };
  it('accepts a complete teacher, and sends the login ID in lower case', () => {
    expect(validateNewUser(ok)).toEqual({});
    expect(newUserBody(ok)).toEqual({ name: 'Dr. S. Rao', loginId: 'rao.teacher', role: 'TEACHER', departmentId: 'd1' });
  });
  it('a teacher or head of department must have a department; an administrator need not', () => {
    expect(validateNewUser({ ...ok, departmentId: '' }).departmentId).toContain('department');
    expect(validateNewUser({ ...ok, role: 'HOD', departmentId: '' }).departmentId).toBeTruthy();
    expect(validateNewUser({ ...ok, role: 'SUPER_ADMIN', departmentId: '' })).toEqual({});
    expect('departmentId' in newUserBody({ ...ok, role: 'SUPER_ADMIN' })).toBe(false);
  });
  it('explains a bad name or login ID', () => {
    expect(validateNewUser({ ...ok, name: 'A' }).name).toBeTruthy();
    expect(validateNewUser({ ...ok, loginId: 'ab' }).loginId).toBeTruthy();
    expect(validateNewUser({ ...ok, loginId: 'has space' }).loginId).toContain('spaces');
  });
});

describe('structure forms', () => {
  it('codes are 2 to 20 letters, digits, - or _ and are stored in capitals', () => {
    for (const good of ['CS', 'fycs', 'DS-101', 'a_b']) expect(validateCodeAndName({ code: good, name: 'Computer Science' }, true), good).toEqual({});
    for (const bad of ['C', 'has space', 'x'.repeat(21), '', 'ab!']) expect(validateCodeAndName({ code: bad, name: 'Computer Science' }, true).code, bad).toBeTruthy();
    expect(normalizeCode(' fycs ')).toBe('FYCS');
    expect(validateCodeAndName({ name: 'x' }, false).name).toBeTruthy();
    expect(validateCodeAndName({ name: 'Division rename' }, false)).toEqual({});
  });
  it('a division name is 1 to 20 characters', () => {
    expect(validateDivisionName('A')).toEqual({});
    expect(validateDivisionName('  ').name).toBeTruthy();
    expect(validateDivisionName('x'.repeat(21)).name).toBeTruthy();
  });
  it('an academic year needs real dates in order', () => {
    expect(validateYear({ label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31' })).toEqual({});
    expect(validateYear({ label: '26', startDate: '2026-06-01', endDate: '2027-05-31' }).label).toBeTruthy();
    expect(validateYear({ label: '2026-27', startDate: '2026-02-31', endDate: '2027-05-31' }).startDate).toBeTruthy();
    expect(validateYear({ label: '2026-27', startDate: '2026-06-01', endDate: '2026-06-01' }).endDate).toContain('after');
    expect(validateYear({ label: '', startDate: '2026-06-01', endDate: '2027-05-31' }, false)).toEqual({}); // editing: the label is not changed
  });
  it('suggests the Indian academic year (June to May)', () => {
    expect(suggestAcademicYear(new Date(2026, 10, 20))).toEqual({ label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31' });
    expect(suggestAcademicYear(new Date(2027, 2, 1))).toEqual({ label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31' }); // March 2027 is still 2026-27
    expect(suggestAcademicYear(new Date(2026, 5, 1)).label).toBe('2026-27'); // June starts the new year
    expect(suggestAcademicYear(new Date(2099, 7, 1)).label).toBe('2099-00');
  });
  it('enrolment and assignment forms ask for every choice', () => {
    expect(Object.keys(validateEnrollment({ studentId: '', classId: '', divisionId: '', rollNo: '' })).sort()).toEqual(['classId', 'divisionId', 'rollNo', 'studentId']);
    expect(validateEnrollment({ studentId: 's', classId: 'c', divisionId: 'd', rollNo: '12' })).toEqual({});
    expect(Object.keys(validateAssignment({ teacherId: '', subjectId: '', classId: 'c', divisionId: '' })).sort()).toEqual(['divisionId', 'subjectId', 'teacherId']);
  });
  it('narrows a list to a department', () => {
    const items = [{ id: 1, departmentId: 'a' }, { id: 2, departmentId: 'b' }];
    expect(inDepartment(items, 'a')).toEqual([{ id: 1, departmentId: 'a' }]);
    expect(inDepartment(items, '')).toHaveLength(2);
  });
});

describe('student import: before sending the file', () => {
  const header = 'loginId,name,rollNo,departmentCode,classCode,divisionName';
  const check = (text: string) => precheckCsv(text, new TextEncoder().encode(text).length);
  it('accepts the template, with or without a byte-order mark, quotes or Windows line endings', () => {
    expect(check(`${header}\nasha,Asha Patil,1,CS,FYCS,A\n`)).toMatchObject({ ok: true, rows: 1, problems: [] });
    expect(check(`\uFEFF${header}\r\nasha,Asha,1,CS,FYCS,A\r\nbhavesh,Bhavesh,2,CS,FYCS,A\r\n`).rows).toBe(2);
    expect(check(`"loginId","name","rollNo","departmentCode","classCode","divisionName"\na,b,1,CS,F,A`).ok).toBe(true);
  });
  it('explains the commonest mistakes in plain words', () => {
    expect(check('').problems[0]).toContain('empty');
    expect(check('loginId;name;rollNo;departmentCode;classCode;divisionName\na;b;1;CS;F;A').problems[0]).toContain('semicolons');
    expect(check('name,loginId\nx,y').problems[0]).toContain('The first line must be exactly');
    expect(check(`${header}\n`).problems[0]).toContain('no students');
  });
  it('knows the size and row limits', () => {
    expect(precheckCsv(`${header}\na,b,1,CS,F,A`, MAX_BYTES + 1).problems[0]).toContain('2 MB');
    const big = `${header}\n${Array.from({ length: 5001 }, (_, i) => `s${i},n,1,CS,F,A`).join('\n')}`;
    expect(check(big).problems[0]).toContain('5000');
  });
});

describe('student import: what can be done with a job', () => {
  it('confirm only a checked job that has valid rows; skipping invalid rows is a separate choice', () => {
    expect(canConfirm(job({ status: 'validated', counts: { total: 3, ready: 3, invalid: 0, done: 0, failed: 0 } }))).toBe(true);
    expect(canConfirm(job({ status: 'validated', counts: { total: 3, ready: 0, invalid: 3, done: 0, failed: 0 } }))).toBe(false);
    expect(canConfirm(job({ status: 'queued' }))).toBe(false);
    expect(needsSkipInvalid(job({ counts: { total: 3, ready: 2, invalid: 1, done: 0, failed: 0 } }))).toBe(true);
  });
  it('retry after failures, cancel before it runs, and keep checking while it is queued or running', () => {
    expect(['completed_with_errors', 'failed'].map((s) => canRetry(job({ status: s as ImportJob['status'] })))).toEqual([true, true]);
    expect(canRetry(job({ status: 'completed' }))).toBe(false);
    expect(['validated', 'queued'].map((s) => canCancel(job({ status: s as ImportJob['status'] })))).toEqual([true, true]);
    expect(canCancel(job({ status: 'running' }))).toBe(false);
    expect(['queued', 'running'].every((s) => isActive(job({ status: s as ImportJob['status'] })))).toBe(true);
    expect(isActive(job({ status: 'completed' }))).toBe(false);
  });
  it('names a job by its file, or as a reissue', () => {
    expect(jobTitle(job())).toBe('class-a.csv');
    expect(jobTitle(job({ fileName: null }))).toBe('Student import');
    expect(jobTitle(job({ type: 'credential_reissue' }))).toBe('Password reissue');
  });
  it('says what is true about the temporary passwords at each stage', () => {
    expect(credentialsState(job(), NOW).kind).toBe('available');
    expect(credentialsState(job({ status: 'running' }), NOW).kind).toBe('none');
    expect(credentialsState(job({ credentialsExported: true, credentialsAvailable: false }), NOW).kind).toBe('exported');
    expect(credentialsState(job({ credentialsPurged: true, credentialsAvailable: false }), NOW).kind).toBe('purged');
    expect(credentialsState(job({ credentialsAvailable: false, credentialsExpiresAt: '2026-11-01T00:00:00.000Z' }), NOW).kind).toBe('expired');
    expect(credentialsState(job({ credentialsAvailable: false, credentialsExpiresAt: null }), NOW).kind).toBe('none');
    expect(credentialsState(job({ status: 'completed_with_errors' }), NOW).kind).toBe('available');
  });
});

describe('audit viewer helpers', () => {
  it('gives actions a human name, and a readable fallback', () => {
    expect(describeAction('quizzes.time_extended')).toBe('Gave extra time');
    expect(describeAction('import.credentials_exported')).toBe('Downloaded the temporary passwords');
    expect(describeAction('academics.department_created')).toBe('Academics: department created');
    expect(describeAction('something')).toBe('Something');
    expect(ACTION_GROUPS[0]).toEqual({ prefix: '', label: 'Everything' });
  });
  it('shows a short summary and hides anything that looks like a secret', () => {
    expect(summaryText(null)).toBe('');
    expect(summaryText({ minutes: 10, reason: 'Power cut' })).toBe('minutes: 10; reason: Power cut');
    expect(summaryText({ temporaryPassword: 'abc', apiToken: 'x', note: 'ok' })).toBe('temporaryPassword: [hidden]; apiToken: [hidden]; note: ok');
    expect(summaryText({ text: 'x'.repeat(300) }).length).toBe(160);
  });
  it('turns date boxes into whole days in the college time zone', () => {
    const r = buildAuditParams({ prefix: 'quizzes.', targetId: ' abc ', from: '2026-11-20', to: '2026-11-20' }, 'Asia/Kolkata');
    expect(r.error).toBeNull();
    expect(r.params).toEqual({ actionPrefix: 'quizzes.', targetId: 'abc', from: '2026-11-19T18:30:00.000Z', to: '2026-11-20T18:29:59.999Z' }); // 00:00 to 23:59:59.999 India time
    expect(buildAuditParams({ prefix: '', targetId: '', from: '', to: '' }, 'Asia/Kolkata')).toEqual({ params: {}, error: null });
    expect(buildAuditParams({ prefix: '', targetId: '', from: '2026-11-21', to: '2026-11-20' }, 'Asia/Kolkata').error).toContain('after');
    expect(buildAuditParams({ prefix: '', targetId: '', from: '2026-02-31', to: '' }, 'Asia/Kolkata').error).toContain('valid');
  });
});

describe('password reissue request', () => {
  const draft = (over = {}) => ({ scope: 'class' as const, importJobId: '', classId: 'c1', divisionId: '', loginsText: '', reason: 'Students lost the printed passwords', ...over });
  it('sends exactly one scope plus the reason', () => {
    expect(buildReissue(draft()).body).toEqual({ classId: 'c1', reason: 'Students lost the printed passwords' });
    expect(buildReissue(draft({ scope: 'division', divisionId: 'd1' })).body).toEqual({ divisionId: 'd1', reason: 'Students lost the printed passwords' });
    expect(buildReissue(draft({ scope: 'import', importJobId: 'j1' })).body).toEqual({ importJobId: 'j1', reason: 'Students lost the printed passwords' });
    expect(buildReissue(draft({ scope: 'logins', loginsText: 'Asha.Patil, bhavesh.k\nasha.patil;chitra.d' })).body).toEqual({ loginIds: ['asha.patil', 'bhavesh.k', 'chitra.d'], reason: 'Students lost the printed passwords' });
  });
  it('ignores a scope the person switched away from (only the chosen one is sent)', () => {
    const body = buildReissue(draft({ scope: 'class', divisionId: 'stale', importJobId: 'stale', loginsText: 'stale' })).body;
    expect(Object.keys(body ?? {}).sort()).toEqual(['classId', 'reason']);
  });
  it('asks for what is missing', () => {
    expect(buildReissue(draft({ reason: 'x' })).errors.reason).toBeTruthy();
    expect(buildReissue(draft({ classId: '' })).errors.classId).toBeTruthy();
    expect(buildReissue(draft({ scope: 'logins', loginsText: ' ,; ' })).errors.loginsText).toBeTruthy();
    expect(buildReissue(draft({ scope: 'import' })).errors.importJobId).toBeTruthy();
    expect(buildReissue(draft({ scope: 'division' })).errors.divisionId).toBeTruthy();
  });
  it('splits pasted login IDs on any separator and removes repeats', () => {
    expect(parseLogins('a.b  c.d,\n e.f;;A.B')).toEqual(['a.b', 'c.d', 'e.f']);
    expect(parseLogins('')).toEqual([]);
  });
});

describe('uploading a CSV through the HTTP client', () => {
  it('sends a string body as-is with the given content type (not as JSON)', async () => {
    const seen: Array<{ headers: Record<string, string>; body: string | undefined }> = [];
    const fetchFn: FetchFn = async (_u, init) => {
      seen.push({ headers: init?.headers as Record<string, string>, body: init?.body as string | undefined });
      return new Response(JSON.stringify({ ok: true }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    };
    const http = new HttpClient({ fetchFn });
    await http.request('POST', '/imports/students', { body: 'a,b\n1,2\n', contentType: 'text/csv' });
    expect(seen[0]?.headers['Content-Type']).toBe('text/csv');
    expect(seen[0]?.body).toBe('a,b\n1,2\n');
    await http.request('POST', '/x', { body: 'plain' }); // without a content type a string is still JSON-encoded, as before
    expect(seen[1]?.headers['Content-Type']).toBe('application/json');
    expect(seen[1]?.body).toBe('"plain"');
    expect(new ApiError(0, 'NETWORK', 'x').isNetwork).toBe(true);
  });
});
