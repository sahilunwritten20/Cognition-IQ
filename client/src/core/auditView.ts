import { zonedLocalToIso } from './zoned';

export const ACTION_GROUPS: Array<{ prefix: string; label: string }> = [
  { prefix: '', label: 'Everything' },
  { prefix: 'auth.', label: 'Sign-in and accounts' },
  { prefix: 'admin.', label: 'User administration' },
  { prefix: 'academics.', label: 'College structure' },
  { prefix: 'import.', label: 'Student imports' },
  { prefix: 'questions.', label: 'Question bank' },
  { prefix: 'quizzes.', label: 'Quizzes' },
  { prefix: 'attempts.', label: 'Exam attempts' },
  { prefix: 'results.', label: 'Results' },
];

const KNOWN: Record<string, string> = {
  'admin.user_created': 'Created an account',
  'admin.user_approved': 'Approved an account',
  'admin.user_rejected': 'Rejected an account',
  'admin.user_deactivated': 'Deactivated an account',
  'admin.user_activated': 'Reactivated an account',
  'auth.password_changed': 'Changed a password',
  'auth.2fa_enabled': 'Turned on two-factor sign-in',
  'import.validated': 'Checked an import file',
  'import.confirmed': 'Confirmed an import',
  'import.completed': 'An import finished',
  'import.credentials_exported': 'Downloaded the temporary passwords',
  'quizzes.created': 'Created a quiz',
  'quizzes.published': 'Published a quiz',
  'quizzes.closed': 'Closed a quiz',
  'quizzes.time_extended': 'Gave extra time',
  'quizzes.emergency_closed': 'Emergency-closed a quiz',
  'attempts.reopened': 'Reopened an attempt',
  'results.published': 'Released results to students',
  'results.visibility_changed': 'Changed what students see',
  'results.attempts_finalized': 'Closed attempts past their deadline',
};
/** "quizzes.time_extended" -> "Gave extra time"; an action without a friendly name is shown as "Quizzes: time extended". */
export function describeAction(action: string): string {
  const known = KNOWN[action];
  if (known) return known;
  const [group, ...rest] = action.split('.');
  const words = rest.join(' ').replace(/_/g, ' ');
  const head = (group ?? '').charAt(0).toUpperCase() + (group ?? '').slice(1);
  return words ? `${head}: ${words}` : head;
}

const SENSITIVE = /pass|token|secret|key|hash|otp|code/i;
/** One short line from an audit summary. Anything that looks like a secret is hidden even if it ever reached the log (it never should). */
export function summaryText(summary: Record<string, unknown> | null, max = 160): string {
  if (!summary) return '';
  const parts = Object.entries(summary).map(([k, v]) => {
    if (SENSITIVE.test(k)) return `${k}: [hidden]`;
    const text = typeof v === 'string' ? v : JSON.stringify(v);
    return `${k}: ${text}`;
  });
  const line = parts.join('; ');
  return line.length > max ? `${line.slice(0, max - 3)}...` : line; // the whole line, ellipsis included, is at most `max` long
}

export interface AuditFilters { prefix: string; targetId: string; from: string; to: string } // from/to: "YYYY-MM-DD" or ""
/** The API query for the filters; dates are whole days in the college time zone. `error` explains an impossible range. */
export function buildAuditParams(f: AuditFilters, tz: string): { params: Record<string, string>; error: string | null } {
  const params: Record<string, string> = {};
  if (f.prefix) params.actionPrefix = f.prefix;
  if (f.targetId.trim()) params.targetId = f.targetId.trim();
  if (f.from) {
    const iso = zonedLocalToIso(`${f.from}T00:00`, tz);
    if (!iso) return { params, error: 'The "from" date is not a valid date.' };
    params.from = iso;
  }
  if (f.to) {
    const iso = zonedLocalToIso(`${f.to}T23:59`, tz);
    if (!iso) return { params, error: 'The "to" date is not a valid date.' };
    params.to = new Date(Date.parse(iso) + 59_999).toISOString();
  }
  if (params.from && params.to && Date.parse(params.from) > Date.parse(params.to)) return { params, error: 'The "from" date is after the "to" date.' };
  return { params, error: null };
}
