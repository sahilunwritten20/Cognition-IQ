import { parseMarks } from './questionForm';
import type { AccessMode, Quiz, Visibility } from './teacherTypes';
import { isoToZonedLocal, zonedLocalToIso } from './zoned';

/** The quiz builder's form state and rules (the server still decides; see publishProblems in the server's quiz service). */
export interface QuizDraft {
  title: string;
  instructions: string;
  subjectId: string;
  targets: Array<{ classId: string; divisionId: string }>;
  /** `marks` is a text field: '' means "use the question's own marks". */
  items: Array<{ questionId: string; marks: string }>;
  startAt: string; // "YYYY-MM-DDTHH:mm" in the college time zone
  endAt: string;
  durationMinutes: string;
  maxAttempts: string;
  passMarks: string;
  accessMode: AccessMode;
  resultVisibility: Visibility;
}

export const emptyQuizDraft = (): QuizDraft => ({
  title: '', instructions: '', subjectId: '', targets: [], items: [], startAt: '', endAt: '', durationMinutes: '', maxAttempts: '1', passMarks: '', accessMode: 'scheduled', resultVisibility: 'hidden',
});

export function draftFromQuiz(q: Quiz, tz: string): QuizDraft {
  return {
    title: q.title,
    instructions: q.instructions ?? '',
    subjectId: q.subject?.id ?? '',
    targets: q.targets.map((t) => ({ classId: t.classId, divisionId: t.divisionId })),
    items: q.items.map((i) => ({ questionId: i.questionId, marks: String(i.marks) })),
    startAt: isoToZonedLocal(q.startAt, tz),
    endAt: isoToZonedLocal(q.endAt, tz),
    durationMinutes: q.durationMinutes === null ? '' : String(q.durationMinutes),
    maxAttempts: String(q.maxAttempts),
    passMarks: q.passMarks === null ? '' : String(q.passMarks),
    accessMode: q.accessMode,
    resultVisibility: q.resultVisibility,
  };
}

const intIn = (s: string, lo: number, hi: number): number | null => {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= lo && n <= hi ? n : null;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Rules for SAVING a draft (a draft may be incomplete). Readiness for publishing is publishProblems(). */
export function validateQuizDraft(d: QuizDraft, tz: string): Record<string, string> {
  const e: Record<string, string> = {};
  const title = d.title.trim();
  if (title.length < 3) e.title = 'The title needs at least 3 characters.';
  else if (title.length > 200) e.title = 'At most 200 characters.';
  if (d.instructions.trim().length > 5000) e.instructions = 'At most 5000 characters.';
  if (!d.subjectId) e.subjectId = 'Choose a subject.';
  if (d.targets.length < 1) e.targets = 'Choose at least one class and division.';
  else if (d.targets.length > 10) e.targets = 'At most 10 classes and divisions.';
  if (d.items.length > 200) e.items = 'At most 200 questions.';
  d.items.forEach((it, i) => {
    if (it.marks.trim() !== '' && parseMarks(it.marks) === null) e[`items.${i}`] = 'Marks above 0, up to 100, at most 2 decimals.';
  });
  const start = d.startAt.trim() === '' ? null : zonedLocalToIso(d.startAt, tz);
  const end = d.endAt.trim() === '' ? null : zonedLocalToIso(d.endAt, tz);
  if (d.startAt.trim() !== '' && start === null) e.startAt = 'Enter a valid date and time.';
  if (d.endAt.trim() !== '' && end === null) e.endAt = 'Enter a valid date and time.';
  if (start && end && Date.parse(end) <= Date.parse(start)) e.endAt = 'The end must be after the start.';
  if (d.durationMinutes.trim() !== '' && intIn(d.durationMinutes, 1, 480) === null) e.durationMinutes = 'Whole minutes, from 1 to 480.';
  if (intIn(d.maxAttempts, 1, 5) === null) e.maxAttempts = 'From 1 to 5 attempts.';
  if (d.passMarks.trim() !== '' && parseMarks(d.passMarks) === null) e.passMarks = 'Marks above 0, at most 2 decimals.';
  return e;
}

export function totalMarks(d: QuizDraft, bank: Map<string, { marks: number }>): number {
  return round2(d.items.reduce((s, i) => s + (parseMarks(i.marks) ?? bank.get(i.questionId)?.marks ?? 0), 0));
}

/** What the server will check when the teacher presses Publish, so the teacher sees it first. Empty = ready. */
export function publishProblems(d: QuizDraft, total: number, nowMs: number, tz: string): string[] {
  const p: string[] = [];
  if (d.items.length === 0) p.push('Add at least one question.');
  else if (!(total > 0)) p.push('The total marks must be greater than 0.');
  const pass = parseMarks(d.passMarks);
  if (pass !== null && pass > total) p.push('The pass marks cannot be more than the total marks.');
  const start = d.startAt.trim() === '' ? null : zonedLocalToIso(d.startAt, tz);
  const end = d.endAt.trim() === '' ? null : zonedLocalToIso(d.endAt, tz);
  if (!start) p.push('Set the start time.');
  if (!end) p.push('Set the end time.');
  if (start && end) {
    if (Date.parse(end) <= Date.parse(start)) p.push('The end time must be after the start time.');
    else if (Date.parse(end) <= nowMs) p.push('The end time has already passed.');
  }
  const duration = intIn(d.durationMinutes, 1, 480);
  if (duration === null) p.push('Set the duration in minutes.');
  else if (start && end && duration * 60_000 > Date.parse(end) - Date.parse(start)) p.push('The duration is longer than the time between start and end.');
  return p;
}

const itemsBody = (d: QuizDraft) => d.items.map((i) => ({ questionId: i.questionId, ...(parseMarks(i.marks) !== null ? { marks: parseMarks(i.marks) } : {}) }));

export function toCreateBody(d: QuizDraft, tz: string): Record<string, unknown> {
  return {
    title: d.title.trim(),
    ...(d.instructions.trim() ? { instructions: d.instructions.trim() } : {}),
    subjectId: d.subjectId,
    targets: d.targets,
    items: itemsBody(d),
    ...(d.startAt.trim() ? { startAt: zonedLocalToIso(d.startAt, tz) } : {}),
    ...(d.endAt.trim() ? { endAt: zonedLocalToIso(d.endAt, tz) } : {}),
    ...(d.durationMinutes.trim() ? { durationMinutes: Number(d.durationMinutes) } : {}),
    maxAttempts: Number(d.maxAttempts),
    ...(d.passMarks.trim() ? { passMarks: parseMarks(d.passMarks) } : {}),
    accessMode: d.accessMode,
    resultVisibility: d.resultVisibility,
  };
}

const sameTargets = (a: Array<{ classId: string; divisionId: string }>, b: Array<{ classId: string; divisionId: string }>) =>
  a.length === b.length && [...a].map((t) => `${t.classId}:${t.divisionId}`).sort().join('|') === [...b].map((t) => `${t.classId}:${t.divisionId}`).sort().join('|');

/** Only what changed, plus the revision the teacher was editing. null = nothing changed. The subject of a quiz never changes. */
export function toUpdateBody(d: QuizDraft, original: Quiz, tz: string): Record<string, unknown> | null {
  const before = draftFromQuiz(original, tz);
  const body: Record<string, unknown> = { revision: original.revision };
  let changed = false;
  const set = (k: string, v: unknown) => {
    body[k] = v;
    changed = true;
  };
  if (d.title.trim() !== before.title) set('title', d.title.trim());
  if (d.instructions.trim() !== before.instructions) set('instructions', d.instructions.trim()); // '' clears it
  if (!sameTargets(d.targets, before.targets)) set('targets', d.targets);
  if (JSON.stringify(itemsBody(d)) !== JSON.stringify(itemsBody(before))) set('items', itemsBody(d));
  if (d.startAt !== before.startAt) set('startAt', d.startAt.trim() ? zonedLocalToIso(d.startAt, tz) : null);
  if (d.endAt !== before.endAt) set('endAt', d.endAt.trim() ? zonedLocalToIso(d.endAt, tz) : null);
  if (d.durationMinutes.trim() !== before.durationMinutes) set('durationMinutes', d.durationMinutes.trim() ? Number(d.durationMinutes) : null);
  if (d.maxAttempts.trim() !== before.maxAttempts) set('maxAttempts', Number(d.maxAttempts));
  if (d.passMarks.trim() !== before.passMarks) set('passMarks', d.passMarks.trim() ? parseMarks(d.passMarks) : null);
  if (d.accessMode !== before.accessMode) set('accessMode', d.accessMode);
  if (d.resultVisibility !== before.resultVisibility) set('resultVisibility', d.resultVisibility);
  return changed ? body : null;
}
