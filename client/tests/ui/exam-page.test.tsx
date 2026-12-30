// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupStore } from '../../src/core/backup';
import { ApiError } from '../../src/core/http';
import { ISO, liveAttempt } from './fixtures';

const api = vi.hoisted(() => ({ attempt: vi.fn(), save: vi.fn(), submit: vi.fn() }));
vi.mock('../../src/app/api', () => ({ api, http: {} }));
vi.mock('../../src/app/AuthContext', () => ({ useAuth: () => ({ user: null, logout: vi.fn() }) }));

import { putBootstrap } from '../../src/app/bootstrap';
import { ExamPage } from '../../src/pages/ExamPage';

const FAST = { debounceMs: 10, retryBaseMs: 20, retryMaxMs: 40 };
const saved = (lastSeq: number) => ({ ok: true, lastSeq, stale: false, serverNow: new Date().toISOString(), endsAt: liveAttempt().attempt.endsAt });
const key = (suffix: string) => `ciq:attempt:att1:${suffix}`;
const backup = () => new BackupStore(window.localStorage);

beforeEach(() => {
  api.attempt.mockReset();
  api.save.mockReset();
  api.submit.mockReset();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/exam/att1');
});
afterEach(cleanup);

describe('exam screen: answering and saving', () => {
  it('shows the questions, saves a chosen answer (cumulative request with a sequence number) and says it is saved', async () => {
    api.save.mockResolvedValue(saved(1));
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    expect(await screen.findByText('What is a stack?')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('LIFO'));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('att1', 1, [{ questionId: 'q1', selectedOptionId: 'o1' }]));
    expect(await screen.findByText('All answers saved')).toBeTruthy();
    expect(window.localStorage.getItem(key('pending'))).toBeNull(); // nothing left unsent on the device
    expect(backup().loadAnswers('att1')).toEqual({ q1: 'o1' }); // but the chosen answer is kept locally
  });

  it('writes the answer to the device BEFORE the server has acknowledged it, and keeps it through an outage', async () => {
    api.save.mockRejectedValue(new ApiError(0, 'NETWORK', 'down'));
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByLabelText('FIFO'));
    expect(backup().loadPending('att1')).toEqual({ q1: 'o2' }); // immediately, with no network involved
    expect(await screen.findByText(/Connection problem|No connection/)).toBeTruthy();
    expect((screen.getByLabelText('FIFO') as HTMLInputElement).checked).toBe(true); // still shown as chosen
    expect(backup().loadPending('att1')).toEqual({ q1: 'o2' }); // and still safe on the device
  });

  it('recovers by itself when the connection returns, resending the answer', async () => {
    api.save.mockRejectedValueOnce(new ApiError(0, 'NETWORK', 'down')).mockResolvedValue(saved(2));
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByLabelText('LIFO'));
    expect(await screen.findByText('All answers saved', {}, { timeout: 3000 })).toBeTruthy();
    expect(api.save).toHaveBeenCalledTimes(2);
    expect(api.save.mock.calls[1]?.[1]).toBeGreaterThan(api.save.mock.calls[0]?.[1]); // a higher sequence number the second time
  });

  it('lets the student change and clear an answer', async () => {
    api.save.mockResolvedValue(saved(1));
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByLabelText('LIFO'));
    fireEvent.click(screen.getByLabelText('FIFO'));
    expect((screen.getByLabelText('FIFO') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear my answer' }));
    expect((screen.getByLabelText('FIFO') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole('button', { name: 'Question 1, not answered' })).toBeTruthy();
  });

  it('moves between questions and shows which are answered', async () => {
    api.save.mockResolvedValue(saved(1));
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByLabelText('LIFO'));
    expect(screen.getByRole('button', { name: 'Question 1, answered' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('A queue is FIFO.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('exam screen: opening and resuming', () => {
  it('after a refresh, answers the server never acknowledged are merged back in and sent', async () => {
    window.localStorage.setItem(key('pending'), JSON.stringify({ v: 1, savedAt: Date.now(), data: { q1: 'o2' } }));
    api.attempt.mockResolvedValue(liveAttempt({ attempt: { ...liveAttempt().attempt, lastSeq: 4 }, answers: [{ questionId: 'q2', selectedOptionId: 't' }] }));
    api.save.mockResolvedValue(saved(5));
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    expect((screen.getByLabelText('FIFO') as HTMLInputElement).checked).toBe(true); // from the device
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('att1', 5, [{ questionId: 'q1', selectedOptionId: 'o2' }])); // above the server's seq
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect((screen.getByLabelText('True') as HTMLInputElement).checked).toBe(true); // from the server
  });

  it('opens from the copy kept on the device when the server cannot be reached, and says so', async () => {
    backup().savePayload('att1', liveAttempt());
    backup().saveAnswers('att1', { q1: 'o1' });
    api.attempt.mockRejectedValue(new ApiError(0, 'NETWORK', 'down'));
    render(<ExamPage attemptId="att1" config={FAST} />);
    expect(await screen.findByText('What is a stack?')).toBeTruthy();
    expect((screen.getByLabelText('LIFO') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/opened from the copy on this device/)).toBeTruthy();
  });

  it('without any copy and without a connection, it explains and offers to try again', async () => {
    api.attempt.mockRejectedValue(new ApiError(0, 'NETWORK', 'down'));
    render(<ExamPage attemptId="att1" config={FAST} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Check your connection');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('shows the outcome, not the questions, for an attempt that is already over', async () => {
    api.attempt.mockResolvedValue({ attempt: { ...liveAttempt().attempt, status: 'auto_submitted', submittedAt: ISO }, serverNow: ISO });
    render(<ExamPage attemptId="att1" config={FAST} />);
    expect(await screen.findByText('Your exam has been submitted')).toBeTruthy();
    expect(screen.getByText(/Time ended and your saved answers were submitted/)).toBeTruthy();
    expect(screen.queryByText('What is a stack?')).toBeNull();
  });
});

describe('exam screen: submitting and the server ending the exam', () => {
  it('asks for confirmation with the unanswered count, then submits and clears the device copy', async () => {
    api.save.mockResolvedValue(saved(1));
    api.submit.mockResolvedValue({ attempt: { ...liveAttempt().attempt, status: 'submitted', submittedAt: ISO }, serverNow: ISO });
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByLabelText('LIFO'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit exam' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/1 question is still unanswered/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Submit exam' }));
    expect(await screen.findByText('Your exam has been submitted')).toBeTruthy();
    expect(api.submit).toHaveBeenCalledTimes(1);
    expect(window.localStorage.length).toBe(0); // nothing of the exam is left on the device
  });

  it('"Go back" closes the dialog without submitting', async () => {
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByRole('button', { name: 'Submit exam' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('if the submit cannot be delivered, says the answers are safe and lets the student try again', async () => {
    api.save.mockResolvedValue(saved(1));
    api.submit.mockRejectedValueOnce(new ApiError(0, 'NETWORK', 'down')).mockResolvedValue({ attempt: { ...liveAttempt().attempt, status: 'submitted', submittedAt: ISO }, serverNow: ISO });
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByRole('button', { name: 'Submit exam' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Submit exam' }));
    expect(await screen.findByText('Could not submit yet')).toBeTruthy();
    expect(screen.getByText(/Your answers are safe on this device/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again now' }));
    expect(await screen.findByText('Your exam has been submitted')).toBeTruthy();
  });

  it('when the teacher closes the exam, the next save shows that it has ended', async () => {
    api.save.mockRejectedValue(new ApiError(409, 'ATTEMPT_FINISHED', 'This attempt is already over.'));
    putBootstrap(liveAttempt());
    render(<ExamPage attemptId="att1" config={FAST} />);
    await screen.findByText('What is a stack?');
    fireEvent.click(screen.getByLabelText('LIFO'));
    expect(await screen.findByText('Your exam has ended')).toBeTruthy();
    expect(screen.getByText('This attempt has already been submitted.')).toBeTruthy();
  });
});
