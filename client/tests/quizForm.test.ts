import { describe, expect, it } from 'vitest';
import { draftFromQuiz, emptyQuizDraft, publishProblems, toCreateBody, toUpdateBody, totalMarks, validateQuizDraft, type QuizDraft } from '../src/core/quizForm';
import type { Quiz } from '../src/core/teacherTypes';

const TZ = 'Asia/Kolkata';
const quiz = (over: Partial<Quiz> = {}): Quiz => ({
  id: 'qz1', title: 'Unit test 1', instructions: null, subject: { id: 'sub1', code: 'DS', name: 'Data Structures' }, departmentId: 'dep1',
  targets: [{ classId: 'c1', class: null, divisionId: 'd1', division: null }], items: [{ questionId: 'qa', marks: 2 }, { questionId: 'qb', marks: 3 }], questionCount: 2, totalMarks: 5,
  startAt: '2026-11-20T03:30:00.000Z', endAt: '2026-11-20T05:30:00.000Z', durationMinutes: 30, maxAttempts: 1, accessMode: 'scheduled', requiresCode: false, hasCode: false,
  resultVisibility: 'hidden', resultsPublished: false, resultsPublishedAt: null, passMarks: null, gradingRevision: 0, correctionCount: 0, status: 'draft', state: 'draft', statusReason: null,
  revision: 3, mine: true, publishedAt: null, closedAt: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', ...over,
});
const filled = (over: Partial<QuizDraft> = {}): QuizDraft => ({ ...draftFromQuiz(quiz(), TZ), ...over });
const NOW = Date.parse('2026-11-19T00:00:00.000Z');

describe('quiz form: saving a draft', () => {
  it('an empty draft says what is missing; a draft may be saved without questions or a schedule', () => {
    expect(Object.keys(validateQuizDraft(emptyQuizDraft(), TZ)).sort()).toEqual(['subjectId', 'targets', 'title']);
    const minimal: QuizDraft = { ...emptyQuizDraft(), title: 'Quiz one', subjectId: 'sub1', targets: [{ classId: 'c1', divisionId: 'd1' }] };
    expect(validateQuizDraft(minimal, TZ)).toEqual({});
  });

  it('checks the schedule, duration, attempts, marks and item marks', () => {
    expect(validateQuizDraft(filled({ startAt: '2026-11-20T10:00', endAt: '2026-11-20T09:00' }), TZ).endAt).toContain('after the start');
    expect(validateQuizDraft(filled({ startAt: '2026-02-31T10:00' }), TZ).startAt).toBeTruthy();
    expect(validateQuizDraft(filled({ durationMinutes: '0' }), TZ).durationMinutes).toBeTruthy();
    expect(validateQuizDraft(filled({ durationMinutes: '481' }), TZ).durationMinutes).toBeTruthy();
    expect(validateQuizDraft(filled({ durationMinutes: '2.5' }), TZ).durationMinutes).toBeTruthy();
    expect(validateQuizDraft(filled({ maxAttempts: '6' }), TZ).maxAttempts).toBeTruthy();
    expect(validateQuizDraft(filled({ passMarks: '-1' }), TZ).passMarks).toBeTruthy();
    expect(validateQuizDraft(filled({ items: [{ questionId: 'qa', marks: 'x' }] }), TZ)['items.0']).toBeTruthy();
    expect(validateQuizDraft(filled({ targets: Array.from({ length: 11 }, (_, i) => ({ classId: `c${i}`, divisionId: 'd' })) }), TZ).targets).toContain('At most 10');
  });
});

describe('quiz form: ready to publish?', () => {
  const total = 5;
  it('a complete quiz in the future has no problems', () => {
    expect(publishProblems(filled(), total, NOW, TZ)).toEqual([]);
  });

  it('lists everything the server will check, in plain words', () => {
    expect(publishProblems(filled({ items: [] }), 0, NOW, TZ)).toContain('Add at least one question.');
    expect(publishProblems(filled({ startAt: '', endAt: '' }), total, NOW, TZ)).toEqual(['Set the start time.', 'Set the end time.']);
    expect(publishProblems(filled({ durationMinutes: '' }), total, NOW, TZ)).toContain('Set the duration in minutes.');
    expect(publishProblems(filled({ durationMinutes: '121' }), total, NOW, TZ)[0]).toContain('longer than the time between');
    expect(publishProblems(filled({ passMarks: '6' }), total, NOW, TZ)).toContain('The pass marks cannot be more than the total marks.');
    expect(publishProblems(filled(), total, Date.parse('2026-11-21T00:00:00.000Z'), TZ)).toContain('The end time has already passed.');
    expect(publishProblems(filled({ startAt: '2026-11-20T12:00', endAt: '2026-11-20T11:00' }), total, NOW, TZ)).toContain('The end time must be after the start time.');
  });

  it('the total follows the marks typed in the quiz, falling back to each question\'s own marks', () => {
    const bank = new Map([['qa', { marks: 1 }], ['qb', { marks: 4 }]]);
    expect(totalMarks(filled({ items: [{ questionId: 'qa', marks: '' }, { questionId: 'qb', marks: '' }] }), bank)).toBe(5);
    expect(totalMarks(filled({ items: [{ questionId: 'qa', marks: '2.5' }, { questionId: 'qb', marks: '' }] }), bank)).toBe(6.5);
    expect(totalMarks(filled({ items: [] }), bank)).toBe(0);
  });
});

describe('quiz form: request bodies', () => {
  it('builds the create body with times in the college zone converted to UTC', () => {
    const d = filled({ startAt: '2026-11-20T09:00', endAt: '2026-11-20T11:00', instructions: ' Read carefully ', passMarks: '2', accessMode: 'code', resultVisibility: 'score_only' });
    expect(toCreateBody(d, TZ)).toEqual({
      title: 'Unit test 1', instructions: 'Read carefully', subjectId: 'sub1', targets: [{ classId: 'c1', divisionId: 'd1' }],
      items: [{ questionId: 'qa', marks: 2 }, { questionId: 'qb', marks: 3 }], startAt: '2026-11-20T03:30:00.000Z', endAt: '2026-11-20T05:30:00.000Z',
      durationMinutes: 30, maxAttempts: 1, passMarks: 2, accessMode: 'code', resultVisibility: 'score_only',
    });
  });

  it('an edit form starts from the stored quiz and, unchanged, sends nothing', () => {
    const q = quiz();
    expect(toUpdateBody(draftFromQuiz(q, TZ), q, TZ)).toBeNull();
  });

  it('sends only what changed, with the revision being edited', () => {
    const q = quiz();
    const d = draftFromQuiz(q, TZ);
    d.title = 'Unit test 1 (revised)';
    d.maxAttempts = '2';
    expect(toUpdateBody(d, q, TZ)).toEqual({ revision: 3, title: 'Unit test 1 (revised)', maxAttempts: 2 });
  });

  it('clearing the schedule, duration or pass marks sends null; the order of questions counts as a change', () => {
    const q = quiz({ passMarks: 2 });
    const d = draftFromQuiz(q, TZ);
    d.startAt = '';
    d.durationMinutes = '';
    d.passMarks = '';
    d.items = [...d.items].reverse();
    const body = toUpdateBody(d, q, TZ);
    expect(body).toMatchObject({ revision: 3, startAt: null, durationMinutes: null, passMarks: null });
    expect(body?.items).toEqual([{ questionId: 'qb', marks: 3 }, { questionId: 'qa', marks: 2 }]);
  });

  it('the same targets in a different order are not a change', () => {
    const q = quiz({ targets: [{ classId: 'c1', class: null, divisionId: 'd1', division: null }, { classId: 'c1', class: null, divisionId: 'd2', division: null }] });
    const d = draftFromQuiz(q, TZ);
    d.targets = [...d.targets].reverse();
    expect(toUpdateBody(d, q, TZ)).toBeNull();
  });
});
