import type { AuthoringQuestion, Difficulty, QuestionType } from './teacherTypes';

/** The question editor's form state and its rules. They mirror the server's (the server still decides); the client only saves a round trip. */
export interface OptionDraft { key: string; id?: string; text: string; correct: boolean }
export interface QuestionDraft {
  type: QuestionType;
  subjectId: string;
  topic: string;
  text: string;
  marks: string;
  difficulty: Difficulty;
  options: OptionDraft[];
  tfCorrect: boolean;
}

let seq = 0;
export const blankOption = (): OptionDraft => ({ key: `opt${++seq}`, text: '', correct: false });

export function newQuestionDraft(subjectId = ''): QuestionDraft {
  return { type: 'mcq', subjectId, topic: '', text: '', marks: '1', difficulty: 'medium', options: [blankOption(), blankOption(), blankOption(), blankOption()], tfCorrect: true };
}

export function draftFromQuestion(q: AuthoringQuestion): QuestionDraft {
  return {
    type: q.type,
    subjectId: q.subjectId,
    topic: q.topic ?? '',
    text: q.text,
    marks: String(q.marks),
    difficulty: q.difficulty,
    options: q.type === 'mcq' ? q.options.map((o) => ({ key: `opt${++seq}`, id: o.optionId, text: o.text, correct: o.optionId === q.correctOptionId })) : [],
    tfCorrect: q.type === 'true_false' ? q.options.find((o) => o.optionId === q.correctOptionId)?.text === 'True' : true,
  };
}

/** Positive, at most 100, at most 2 decimals (D-04). */
export function parseMarks(s: string): number | null {
  const t = s.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= 100 ? n : null;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** Blank rows are simply ignored, so a teacher can leave unused option rows empty. */
export const filledOptions = (d: QuestionDraft): OptionDraft[] => d.options.filter((o) => o.text.trim() !== '');

export function validateQuestion(d: QuestionDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.subjectId) e.subjectId = 'Choose a subject.';
  const text = d.text.trim();
  if (text === '') e.text = 'Write the question.';
  else if (text.length > 2000) e.text = 'At most 2000 characters.';
  if (parseMarks(d.marks) === null) e.marks = 'Enter marks above 0, up to 100, with at most 2 decimals.';
  if (d.topic.trim().length > 100) e.topic = 'At most 100 characters.';
  if (d.type === 'mcq') {
    const filled = filledOptions(d);
    if (filled.length < 2) e.options = 'Give at least 2 options.';
    else if (filled.length > 6) e.options = 'At most 6 options.';
    else if (filled.filter((o) => o.correct).length !== 1) e.options = 'Mark exactly one option as the correct answer.';
    else if (new Set(filled.map((o) => norm(o.text))).size !== filled.length) e.options = 'The options must be different from each other.';
    d.options.forEach((o, i) => {
      if (o.text.trim().length > 500) e[`option.${i}`] = 'At most 500 characters.';
    });
    if (d.options.some((o) => o.correct && o.text.trim() === '')) e.options = 'The correct option cannot be empty.';
  }
  return e;
}

export function toCreateBody(d: QuestionDraft): Record<string, unknown> {
  const common = { subjectId: d.subjectId, ...(d.topic.trim() ? { topic: d.topic.trim() } : {}), text: d.text.trim(), marks: parseMarks(d.marks), difficulty: d.difficulty };
  return d.type === 'mcq'
    ? { type: 'mcq', ...common, options: filledOptions(d).map((o) => ({ text: o.text.trim(), correct: o.correct })) }
    : { type: 'true_false', ...common, correct: d.tfCorrect };
}

/** Only what changed, with the revision the teacher was looking at (the server refuses the edit if someone changed it meanwhile). null = nothing changed. */
export function toUpdateBody(d: QuestionDraft, original: AuthoringQuestion): Record<string, unknown> | null {
  const body: Record<string, unknown> = { revision: original.revision };
  let changed = false;
  const set = (k: string, v: unknown) => {
    body[k] = v;
    changed = true;
  };
  if (d.text.trim() !== original.text) set('text', d.text.trim());
  if (parseMarks(d.marks) !== original.marks) set('marks', parseMarks(d.marks));
  if (d.difficulty !== original.difficulty) set('difficulty', d.difficulty);
  if (d.topic.trim() !== (original.topic ?? '')) set('topic', d.topic.trim()); // '' clears it
  if (original.type === 'mcq') {
    const before = original.options.map((o) => ({ id: o.optionId, text: o.text, correct: o.optionId === original.correctOptionId }));
    const filled = filledOptions(d);
    const after = filled.map((o) => ({ id: o.id, text: o.text.trim(), correct: o.correct }));
    if (JSON.stringify(before) !== JSON.stringify(after)) set('options', filled.map((o) => ({ ...(o.id ? { id: o.id } : {}), text: o.text.trim(), correct: o.correct })));
  } else {
    const was = original.options.find((o) => o.optionId === original.correctOptionId)?.text === 'True';
    if (was !== d.tfCorrect) set('correct', d.tfCorrect);
  }
  return changed ? body : null;
}
