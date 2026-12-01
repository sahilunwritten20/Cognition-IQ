import { HttpClient } from '../core/http';
import type { AnswerChange, AttemptResponse, FinalAttempt, LiveAttempt, LoginBody, Page, ResultDetail, ResultListItem, SaveResult, SessionBody, StudentQuiz } from '../core/types';

/** The single HTTP client of the app. The access token lives in memory only; the refresh token is an HttpOnly cookie. */
export const http = new HttpClient({ fetchFn: (input, init) => fetch(input, init) });

const enc = encodeURIComponent;

export const api = {
  login: (loginId: string, password: string) => http.request<LoginBody>('POST', '/auth/login', { auth: false, body: { loginId, password } }),
  verifyTwoFactor: (challengeToken: string, code: string) => http.request<SessionBody>('POST', '/auth/2fa/verify', { auth: false, body: { challengeToken, code } }),
<<<<<<< HEAD
  setupTwoFactor: () => http.request<{ secret: string; otpauthUrl: string }>('POST', '/auth/2fa/setup'),
  enableTwoFactor: (code: string) => http.request<void>('POST', '/auth/2fa/enable', { body: { code } }),
=======
>>>>>>> 996e42f (fronetned)
  logout: () => http.request<void>('POST', '/auth/logout', { auth: false }),
  changePassword: (currentPassword: string, newPassword: string) => http.request<SessionBody>('POST', '/auth/change-password', { body: { currentPassword, newPassword } }),

  quizzes: () => http.request<Page<StudentQuiz>>('GET', '/student/quizzes?page=1&pageSize=100'),
  start: (quizId: string, accessCode?: string) => http.request<LiveAttempt>('POST', `/student/quizzes/${enc(quizId)}/start`, { body: accessCode ? { accessCode } : {} }),
  attempt: (attemptId: string) => http.request<AttemptResponse>('GET', `/student/attempts/${enc(attemptId)}`),
  save: (attemptId: string, seq: number, answers: AnswerChange[]) => http.request<SaveResult>('PUT', `/student/attempts/${enc(attemptId)}/answers`, { body: { seq, answers } }),
  submit: (attemptId: string, body: { seq?: number; answers?: AnswerChange[] }) => http.request<FinalAttempt>('POST', `/student/attempts/${enc(attemptId)}/submit`, { body }),

  results: () => http.request<Page<ResultListItem>>('GET', '/student/results?page=1&pageSize=100'),
  result: (quizId: string) => http.request<ResultDetail>('GET', `/student/quizzes/${enc(quizId)}/result`),
};
