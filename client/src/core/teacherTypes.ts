// Shapes of the teacher / HOD API responses (explicit DTOs on the server). Student-facing shapes live in types.ts.
import type { AttemptStatus } from './types';

export interface Ref { id: string; code: string; name: string }
export interface DivisionRef { id: string; name: string }
export interface PersonRef { id: string; name: string; loginId: string }

export interface SubjectItem { id: string; code: string; name: string; departmentId: string }
export interface Assignment {
  id: string;
  subject: Ref | null;
  class: Ref | null;
  division: DivisionRef | null;
  academicYearId: string;
  departmentId: string;
  active: boolean;
}

export type Difficulty = 'easy' | 'medium' | 'hard';
export type QuestionType = 'mcq' | 'true_false';
export interface AuthoringQuestion {
  id: string;
  subjectId: string;
  departmentId: string;
  topic: string | null;
  type: QuestionType;
  text: string;
  options: Array<{ optionId: string; text: string }>;
  correctOptionId: string;
  marks: number;
  difficulty: Difficulty;
  status: 'active' | 'archived';
  mine: boolean;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type QuizStatus = 'draft' | 'published' | 'paused' | 'closed';
export type QuizState = 'draft' | 'scheduled' | 'live' | 'ended' | 'paused' | 'closed';
export type AccessMode = 'scheduled' | 'code' | 'both';
export type Visibility = 'hidden' | 'score_only' | 'score_and_answers';
export interface QuizTarget { classId: string; class: Ref | null; divisionId: string; division: DivisionRef | null }
export interface Quiz {
  id: string;
  title: string;
  instructions: string | null;
  subject: Ref | null;
  departmentId: string;
  targets: QuizTarget[];
  items: Array<{ questionId: string; marks: number }>;
  questionCount: number;
  totalMarks: number;
  startAt: string | null;
  endAt: string | null;
  durationMinutes: number | null;
  maxAttempts: number;
  accessMode: AccessMode;
  requiresCode: boolean;
  hasCode: boolean;
  /** Present ONLY in the response that created or rotated the code. Never retrievable again. */
  accessCode?: string;
  resultVisibility: Visibility;
  resultsPublished: boolean;
  resultsPublishedAt: string | null;
  passMarks: number | null;
  gradingRevision: number;
  correctionCount: number;
  status: QuizStatus;
  state: QuizState;
  statusReason: string | null;
  revision: number;
  mine: boolean;
  publishedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface EligibleStudent {
  student: PersonRef | null;
  rollNo: string;
  classId: string;
  divisionId: string;
  accountStatus: string;
  eligible: boolean;
}

export type MonitorStatus = 'not_started' | 'in_progress' | 'submitted' | 'auto_submitted';
export interface MonitorRow {
  student: PersonRef | null;
  rollNo: string;
  class: { code: string; name: string } | null;
  division: { name: string } | null;
  status: MonitorStatus;
  stalled: boolean;
  attemptsCount: number;
  attempt: {
    id: string;
    attemptNo: number;
    status: AttemptStatus;
    startedAt: string | null;
    endsAt: string | null;
    submittedAt: string | null;
    remainingSeconds: number | null;
    lastSeq: number;
    lastSavedAt: string | null;
    extendedMinutes: number;
  } | null;
}
export interface MonitorCounts { eligible: number; notStarted: number; inProgress: number; stalled: number; submitted: number; autoSubmitted: number; ungraded: number }
export interface MonitorResponse {
  quiz: { id: string; title: string; status: QuizStatus; state: QuizState; startAt: string | null; endAt: string | null; durationMinutes: number | null; resultsPublished: boolean };
  serverNow: string;
  lastUpdated: string;
  pollAfterSeconds: number;
  counts: MonitorCounts;
  items?: MonitorRow[];
  page?: number;
  pageSize?: number;
  total?: number;
}
export interface ExtendResult { extended: number; capped?: number; expired?: number }

export type ResultStatus = 'not_started' | 'in_progress' | 'grading_pending' | 'submitted' | 'auto_submitted';
export interface ResultRow {
  student: PersonRef | null;
  rollNo: string;
  class: { code: string; name: string } | null;
  division: { name: string } | null;
  status: ResultStatus;
  running: boolean;
  attemptsCount: number;
  attempts: Array<{ attemptNo: number; status: AttemptStatus; gradingStatus: string; score: number | null; totalMarks: number | null; submittedAt: string | null }>;
  counted: { attemptNo: number; score: number; totalMarks: number; submittedAt: string | null } | null;
  score: number | null;
  totalMarks: number;
  percentage: number | null;
  passed: boolean | null;
}
export interface ResultsSummary {
  enrolled: number;
  notStarted: number;
  inProgress: number;
  gradingPending: number;
  completed: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  passed: number | null;
  failed: number | null;
}
export interface ResultsResponse {
  quiz: { id: string; title: string; status: QuizStatus; totalMarks: number; passMarks: number | null; resultVisibility: Visibility; resultsPublished: boolean; resultsPublishedAt: string | null; gradingRevision: number };
  summary: ResultsSummary;
  items: ResultRow[];
  page: number;
  pageSize: number;
  total: number;
}
export interface AttemptDetail {
  attempt: { id: string; attemptNo: number; status: AttemptStatus; startedAt: string | null; endsAt: string | null; submittedAt: string | null; lastSeq: number; student: PersonRef | null };
  grading: { status: string; score: number | null; totalMarks: number | null; revision: number; gradedAt: string | null; history: Array<{ revision: number; score: number; totalMarks: number; gradedAt: string | null }> };
  questions: Array<{
    questionId: string;
    sequence: number;
    type: QuestionType;
    text: string;
    options: Array<{ optionId: string; text: string }>;
    marks: number;
    selectedOptionId: string | null;
    correctOptionId: string | null;
    awarded: number | null;
    correct: boolean | null;
    adjusted: boolean;
  }>;
}
export interface Paged<T> { items: T[]; page: number; pageSize: number; total: number }
