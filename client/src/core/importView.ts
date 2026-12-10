import type { Tone } from './monitorView';
import type { ImportJob, ImportStatus } from './adminTypes';

export const MAX_BYTES = 2 * 1024 * 1024; // the server's limits (import.service.ts)
export const MAX_ROWS = 5000;
export const EXPECTED_HEADER = ['loginId', 'name', 'rollNo', 'departmentCode', 'classCode', 'divisionName'];

/** A quick look at the file before it is sent, to explain the commonest mistakes in plain words. The server validates everything again. */
export function precheckCsv(text: string, bytes: number): { ok: boolean; problems: string[]; rows: number } {
  const problems: string[] = [];
  const body = text.replace(/^\uFEFF/, '');
  const lines = body.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (bytes === 0 || lines.length === 0) return { ok: false, problems: ['The file is empty.'], rows: 0 };
  if (bytes > MAX_BYTES) problems.push('The file is larger than 2 MB. Split it into smaller files.');
  const first = lines[0] ?? '';
  const header = first.split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
  if (header.join(',') !== EXPECTED_HEADER.map((h) => h.toLowerCase()).join(',')) {
    problems.push(/[;\t]/.test(first) ? 'The columns are separated by semicolons or tabs. Save the file as "CSV (comma delimited)".' : `The first line must be exactly: ${EXPECTED_HEADER.join(',')}`);
  }
  const rows = Math.max(0, lines.length - 1);
  if (rows === 0 && problems.length === 0) problems.push('The file has a header but no students.');
  if (rows > MAX_ROWS) problems.push(`At most ${MAX_ROWS} students per file (this one has ${rows}). Split it.`);
  return { ok: problems.length === 0, problems, rows };
}

export const STATUS_TEXT: Record<ImportStatus, { text: string; tone: Tone }> = {
  validated: { text: 'Checked, waiting for your confirmation', tone: 'warn' },
  queued: { text: 'Waiting to run', tone: 'work' },
  running: { text: 'Running', tone: 'work' },
  completed: { text: 'Completed', tone: 'ok' },
  completed_with_errors: { text: 'Completed with some failures', tone: 'warn' },
  failed: { text: 'Failed', tone: 'bad' },
  cancelled: { text: 'Cancelled', tone: 'idle' },
};

export const canConfirm = (j: Pick<ImportJob, 'status' | 'counts'>): boolean => j.status === 'validated' && j.counts.ready > 0;
export const needsSkipInvalid = (j: Pick<ImportJob, 'counts'>): boolean => j.counts.invalid > 0;
export const canRetry = (j: Pick<ImportJob, 'status'>): boolean => j.status === 'completed_with_errors' || j.status === 'failed';
export const canCancel = (j: Pick<ImportJob, 'status'>): boolean => j.status === 'validated' || j.status === 'queued';
/** While the job is queued or running the page checks again every few seconds. */
export const isActive = (j: Pick<ImportJob, 'status'>): boolean => j.status === 'queued' || j.status === 'running';
export const jobTitle = (j: Pick<ImportJob, 'type' | 'fileName'>): string => (j.type === 'credential_reissue' ? 'Password reissue' : (j.fileName ?? 'Student import'));

export type CredentialsKind = 'none' | 'available' | 'exported' | 'expired' | 'purged';
export function credentialsState(j: ImportJob, nowMs: number): { kind: CredentialsKind; text: string } {
  if (j.status !== 'completed' && j.status !== 'completed_with_errors') return { kind: 'none', text: 'Passwords appear here when the job has finished.' };
  if (j.credentialsPurged) return { kind: 'purged', text: 'The passwords were deleted from the system (retention period over). Reissue them if students still need one.' };
  if (j.credentialsExported) return { kind: 'exported', text: 'The passwords were downloaded once and are no longer stored. If a file was lost, reissue the passwords.' };
  if (j.credentialsAvailable) return { kind: 'available', text: `Ready to download ONCE. They are kept until ${j.credentialsExpiresAt ? new Date(j.credentialsExpiresAt).toLocaleString('en-IN') : 'the retention date'}.` };
  if (j.credentialsExpiresAt && Date.parse(j.credentialsExpiresAt) <= nowMs) return { kind: 'expired', text: 'The download window has passed. Reissue the passwords.' };
  return { kind: 'none', text: 'No new passwords were created by this job (the students already had accounts).' };
}

export type ReissueScope = 'import' | 'class' | 'division' | 'logins';
export interface ReissueDraft { scope: ReissueScope; importJobId: string; classId: string; divisionId: string; loginsText: string; reason: string }

/** Login IDs typed or pasted, separated by new lines, commas, semicolons or spaces: trimmed, lower-cased, without repeats. */
export function parseLogins(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter((s) => s !== ''))];
}

/** The server needs EXACTLY ONE of: an earlier import, a class, a division, or a list of login IDs, and a reason. */
export function buildReissue(d: ReissueDraft): { body: Record<string, unknown> | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const reason = d.reason.trim();
  if (reason.length < 3) errors.reason = 'Give a reason (at least 3 characters). It goes into the audit log.';
  let scope: Record<string, unknown> = {};
  if (d.scope === 'import') {
    if (!d.importJobId) errors.importJobId = 'Choose the import.';
    else scope = { importJobId: d.importJobId };
  } else if (d.scope === 'class') {
    if (!d.classId) errors.classId = 'Choose the class.';
    else scope = { classId: d.classId };
  } else if (d.scope === 'division') {
    if (!d.divisionId) errors.divisionId = 'Choose the division.';
    else scope = { divisionId: d.divisionId };
  } else {
    const logins = parseLogins(d.loginsText);
    if (logins.length === 0) errors.loginsText = 'Enter at least one login ID.';
    else if (logins.length > MAX_ROWS) errors.loginsText = `At most ${MAX_ROWS} login IDs at a time.`;
    else scope = { loginIds: logins };
  }
  return Object.keys(errors).length > 0 ? { body: null, errors } : { body: { ...scope, reason }, errors };
}
