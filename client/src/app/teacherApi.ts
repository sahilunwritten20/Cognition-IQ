import { http } from './api';
import type { Assignment, AttemptDetail, AuthoringQuestion, EligibleStudent, ExtendResult, MonitorResponse, Paged, Quiz, ResultsResponse, SubjectItem, Visibility } from '../core/teacherTypes';

const enc = encodeURIComponent;
type Params = Record<string, string | number | undefined>;
const qs = (p: Params = {}): string => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
};
const post = <T>(path: string, body: unknown = {}) => http.request<T>('POST', path, { body });

/** Teacher and HOD endpoints (HOD: the read ones only; the server enforces it). */
export const tapi = {
  assignments: () => http.request<{ items: Assignment[] }>('GET', '/academics/teaching-assignments/mine'),
  mySubjects: () => http.request<{ items: SubjectItem[] }>('GET', '/questions/my-subjects'),

  questions: (p: Params) => http.request<Paged<AuthoringQuestion>>('GET', `/questions${qs(p)}`),
  question: (id: string) => http.request<AuthoringQuestion>('GET', `/questions/${enc(id)}`),
  createQuestion: (body: unknown) => post<AuthoringQuestion>('/questions', body),
  updateQuestion: (id: string, body: unknown) => http.request<AuthoringQuestion>('PATCH', `/questions/${enc(id)}`, { body }),
  archiveQuestion: (id: string) => post<AuthoringQuestion>(`/questions/${enc(id)}/archive`),
  restoreQuestion: (id: string) => post<AuthoringQuestion>(`/questions/${enc(id)}/restore`),

  quizzes: (p: Params) => http.request<Paged<Quiz>>('GET', `/quizzes${qs(p)}`),
  quiz: (id: string) => http.request<Quiz>('GET', `/quizzes/${enc(id)}`),
  createQuiz: (body: unknown) => post<Quiz>('/quizzes', body),
  updateQuiz: (id: string, body: unknown) => http.request<Quiz>('PATCH', `/quizzes/${enc(id)}`, { body }),
  eligible: (id: string, p: Params) => http.request<Paged<EligibleStudent>>('GET', `/quizzes/${enc(id)}/eligible-students${qs(p)}`),
  publishQuiz: (id: string) => post<Quiz>(`/quizzes/${enc(id)}/publish`),
  unpublishQuiz: (id: string, reason: string) => post<Quiz>(`/quizzes/${enc(id)}/unpublish`, { reason }),
  pauseQuiz: (id: string, reason: string) => post<Quiz>(`/quizzes/${enc(id)}/pause`, { reason }),
  resumeQuiz: (id: string) => post<Quiz>(`/quizzes/${enc(id)}/resume`),
  closeQuiz: (id: string, reason: string) => post<Quiz>(`/quizzes/${enc(id)}/close`, { reason }),
  regenerateCode: (id: string) => post<Quiz>(`/quizzes/${enc(id)}/code/regenerate`),

  monitor: (id: string, p: Params) => http.request<MonitorResponse>('GET', `/quizzes/${enc(id)}/monitor${qs(p)}`),
  extend: (id: string, body: unknown) => post<ExtendResult>(`/quizzes/${enc(id)}/extend`, body),
  emergencyClose: (id: string, reason: string) => post<{ finalized: number; quizStatus: string }>(`/quizzes/${enc(id)}/emergency-close`, { reason }),
  reopen: (id: string, attemptId: string, body: { minutes: number; reason: string }) => post<{ attempt: { id: string; status: string; endsAt: string } }>(`/quizzes/${enc(id)}/attempts/${enc(attemptId)}/reopen`, body),

  results: (id: string, p: Params) => http.request<ResultsResponse>('GET', `/quizzes/${enc(id)}/results${qs(p)}`),
  exportResults: (id: string) => http.request<string>('GET', `/quizzes/${enc(id)}/results/export`, { as: 'text' }),
  finalizeExpired: (id: string) => post<{ finalized: number; stillRunning: number }>(`/quizzes/${enc(id)}/finalize-expired`),
  publishResults: (id: string) => post<{ resultsPublished: boolean; resultVisibility: Visibility }>(`/quizzes/${enc(id)}/results/publish`),
  unpublishResults: (id: string, reason: string) => post<{ resultsPublished: boolean }>(`/quizzes/${enc(id)}/results/unpublish`, { reason }),
  setVisibility: (id: string, visibility: Visibility, reason?: string) => post<{ resultVisibility: Visibility; resultsPublished: boolean }>(`/quizzes/${enc(id)}/results/visibility`, { visibility, ...(reason ? { reason } : {}) }),
  regrade: (id: string, body: unknown) => post<{ revision: number; processed: number; revised: number; skipped: number; resultsPublished: boolean }>(`/quizzes/${enc(id)}/regrade`, body),
  resumeRegrade: (id: string) => post<{ revision: number; processed: number; revised: number; skipped: number }>(`/quizzes/${enc(id)}/regrade/resume`),
  attempt: (id: string, attemptId: string) => http.request<AttemptDetail>('GET', `/quizzes/${enc(id)}/attempts/${enc(attemptId)}`),
};
