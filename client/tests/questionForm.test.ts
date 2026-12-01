import { describe, expect, it } from 'vitest';
import { draftFromQuestion, newQuestionDraft, parseMarks, toCreateBody, toUpdateBody, validateQuestion, type QuestionDraft } from '../src/core/questionForm';
import type { AuthoringQuestion } from '../src/core/teacherTypes';

const mcq = (over: Partial<QuestionDraft> = {}): QuestionDraft => {
  const d = newQuestionDraft('sub1');
  d.text = 'What is a stack?';
  d.options[0] = { ...d.options[0]!, text: 'LIFO structure', correct: true };
  d.options[1] = { ...d.options[1]!, text: 'FIFO structure' };
  return { ...d, ...over };
};
const stored = (over: Partial<AuthoringQuestion> = {}): AuthoringQuestion => ({
  id: 'q1', subjectId: 'sub1', departmentId: 'dep1', topic: 'Stacks', type: 'mcq', text: 'What is a stack?',
  options: [{ optionId: 'oa11', text: 'LIFO structure' }, { optionId: 'ob22', text: 'FIFO structure' }, { optionId: 'oc33', text: 'A tree' }],
  correctOptionId: 'oa11', marks: 2, difficulty: 'medium', status: 'active', mine: true, revision: 4, archivedAt: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...over,
});

describe('marks', () => {
  it('accepts positive numbers up to 100 with at most 2 decimals', () => {
    for (const [s, n] of [['1', 1], ['2.5', 2.5], ['0.25', 0.25], ['100', 100], [' 3 ', 3]] as const) expect(parseMarks(s), s).toBe(n);
    for (const s of ['0', '101', '1.234', '-1', 'abc', '', '1,5', '.5']) expect(parseMarks(s), s).toBeNull();
  });
});

describe('question form: validation', () => {
  it('a new blank draft is not valid, and tells the teacher what is missing', () => {
    const e = validateQuestion(newQuestionDraft(''));
    expect(Object.keys(e).sort()).toEqual(['options', 'subjectId', 'text']);
  });

  it('a complete MCQ is valid, and unused blank option rows are ignored', () => {
    expect(validateQuestion(mcq())).toEqual({});
  });

  it('needs exactly one correct option among the filled ones', () => {
    const none = mcq();
    none.options[0] = { ...none.options[0]!, correct: false };
    expect(validateQuestion(none).options).toContain('exactly one');
    const two = mcq();
    two.options[1] = { ...two.options[1]!, correct: true };
    expect(validateQuestion(two).options).toContain('exactly one');
  });

  it('refuses duplicate options however they are spaced or capitalised, and a correct option left blank', () => {
    const dup = mcq();
    dup.options[1] = { ...dup.options[1]!, text: '  lifo   STRUCTURE ' };
    expect(validateQuestion(dup).options).toContain('different');
    const blankCorrect = mcq();
    blankCorrect.options[2] = { ...blankCorrect.options[2]!, text: '', correct: true };
    expect(validateQuestion(blankCorrect).options).toBeTruthy();
  });

  it('limits the number of options (2 to 6) and the lengths', () => {
    const one = mcq();
    one.options[1] = { ...one.options[1]!, text: '' };
    expect(validateQuestion(one).options).toContain('at least 2');
    const many = mcq();
    many.options = Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, text: `Option ${i}`, correct: i === 0 }));
    expect(validateQuestion(many).options).toContain('At most 6');
    expect(validateQuestion(mcq({ text: 'x'.repeat(2001) })).text).toContain('2000');
    expect(validateQuestion(mcq({ marks: '0' })).marks).toBeTruthy();
  });

  it('true/false needs no options', () => {
    expect(validateQuestion({ ...newQuestionDraft('sub1'), type: 'true_false', text: 'A stack is LIFO.', options: [] })).toEqual({});
  });
});

describe('question form: request bodies', () => {
  it('builds the create body for MCQ without blank rows or an empty topic', () => {
    expect(toCreateBody(mcq())).toEqual({
      type: 'mcq', subjectId: 'sub1', text: 'What is a stack?', marks: 1, difficulty: 'medium',
      options: [{ text: 'LIFO structure', correct: true }, { text: 'FIFO structure', correct: false }],
    });
    expect(toCreateBody(mcq({ topic: ' Stacks ' })).topic).toBe('Stacks');
  });

  it('builds the create body for true/false', () => {
    expect(toCreateBody({ ...newQuestionDraft('sub1'), type: 'true_false', text: ' A stack is LIFO. ', tfCorrect: false, options: [] })).toEqual({
      type: 'true_false', subjectId: 'sub1', text: 'A stack is LIFO.', marks: 1, difficulty: 'medium', correct: false,
    });
  });

  it('an edit form starts from the stored question and, unchanged, sends nothing', () => {
    expect(toUpdateBody(draftFromQuestion(stored()), stored())).toBeNull();
  });

  it('sends only what changed, with the revision the teacher was editing', () => {
    const d = draftFromQuestion(stored());
    d.text = 'What is a stack data structure?';
    d.marks = '3';
    expect(toUpdateBody(d, stored())).toEqual({ revision: 4, text: 'What is a stack data structure?', marks: 3 });
  });

  it('keeps the ids of existing options (so earlier attempts and regrades stay valid), and new options have none', () => {
    const d = draftFromQuestion(stored());
    d.options[1] = { ...d.options[1]!, text: 'First in, first out' };
    d.options.push({ key: 'new1', text: 'A graph', correct: false });
    const body = toUpdateBody(d, stored());
    expect(body?.options).toEqual([
      { id: 'oa11', text: 'LIFO structure', correct: true },
      { id: 'ob22', text: 'First in, first out', correct: false },
      { id: 'oc33', text: 'A tree', correct: false },
      { text: 'A graph', correct: false },
    ]);
  });

  it('changing which option is correct counts as a change; clearing the topic sends an empty topic', () => {
    const d = draftFromQuestion(stored());
    d.options[0] = { ...d.options[0]!, correct: false };
    d.options[2] = { ...d.options[2]!, correct: true };
    d.topic = '';
    const body = toUpdateBody(d, stored());
    expect(body?.topic).toBe('');
    expect((body?.options as Array<{ id: string; correct: boolean }>).find((o) => o.correct)?.id).toBe('oc33');
  });

  it('true/false: reads the stored correct answer and sends `correct` only when it flips', () => {
    const tf = stored({ type: 'true_false', options: [{ optionId: 'tt11', text: 'True' }, { optionId: 'ff22', text: 'False' }], correctOptionId: 'ff22' });
    const d = draftFromQuestion(tf);
    expect(d.tfCorrect).toBe(false);
    expect(toUpdateBody(d, tf)).toBeNull();
    d.tfCorrect = true;
    expect(toUpdateBody(d, tf)).toEqual({ revision: 4, correct: true });
  });
});
