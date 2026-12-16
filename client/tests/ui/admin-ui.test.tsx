// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/core/http';
import type { ImportJob } from '../../src/core/adminTypes';
import type { PublicUser } from '../../src/core/types';
import { hod, student, teacher } from './fixtures';

const aapi = vi.hoisted(() => ({
  users: vi.fn(), departments: vi.fn(), years: vi.fn(), classes: vi.fn(), divisions: vi.fn(), subjects: vi.fn(), assignments: vi.fn(),
  createUser: vi.fn(), approveUser: vi.fn(), rejectUser: vi.fn(), deactivateUser: vi.fn(), activateUser: vi.fn(), resetPassword: vi.fn(), resetTwoFactor: vi.fn(), setStaffDepartment: vi.fn(),
  create: vi.fn(), update: vi.fn(), archive: vi.fn(), setCurrentYear: vi.fn(), createAssignment: vi.fn(), revokeAssignment: vi.fn(),
  importJob: vi.fn(), importRows: vi.fn(), confirmImport: vi.fn(), retryImport: vi.fn(), cancelImport: vi.fn(), exportCredentials: vi.fn(), audit: vi.fn(),
}));
const download = vi.hoisted(() => ({ saveTextFile: vi.fn() }));
const admin = vi.hoisted(() => ({ user: { id: 'me', name: 'College Administrator', loginId: 'e2e.admin', role: 'SUPER_ADMIN', status: 'active', departmentId: null, mustChangePassword: false, twoFactorEnabled: true, createdAt: '2026-01-01T00:00:00.000Z' } }));
vi.mock('../../src/app/adminApi', () => ({ aapi }));
vi.mock('../../src/app/download', () => download);
vi.mock('../../src/app/AuthContext', () => ({ useAuth: () => ({ user: admin.user, logout: vi.fn() }) }));

import { AssignmentsPage } from '../../src/pages/admin/AssignmentsPage';
import { AuditPage } from '../../src/pages/admin/AuditPage';
import { ImportJobPage } from '../../src/pages/admin/ImportsPages';
import { StructurePage } from '../../src/pages/admin/StructurePage';
import { UsersPage } from '../../src/pages/admin/UsersPage';

const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length });
const dept = (id: string, code: string, name: string) => ({ id, code, name, archived: false, archivedAt: null });
const person = (over: Partial<PublicUser>): PublicUser => ({ ...student, ...over });
const DEPTS = [dept('d1', 'CS', 'Computer Science'), dept('d2', 'MATH', 'Mathematics')];

beforeEach(() => {
  Object.values(aapi).forEach((f) => f.mockReset());
  download.saveTextFile.mockReset();
  aapi.departments.mockResolvedValue(page(DEPTS));
  aapi.years.mockResolvedValue(page([{ id: 'y1', label: '2026-27', startDate: '2026-06-01T00:00:00.000Z', endDate: '2027-05-31T00:00:00.000Z', isCurrent: true, archived: false, archivedAt: null }]));
  aapi.classes.mockResolvedValue(page([{ id: 'c1', code: 'FYCS', name: 'First Year', departmentId: 'd1', academicYearId: 'y1', archived: false, archivedAt: null }, { id: 'c2', code: 'FYMA', name: 'First Year Maths', departmentId: 'd2', academicYearId: 'y1', archived: false, archivedAt: null }]));
  aapi.divisions.mockResolvedValue(page([{ id: 'v1', name: 'A', classId: 'c1', departmentId: 'd1', academicYearId: 'y1', archived: false, archivedAt: null }]));
  aapi.subjects.mockResolvedValue(page([{ id: 's1', code: 'DS101', name: 'Data Structures', departmentId: 'd1', archived: false, archivedAt: null }, { id: 's2', code: 'CAL1', name: 'Calculus', departmentId: 'd2', archived: false, archivedAt: null }]));
  window.history.replaceState(null, '', '/');
});
afterEach(cleanup);

describe('people', () => {
  const people = () => [
    admin.user as PublicUser,
    person({ id: 'p1', name: 'Pending Student', loginId: 'pending.s', status: 'pending' }),
    { ...teacher, id: 't1', name: 'Dr. Rao', loginId: 'rao', departmentId: 'd1', twoFactorEnabled: false },
    { ...hod, id: 'h1', name: 'Prof. Iyer', loginId: 'iyer.hod', departmentId: 'd1', twoFactorEnabled: true },
    person({ id: 'i1', name: 'Inactive Student', loginId: 'old.s', status: 'inactive' }),
  ];
  const row = (name: RegExp) => screen.getByRole('row', { name });

  it('offers each person only the actions that make sense, and never lets an administrator act on themselves', async () => {
    aapi.users.mockResolvedValue(page(people()));
    render(<UsersPage />);
    await screen.findByText('Dr. Rao');
    const names = (r: HTMLElement) => within(r).queryAllByRole('button').map((b: HTMLElement) => b.textContent);
    expect(names(row(/Pending Student/))).toEqual(['Approve', 'Reject']);
    expect(names(row(/Dr\. Rao/))).toEqual(['Deactivate', 'Reset password', 'Department']);
    expect(names(row(/Prof\. Iyer/))).toContain('Reset two-factor');
    expect(names(row(/Inactive Student/))).toEqual(['Reactivate']);
    expect(names(row(/College Administrator/))).toEqual([]); // no deactivate, no reset, no department for oneself
  });

  it('approves a pending account and says so', async () => {
    aapi.users.mockResolvedValue(page(people()));
    aapi.approveUser.mockResolvedValue({ user: people()[1] });
    render(<UsersPage />);
    await screen.findByText('Pending Student');
    fireEvent.click(within(row(/Pending Student/)).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(aapi.approveUser).toHaveBeenCalledWith('p1'));
    expect(await screen.findByText('Pending Student approved.')).toBeTruthy();
  });

  it('finds people with the text typed, trimmed', async () => {
    aapi.users.mockResolvedValue(page(people()));
    render(<UsersPage />);
    await screen.findByText('Dr. Rao');
    fireEvent.change(screen.getByLabelText('Find by name or login ID'), { target: { value: '  asha ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(aapi.users).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'asha', page: 1 })));
  });

  it('a new teacher needs a department; the temporary password is shown once, and gone when the dialog is closed', async () => {
    aapi.users.mockResolvedValue(page(people()));
    aapi.createUser.mockResolvedValue({ user: { id: 'n1', name: 'Prof. N. Joshi', loginId: 'joshi.teacher' }, temporaryPassword: 'Tmp-Pass-1234-xy' });
    render(<UsersPage />);
    await screen.findByText('Dr. Rao');
    fireEvent.click(screen.getByRole('button', { name: 'New staff account' }));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Prof. N. Joshi' } });
    fireEvent.change(screen.getByLabelText('Login ID'), { target: { value: 'Joshi.Teacher' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/Choose the department/)).toBeTruthy();
    expect(aapi.createUser).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(aapi.createUser).toHaveBeenCalledWith({ name: 'Prof. N. Joshi', loginId: 'joshi.teacher', role: 'TEACHER', departmentId: 'd1' }));
    expect((await screen.findByLabelText('Temporary password for joshi.teacher')).textContent).toBe('Tmp-Pass-1234-xy');
    expect(screen.getByText(/shown only now/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I have given it to them' }));
    await waitFor(() => expect(screen.queryByText('Tmp-Pass-1234-xy')).toBeNull());
  });

  it('shows the server\'s refusal (for example a login ID that already exists) without losing what was typed', async () => {
    aapi.users.mockResolvedValue(page(people()));
    aapi.createUser.mockRejectedValue(new ApiError(409, 'CONFLICT', 'That login ID is already in use.'));
    render(<UsersPage />);
    await screen.findByText('Dr. Rao');
    fireEvent.click(screen.getByRole('button', { name: 'New staff account' }));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Prof. Copy' } });
    fireEvent.change(screen.getByLabelText('Login ID'), { target: { value: 'rao' } });
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('That login ID is already in use.')).toBeTruthy();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Prof. Copy');
  });

  it('needs a reason to deactivate someone', async () => {
    aapi.users.mockResolvedValue(page(people()));
    aapi.deactivateUser.mockResolvedValue({ user: people()[2] });
    render(<UsersPage />);
    await screen.findByText('Dr. Rao');
    fireEvent.click(within(row(/Dr\. Rao/)).getByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Deactivate' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Left the college' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(aapi.deactivateUser).toHaveBeenCalledWith('t1', 'Left the college'));
  });
});

describe('college structure', () => {
  it('adds a department: explains a bad code, then stores the code in capitals', async () => {
    aapi.create.mockResolvedValue({});
    render(<StructurePage />);
    await screen.findByRole('button', { name: 'Add a department' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a department' }));
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mathematics' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/The code is 2 to 20 letters/)).toBeTruthy();
    expect(aapi.create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'phys' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(aapi.create).toHaveBeenCalledWith('departments', { code: 'PHYS', name: 'Mathematics' }));
  });

  it('archiving asks first, explains what it does, and only then archives', async () => {
    aapi.archive.mockResolvedValue({});
    render(<StructurePage />);
    const row = await screen.findByRole('row', { name: /Computer Science/ });
    fireEvent.click(within(row).getByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/its history, stays as it is/)).toBeTruthy();
    expect(aapi.archive).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(aapi.archive).toHaveBeenCalledWith('departments', 'd1'));
  });

  it('switches between the five kinds with the keyboard-friendly tabs', async () => {
    render(<StructurePage />);
    await screen.findByRole('button', { name: 'Add a department' });
    expect(screen.getByRole('tab', { name: 'Departments' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Subjects' }));
    expect(await screen.findByRole('button', { name: 'Add a subject' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Subjects' }).getAttribute('aria-selected')).toBe('true');
    expect((await screen.findAllByText('Data Structures')).length).toBeGreaterThan(0);
  });
});

describe('teaching assignments', () => {
  it('offers only the subjects and classes of the chosen teacher\'s department, and the divisions of the chosen class', async () => {
    aapi.users.mockResolvedValue(page([{ ...teacher, id: 't1', name: 'Dr. Rao', departmentId: 'd1' }, { ...teacher, id: 't2', name: 'Dr. Nobody', departmentId: null }]));
    aapi.assignments.mockResolvedValue(page([]));
    aapi.createAssignment.mockResolvedValue({});
    render(<AssignmentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Assign a teacher' }));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText('Subject') as HTMLSelectElement).disabled).toBe(true); // nothing until a teacher is chosen
    fireEvent.change(within(dialog).getByLabelText('Teacher'), { target: { value: 't1' } });
    const subjectOptions = Array.from((within(dialog).getByLabelText('Subject') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(subjectOptions).toContain('DS101 - Data Structures');
    expect(subjectOptions).not.toContain('CAL1 - Calculus'); // another department
    const classOptions = Array.from((within(dialog).getByLabelText('Class') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(classOptions).toContain('FYCS - First Year');
    expect(classOptions).not.toContain('FYMA - First Year Maths');
    fireEvent.change(within(dialog).getByLabelText('Subject'), { target: { value: 's1' } });
    fireEvent.change(within(dialog).getByLabelText('Class'), { target: { value: 'c1' } });
    await waitFor(() => expect(aapi.divisions).toHaveBeenCalledWith({ classId: 'c1' }));
    fireEvent.change(await within(dialog).findByLabelText('Division'), { target: { value: 'v1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(aapi.createAssignment).toHaveBeenCalledWith({ teacherId: 't1', subjectId: 's1', classId: 'c1', divisionId: 'v1' }));
  });

  it('warns when the chosen teacher has no department yet', async () => {
    aapi.users.mockResolvedValue(page([{ ...teacher, id: 't2', name: 'Dr. Nobody', departmentId: null }]));
    aapi.assignments.mockResolvedValue(page([]));
    render(<AssignmentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Assign a teacher' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Teacher'), { target: { value: 't2' } });
    expect(within(dialog).getByText(/no department yet/)).toBeTruthy();
  });
});

describe('student import job: the temporary passwords', () => {
  const job = (over: Partial<ImportJob> = {}): ImportJob => ({
    id: 'j1', type: 'students', status: 'completed', academicYearId: 'y1', reason: null, selector: null, purgeAt: null, fileName: 'class-a.csv',
    counts: { total: 2, ready: 0, invalid: 0, done: 2, failed: 0 }, attempts: 1, createdAt: '2026-11-20T09:00:00.000Z', startedAt: null, finishedAt: null,
    credentialsExpiresAt: '2099-12-20T09:00:00.000Z', credentialsExported: false, credentialsPurged: false, credentialsAvailable: true, ...over,
  });
  beforeEach(() => aapi.importRows.mockResolvedValue({ items: [], page: 1, pageSize: 50, total: 0 }));

  it('warns that it is once only, downloads the file, and afterwards offers only a reissue', async () => {
    aapi.importJob.mockResolvedValueOnce(job()).mockResolvedValue(job({ credentialsExported: true, credentialsAvailable: false }));
    aapi.exportCredentials.mockResolvedValue('loginId,name,rollNo,departmentCode,classCode,divisionName,temporaryPassword\nimp.one,Import One,21,CS,FYCS,A,Abc-12345\n');
    render(<ImportJobPage jobId="j1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download the passwords (once)' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/only once/i)).toBeTruthy();
    expect(aapi.exportCredentials).not.toHaveBeenCalled(); // nothing is taken until the person confirms
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download now' }));
    await waitFor(() => expect(aapi.exportCredentials).toHaveBeenCalledWith('j1'));
    await waitFor(() => expect(download.saveTextFile).toHaveBeenCalledWith('passwords-j1.csv', expect.stringContaining('imp.one')));
    expect(await screen.findByText(/downloaded once and are no longer stored/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download the passwords (once)' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Reissue passwords' })).toBeTruthy();
  });

  it('if the download fails (already taken), says why and keeps the dialog open', async () => {
    aapi.importJob.mockResolvedValue(job());
    aapi.exportCredentials.mockRejectedValue(new ApiError(410, 'GONE', 'These passwords were already downloaded.'));
    render(<ImportJobPage jobId="j1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download the passwords (once)' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Download now' }));
    expect(await screen.findByText('These passwords were already downloaded.')).toBeTruthy();
    expect(download.saveTextFile).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('a running job says it is working in the background and offers no download', async () => {
    aapi.importJob.mockResolvedValue(job({ status: 'running', credentialsAvailable: false, counts: { total: 100, ready: 60, invalid: 0, done: 40, failed: 0 } }));
    render(<ImportJobPage jobId="j1" />);
    expect(await screen.findByText(/working in the background/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download the passwords (once)' })).toBeNull();
  });

  it('a checked file with problem rows cannot be confirmed until the person agrees to skip them', async () => {
    aapi.importJob.mockResolvedValue(job({ status: 'validated', credentialsAvailable: false, counts: { total: 3, ready: 2, invalid: 1, done: 0, failed: 0 } }));
    aapi.confirmImport.mockResolvedValue(job({ status: 'queued' }));
    render(<ImportJobPage jobId="j1" />);
    const confirm = (await screen.findByRole('button', { name: 'Confirm: create the accounts' })) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Skip the 1 rows with problems/));
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(aapi.confirmImport).toHaveBeenCalledWith('j1', true));
  });
});

describe('audit log', () => {
  const entry = (over = {}) => ({ id: 'a1', at: '2026-11-20T04:30:00.000Z', action: 'quizzes.time_extended', actor: { id: 'u2', name: 'Dr. Rao', loginId: 'rao', role: 'TEACHER' }, targetType: 'quiz', targetId: 'abc123', summary: { minutes: 10, reason: 'Power cut' }, requestId: 'req-1', ip: '10.0.0.5', ...over });

  it('shows who did what in plain words, "System" when nobody did, and never a secret', async () => {
    aapi.audit.mockResolvedValue(page([entry(), entry({ id: 'a2', action: 'import.completed', actor: null, summary: { temporaryPassword: 'leaked-by-mistake', total: 3 } })]));
    render(<AuditPage />);
    expect(await screen.findByText('Gave extra time')).toBeTruthy();
    expect(screen.getByText('Dr. Rao')).toBeTruthy();
    expect(screen.getByText('Teacher')).toBeTruthy();
    expect(screen.getByText('System')).toBeTruthy();
    expect(screen.getByText('An import finished')).toBeTruthy();
    expect(screen.getByText(/minutes: 10; reason: Power cut/)).toBeTruthy();
    expect(screen.queryByText(/leaked-by-mistake/)).toBeNull();
    expect(screen.getByText(/temporaryPassword: \[hidden\]/)).toBeTruthy();
  });

  it('filters by what happened, using whole days in the college time zone', async () => {
    aapi.audit.mockResolvedValue(page([entry()]));
    render(<AuditPage />);
    await screen.findByText('Gave extra time');
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'quizzes.' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await waitFor(() => expect(aapi.audit).toHaveBeenLastCalledWith(expect.objectContaining({ actionPrefix: 'quizzes.', from: '2026-11-19T18:30:00.000Z', page: 1 })));
  });

  it('refuses an impossible date range without asking the server', async () => {
    aapi.audit.mockResolvedValue(page([entry()]));
    render(<AuditPage />);
    await screen.findByText('Gave extra time');
    const calls = aapi.audit.mock.calls.length;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-21' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect((await screen.findByRole('alert')).textContent).toContain('after');
    expect(aapi.audit.mock.calls.length).toBe(calls);
  });

  it('offers no way to change or delete an entry', async () => {
    aapi.audit.mockResolvedValue(page([entry()]));
    render(<AuditPage />);
    await screen.findByText('Gave extra time');
    const row = screen.getByRole('row', { name: /Gave extra time/ });
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
  });
});
