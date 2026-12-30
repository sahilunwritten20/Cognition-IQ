import type { LiveAttempt, PublicUser } from '../../src/core/types';

export const ISO = '2026-11-20T10:00:00.000Z';
export const IN_30_MIN = new Date(Date.now() + 30 * 60_000).toISOString();

export const student: PublicUser = { id: 'u1', name: 'Asha Patil', loginId: 'asha.patil', role: 'STUDENT', status: 'active', departmentId: null, mustChangePassword: false, twoFactorEnabled: false, createdAt: ISO };
export const teacher: PublicUser = { ...student, id: 'u2', name: 'Dr. Rao', loginId: 'rao.teacher', role: 'TEACHER' };
export const hod: PublicUser = { ...student, id: 'u3', name: 'Prof. Iyer', loginId: 'iyer.hod', role: 'HOD', twoFactorEnabled: true };

/** A running attempt with two questions; the deadline is 30 minutes from now. */
export function liveAttempt(over: Partial<LiveAttempt> = {}): LiveAttempt {
  return {
    attempt: { id: 'att1', quizId: 'quiz1', attemptNo: 1, status: 'in_progress', startedAt: ISO, endsAt: IN_30_MIN, submittedAt: null, lastSeq: 0 },
    quiz: { title: 'Unit Test 1', instructions: null, totalMarks: 3, questionCount: 2 },
    questions: [
      { questionId: 'q1', type: 'mcq', text: 'What is a stack?', options: [{ optionId: 'o1', text: 'LIFO' }, { optionId: 'o2', text: 'FIFO' }], marks: 2, sequence: 1 },
      { questionId: 'q2', type: 'true_false', text: 'A queue is FIFO.', options: [{ optionId: 't', text: 'True' }, { optionId: 'f', text: 'False' }], marks: 1, sequence: 2 },
    ],
    answers: [],
    serverNow: new Date().toISOString(),
    ...over,
  };
}
