// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/core/http';
import type { MonitorResponse } from '../../src/core/teacherTypes';
import { hod, teacher } from './fixtures';

const auth = vi.hoisted(() => ({ user: null as unknown }));
const tapi = vi.hoisted(() => ({ monitor: vi.fn(), extend: vi.fn(), emergencyClose: vi.fn(), finalizeExpired: vi.fn(), reopen: vi.fn() }));
vi.mock('../../src/app/AuthContext', () => ({ useAuth: () => ({ user: auth.user, logout: vi.fn() }) }));
vi.mock('../../src/app/teacherApi', () => ({ tapi }));

import { Modal } from '../../src/components/Modal';
import { ReasonDialog } from '../../src/components/ReasonDialog';
import { MonitorPage } from '../../src/pages/teacher/MonitorPage';

const monitorResponse = (): MonitorResponse => ({
  quiz: { id: 'qz1', title: 'Unit Test 1', status: 'published', state: 'live', startAt: null, endAt: null, durationMinutes: 30, resultsPublished: false },
  serverNow: '2026-11-20T10:10:00.000Z', lastUpdated: '2026-11-20T10:10:00.000Z', pollAfterSeconds: 10,
  counts: { eligible: 3, notStarted: 1, inProgress: 2, stalled: 1, submitted: 0, autoSubmitted: 0, ungraded: 0 },
  page: 1, pageSize: 100, total: 3,
  items: [
    { student: { id: 's1', name: 'Asha Patil', loginId: 'asha' }, rollNo: '1', class: { code: 'FYCS', name: 'FY' }, division: { name: 'A' }, status: 'in_progress', stalled: true, attemptsCount: 1,
      attempt: { id: 'at1', attemptNo: 1, status: 'in_progress', startedAt: null, endsAt: null, submittedAt: null, remainingSeconds: 600, lastSeq: 3, lastSavedAt: '2026-11-20T10:07:00.000Z', extendedMinutes: 0 } },
    { student: { id: 's2', name: 'Bhavesh K', loginId: 'bhavesh' }, rollNo: '2', class: { code: 'FYCS', name: 'FY' }, division: { name: 'A' }, status: 'in_progress', stalled: false, attemptsCount: 1,
      attempt: { id: 'at2', attemptNo: 1, status: 'in_progress', startedAt: null, endsAt: null, submittedAt: null, remainingSeconds: 1200, lastSeq: 9, lastSavedAt: '2026-11-20T10:09:55.000Z', extendedMinutes: 5 } },
    { student: { id: 's3', name: 'Chitra D', loginId: 'chitra' }, rollNo: '3', class: { code: 'FYCS', name: 'FY' }, division: { name: 'A' }, status: 'not_started', stalled: false, attemptsCount: 0, attempt: null },
  ],
});

beforeEach(() => {
  Object.values(tapi).forEach((f) => f.mockReset());
  tapi.monitor.mockResolvedValue(monitorResponse());
  window.history.replaceState(null, '', '/quizzes/qz1/monitor');
});
afterEach(cleanup);

describe('live monitor', () => {
  it('shows the counts and one row per student, flagging the student with no recent save', async () => {
    auth.user = teacher;
    render(<MonitorPage quizId="qz1" />);
    expect(await screen.findByText('Asha Patil')).toBeTruthy();
    expect(screen.getByText('Bhavesh K')).toBeTruthy();
    expect(screen.getByText('Chitra D')).toBeTruthy();
    expect(screen.getAllByText('No save for a while').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Working').length).toBeGreaterThan(1); // a stats tile, a filter option and the badge of the student who is saving normally
    expect(screen.getByText('+5 min')).toBeTruthy(); // extra time already given
    expect(tapi.monitor).toHaveBeenCalledWith('qz1', expect.objectContaining({ view: 'full' }));
  });

  it('gives the teacher the recovery controls', async () => {
    auth.user = teacher;
    render(<MonitorPage quizId="qz1" />);
    await screen.findByText('Asha Patil');
    expect(screen.getByRole('button', { name: 'Give extra time' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Emergency close' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close attempts past their deadline' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Select Asha Patil' })).toBeTruthy();
  });

  it('is strictly read-only for a head of department', async () => {
    auth.user = hod;
    render(<MonitorPage quizId="qz1" />);
    await screen.findByText('Asha Patil');
    expect(screen.getByText(/You are watching only/)).toBeTruthy();
    for (const name of ['Give extra time', 'Emergency close', 'Close attempts past their deadline']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull();
  });

  it('extends time for everyone still working, with the reason and minutes the teacher typed', async () => {
    auth.user = teacher;
    tapi.extend.mockResolvedValue({ extended: 2 });
    render(<MonitorPage quizId="qz1" />);
    await screen.findByText('Asha Patil');
    fireEvent.click(screen.getByRole('button', { name: 'Give extra time' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Give extra time') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true); // a reason is required
    fireEvent.change(screen.getByLabelText('Extra minutes (1 to 120)'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Power cut in the lab' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(tapi.extend).toHaveBeenCalledWith('qz1', { scope: 'all', minutes: 15, reason: 'Power cut in the lab' }));
    expect(await screen.findByText(/Extra time given to 2 students/)).toBeTruthy();
  });

  it('shows a calm message, keeps the last data, and does not crash when the server cannot be reached', async () => {
    auth.user = teacher;
    render(<MonitorPage quizId="qz1" />);
    await screen.findByText('Asha Patil');
    tapi.monitor.mockRejectedValue(new ApiError(0, 'NETWORK', 'down'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh now' }));
    expect(await screen.findByText(/Cannot refresh right now/)).toBeTruthy();
    expect(screen.getByText('Asha Patil')).toBeTruthy();
  });
});

describe('dialogs', () => {
  it('a reason dialog needs at least 3 characters, sends the trimmed reason, and shows a failure without closing', async () => {
    const onConfirm = vi.fn().mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The quiz is already closed.')).mockResolvedValue(undefined);
    render(<ReasonDialog title="Close the quiz" confirmLabel="Close it" onCancel={() => undefined} onConfirm={onConfirm} />);
    const confirm = screen.getByRole('button', { name: 'Close it' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'ab' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: '  Exam finished early  ' } });
    fireEvent.click(confirm);
    expect(await screen.findByText('The quiz is already closed.')).toBeTruthy();
    expect(onConfirm).toHaveBeenCalledWith('Exam finished early');
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(2));
  });

  it('a modal closes with Escape, keeps Tab inside, and returns focus to where it was', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const { unmount } = render(<Modal title="Example" onClose={onClose}><button type="button">First</button><button type="button">Last</button></Modal>);
    const first = screen.getByRole('button', { name: 'First' });
    const last = screen.getByRole('button', { name: 'Last' });
    expect(document.activeElement).toBe(first);
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' }); // from the last control, Tab wraps to the first
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true }); // and Shift+Tab wraps back
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
