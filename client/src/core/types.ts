// Shapes of the API responses the student app uses. They mirror the server's explicit allow-listed DTOs.
export type Role = 'SUPER_ADMIN' | 'HOD' | 'TEACHER' | 'STUDENT';
export type PendingAction = 'change_password' | 'setup_2fa';

export interface PublicUser {
  id: string;
  name: string;
  loginId: string;
  role: Role;
  status: string;
  departmentId: string | null;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
}

export interface SessionBody {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
  pendingActions: PendingAction[];
}
export type LoginBody = SessionBody | { twoFactorRequired: true; challengeToken: string };

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface StudentQuiz {
  id: string;
  title: string;
  instructions: string | null;
  subject: { id: string; code: string; name: string } | null;
  startAt: string;
  endAt: string;
  durationMinutes: number | null;
  maxAttempts: number;
  attemptsUsed: number;
  attemptsLeft: number;
  activeAttemptId: string | null;
  requiresCode: boolean;
  totalMarks: number;
  questionCount: number;
  state: string;
  available: boolean;
  reason: string | null;
  reasonText: string | null;
}

export interface QuestionOption {
  optionId: string;
  text: string;
}
export interface ExamQuestion {
  questionId: string;
  type: 'mcq' | 'true_false';
  text: string;
  options: QuestionOption[];
  marks: number;
  sequence: number;
}

export type AttemptStatus = 'in_progress' | 'submitted' | 'auto_submitted' | 'invalidated';
export interface AttemptInfo {
  id: string;
  quizId: string;
  attemptNo: number;
  status: AttemptStatus;
  startedAt: string;
  endsAt: string;
  submittedAt: string | null;
  lastSeq: number;
}
export interface SavedAnswer {
  questionId: string;
  selectedOptionId: string | null;
}
/** An attempt in progress: everything the exam screen needs. */
export interface LiveAttempt {
  attempt: AttemptInfo;
  quiz: { title: string; instructions: string | null; totalMarks: number; questionCount: number };
  questions: ExamQuestion[];
  answers: SavedAnswer[];
  serverNow: string;
  resumed?: boolean;
}
/** A finished attempt: status only (no score, no answers). */
export interface FinalAttempt {
  attempt: AttemptInfo;
  serverNow: string;
  lateRejected?: boolean;
}
export type AttemptResponse = LiveAttempt | FinalAttempt;
export const isLive = (r: AttemptResponse): r is LiveAttempt => 'questions' in r;

export interface AnswerChange {
  questionId: string;
  selectedOptionId: string | null;
}
export interface SaveResult {
  ok: true;
  lastSeq: number;
  stale: boolean;
  serverNow: string;
  endsAt: string;
}

export interface ResultListItem {
  quizId: string;
  title: string;
  subject: { code: string; name: string } | null;
  visibility: 'score_only' | 'score_and_answers';
  releasedAt: string | null;
  attemptNo: number;
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean | null;
}
export interface ReviewItem {
  questionId: string;
  sequence: number;
  text: string;
  options: QuestionOption[];
  marks: number;
  selectedOptionId: string | null;
  correctOptionId: string | null;
  awarded: number;
  isCorrect: boolean;
}
export interface ResultDetail {
  quiz: { id: string; title: string; totalMarks: number; passMarks: number | null };
  visibility: 'score_only' | 'score_and_answers';
  releasedAt: string | null;
  result: { attemptNo: number; status: AttemptStatus; score: number; totalMarks: number; percentage: number; passed: boolean | null; submittedAt: string | null };
  attempts: Array<{ attemptNo: number; status: AttemptStatus; score: number | null; submittedAt: string | null }>;
  review?: ReviewItem[];
}
