import { describe, expect, it } from 'vitest';
import { ServerClock } from '../src/core/clock';
import { formatCountdown, formatDateTime, formatMarks, matchRoute } from '../src/core/format';

describe('server clock', () => {
  it('follows the server time and moves forward with elapsed time', () => {
    let perf = 0;
    let wall = 1_000_000;
    const c = new ServerClock(() => perf, () => wall);
    c.sync('2026-11-20T10:00:00.000Z');
    const t0 = Date.parse('2026-11-20T10:00:00.000Z');
    perf += 5000;
    wall += 5000;
    expect(c.now()).toBe(t0 + 5000);
    expect(c.remainingMs('2026-11-20T10:30:00.000Z')).toBe(30 * 60_000 - 5000);
  });

  it('a laptop that slept (wall clock kept running, monotonic clock paused) still shows the right time', () => {
    let perf = 0;
    let wall = 0;
    const c = new ServerClock(() => perf, () => wall);
    c.sync('2026-11-20T10:00:00.000Z');
    wall += 600_000; // 10 minutes asleep
    perf += 1000;
    expect(c.now()).toBe(Date.parse('2026-11-20T10:00:00.000Z') + 600_000);
  });

  it('setting the system clock BACKWARDS gives no extra time', () => {
    let perf = 0;
    let wall = 100_000;
    const c = new ServerClock(() => perf, () => wall);
    c.sync('2026-11-20T10:00:00.000Z');
    perf += 60_000;
    wall -= 3_600_000; // the student sets the clock back an hour
    expect(c.now()).toBe(Date.parse('2026-11-20T10:00:00.000Z') + 60_000);
  });

  it('ignores an unparseable server time', () => {
    let perf = 0;
    const c = new ServerClock(() => perf, () => 0);
    c.sync('2026-11-20T10:00:00.000Z');
    c.sync('not a date');
    perf += 1000;
    expect(c.now()).toBe(Date.parse('2026-11-20T10:00:00.000Z') + 1000);
  });
});

describe('formatting', () => {
  it('formats the countdown, rounding partial seconds up and never going negative', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-5000)).toBe('00:00');
    expect(formatCountdown(999)).toBe('00:01');
    expect(formatCountdown(65_000)).toBe('01:05');
    expect(formatCountdown(3_725_000)).toBe('1:02:05');
    expect(formatCountdown(30 * 60_000)).toBe('30:00');
  });

  it('formats marks without noise', () => {
    expect(formatMarks(2)).toBe('2');
    expect(formatMarks(2.5)).toBe('2.5');
    expect(formatMarks(2.333)).toBe('2.33');
    expect(formatMarks(2.1)).toBe('2.1');
    expect(formatMarks(0)).toBe('0');
  });

  it('shows dates in the college time zone and tolerates missing values', () => {
    const s = formatDateTime('2026-11-20T04:30:00.000Z', 'Asia/Kolkata');
    expect(s).toContain('2026');
    expect(s).toContain('10:00');
    expect(formatDateTime(null)).toBe('-');
    expect(formatDateTime('garbage')).toBe('-');
  });

  it('matches routes with parameters', () => {
    expect(matchRoute('/quizzes/:id', '/quizzes/abc123')).toEqual({ id: 'abc123' });
    expect(matchRoute('/exam/:attemptId', '/exam/x?y=1')).toEqual({ attemptId: 'x' });
    expect(matchRoute('/quizzes/:id', '/quizzes')).toBeNull();
    expect(matchRoute('/results', '/results')).toEqual({});
    expect(matchRoute('/results', '/quizzes')).toBeNull();
    expect(matchRoute('/', '/')).toEqual({});
  });
});
