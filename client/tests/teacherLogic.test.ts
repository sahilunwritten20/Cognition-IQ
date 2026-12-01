import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/core/http';
import { fieldErrors } from '../src/core/fieldErrors';
import { canExtend, canReopen, formatRemaining, nextPollMs, rowLabel, savedAgo } from '../src/core/monitorView';
import { buildRegrade } from '../src/core/regrade';
import type { MonitorRow } from '../src/core/teacherTypes';

const row = (over: Partial<MonitorRow> = {}): MonitorRow => ({ student: { id: 's1', name: 'A', loginId: 'a' }, rollNo: '1', class: null, division: null, status: 'in_progress', stalled: false, attemptsCount: 1, attempt: { id: 'at1', attemptNo: 1, status: 'in_progress', startedAt: null, endsAt: null, submittedAt: null, remainingSeconds: 600, lastSeq: 2, lastSavedAt: null, extendedMinutes: 0 }, ...over });

describe('server validation details', () => {
  it('turns the details into one message per field', () => {
    const e = new ApiError(400, 'VALIDATION_ERROR', 'Invalid', [{ path: 'title', message: 'too short' }, { path: 'title', message: 'second' }, { path: 'targets.0', message: 'no longer assigned' }, { path: '', message: 'general' }]);
    expect(fieldErrors(e)).toEqual({ title: 'too short', 'targets.0': 'no longer assigned', _: 'general' });
  });
  it('gives nothing for other errors', () => {
    expect(fieldErrors(new ApiError(409, 'CONFLICT', 'x'))).toEqual({});
    expect(fieldErrors(new Error('x'))).toEqual({});
    expect(fieldErrors(new ApiError(400, 'VALIDATION_ERROR', 'x', 'not a list'))).toEqual({});
  });
});

describe('live monitor helpers', () => {
  it('labels rows, with "no save for a while" taking priority over "working"', () => {
    expect(rowLabel({ status: 'in_progress', stalled: true })).toEqual({ text: 'No save for a while', tone: 'warn' });
    expect(rowLabel({ status: 'in_progress', stalled: false }).text).toBe('Working');
    expect(rowLabel({ status: 'not_started', stalled: false }).text).toBe('Not started');
    expect(rowLabel({ status: 'auto_submitted', stalled: false }).tone).toBe('warn');
  });
  it('formats the time left', () => {
    expect(formatRemaining(null)).toBe('-');
    expect(formatRemaining(125)).toBe('02:05');
    expect(formatRemaining(3725)).toBe('1:02:05');
    expect(formatRemaining(-4)).toBe('00:00');
  });
  it('says how long ago the last save was, by the server clock', () => {
    const now = '2026-11-20T10:10:00.000Z';
    expect(savedAgo(null, now)).toBe('no save yet');
    expect(savedAgo('2026-11-20T10:09:58.000Z', now)).toBe('just now');
    expect(savedAgo('2026-11-20T10:09:20.000Z', now)).toBe('40 s ago');
    expect(savedAgo('2026-11-20T10:07:00.000Z', now)).toBe('3 min ago');
    expect(savedAgo('2026-11-20T07:00:00.000Z', now)).toBe('3 h ago');
  });
  it('polls as the server suggests (never faster than 5 s) and backs off on failures', () => {
    expect(nextPollMs(10, 0)).toBe(10_000);
    expect(nextPollMs(1, 0)).toBe(5000);
    expect([1, 2, 3, 4, 5].map((n) => nextPollMs(10, n))).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
  });
  it('only running attempts can be extended, only finished ones reopened', () => {
    expect(canExtend(row())).toBe(true);
    expect(canReopen(row())).toBe(false);
    const done = row({ status: 'submitted' });
    expect(canReopen(done)).toBe(true);
    expect(canExtend(done)).toBe(false);
    expect(canReopen(row({ status: 'not_started', attempt: null }))).toBe(false);
  });
});

describe('regrade request', () => {
  const draft = (over = {}) => ({ reason: 'Answer key was wrong for Q2', approvedBy: '', choices: { q1: { action: 'none' as const, correctOptionId: '' }, q2: { action: 'set_key' as const, correctOptionId: 'opt_b' } }, ...over });

  it('builds the request from the questions the teacher chose to correct', () => {
    expect(buildRegrade(draft(), false)).toEqual({ body: { reason: 'Answer key was wrong for Q2', changes: [{ action: 'set_key', questionId: 'q2', correctOptionId: 'opt_b' }] }, errors: {} });
    const both = buildRegrade(draft({ choices: { q1: { action: 'award_all', correctOptionId: '' }, q2: { action: 'set_key', correctOptionId: 'opt_b' } } }), false);
    expect((both.body?.changes as unknown[]).length).toBe(2);
  });

  it('needs a reason and at least one correction', () => {
    expect(buildRegrade(draft({ reason: 'x' }), false).errors.reason).toBeTruthy();
    expect(buildRegrade(draft({ choices: { q1: { action: 'none', correctOptionId: '' } } }), false).errors._).toContain('at least one');
    expect(buildRegrade(draft({ choices: { q2: { action: 'set_key', correctOptionId: '' } } }), false).errors['change.q2']).toBeTruthy();
  });

  it('once the results are published the approver\'s name is mandatory', () => {
    expect(buildRegrade(draft(), true).errors.approvedBy).toContain('approved');
    const ok = buildRegrade(draft({ approvedBy: ' Dr. Mehta ' }), true);
    expect(ok.errors).toEqual({});
    expect(ok.body?.approvedBy).toBe('Dr. Mehta');
  });
});
