// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/core/http';
import type { StudentQuiz } from '../../src/core/types';
import { student } from './fixtures';

const api = vi.hoisted(() => ({ quizzes: vi.fn() }));
vi.mock('../../src/app/api', () => ({ api, http: {} }));
vi.mock('../../src/app/AuthContext', () => ({ useAuth: () => ({ user: student, logout: vi.fn() }) }));

import { QuizListPage } from '../../src/pages/QuizListPage';

const quiz = (over: Partial<StudentQuiz>): StudentQuiz => ({
  id: 'q1', title: 'Quiz', instructions: null, subject: { id: 's', code: 'DS', name: 'Data Structures' }, startAt: '2026-11-20T04:00:00.000Z', endAt: '2026-11-20T08:00:00.000Z',
  durationMinutes: 30, maxAttempts: 1, attemptsUsed: 0, attemptsLeft: 1, activeAttemptId: null, requiresCode: false, totalMarks: 10, questionCount: 5, state: 'live', available: true, reason: null, reasonText: null, ...over,
});

beforeEach(() => {
  api.quizzes.mockReset();
  window.history.replaceState(null, '', '/');
});
afterEach(cleanup);

describe('student quiz list', () => {
  it('puts a running exam first with a Resume button, an open quiz next, and explains the ones that are not available', async () => {
    api.quizzes.mockResolvedValue({ items: [
      quiz({ id: 'a', title: 'Resume me', activeAttemptId: 'att9' }),
      quiz({ id: 'b', title: 'Open quiz' }),
      quiz({ id: 'c', title: 'Tomorrow quiz', available: false, state: 'scheduled', reason: 'not_started', reasonText: 'This quiz has not started yet.' }),
      quiz({ id: 'd', title: 'Old quiz', available: false, state: 'ended', reason: 'ended', reasonText: 'This quiz has ended.' }),
    ], page: 1, pageSize: 100, total: 4 });
    render(<QuizListPage />);
    expect(await screen.findByText('Resume me')).toBeTruthy();
    const resume = screen.getByRole('link', { name: 'Resume exam' }) as HTMLAnchorElement;
    expect(resume.getAttribute('href')).toBe('/exam/att9');
    expect((screen.getByRole('link', { name: 'View and start' }) as HTMLAnchorElement).getAttribute('href')).toBe('/quizzes/b');
    expect(screen.getByText('This quiz has not started yet.')).toBeTruthy();
    expect(screen.getByText('This quiz has ended.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Available now' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Coming up' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Earlier and unavailable' })).toBeTruthy();
  });

  it('says so when there are no quizzes', async () => {
    api.quizzes.mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 });
    render(<QuizListPage />);
    expect(await screen.findByText('You have no quizzes at the moment.')).toBeTruthy();
  });

  it('shows a calm message and a retry when the server cannot be reached', async () => {
    api.quizzes.mockRejectedValue(new ApiError(0, 'NETWORK', 'down'));
    render(<QuizListPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Check your connection');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
