import { describe, expect, it } from 'vitest';
import { isoToZonedLocal, zonedLocalToIso } from '../src/core/zoned';

describe('college time zone conversion', () => {
  it('9:00 in India is 03:30 UTC, whatever the teacher\'s computer is set to', () => {
    expect(zonedLocalToIso('2026-11-20T09:00', 'Asia/Kolkata')).toBe('2026-11-20T03:30:00.000Z');
    expect(zonedLocalToIso('2026-11-20T00:00', 'Asia/Kolkata')).toBe('2026-11-19T18:30:00.000Z');
  });

  it('converts back to the same wall-clock text (midnight is 00:00, never 24:00)', () => {
    expect(isoToZonedLocal('2026-11-20T03:30:00.000Z', 'Asia/Kolkata')).toBe('2026-11-20T09:00');
    expect(isoToZonedLocal('2026-11-19T18:30:00.000Z', 'Asia/Kolkata')).toBe('2026-11-20T00:00');
    for (const local of ['2026-01-01T00:00', '2026-06-15T13:45', '2026-12-31T23:59']) {
      expect(isoToZonedLocal(zonedLocalToIso(local, 'Asia/Kolkata'), 'Asia/Kolkata')).toBe(local);
    }
  });

  it('follows daylight-saving changes in zones that have them (summer and winter offsets differ)', () => {
    expect(zonedLocalToIso('2026-07-01T12:00', 'America/New_York')).toBe('2026-07-01T16:00:00.000Z');
    expect(zonedLocalToIso('2026-12-01T12:00', 'America/New_York')).toBe('2026-12-01T17:00:00.000Z');
    // The day the clocks go forward (2026-03-08, 02:00 -> 03:00): before and after the change use different offsets.
    expect(zonedLocalToIso('2026-03-08T01:30', 'America/New_York')).toBe('2026-03-08T06:30:00.000Z');
    expect(zonedLocalToIso('2026-03-08T12:00', 'America/New_York')).toBe('2026-03-08T16:00:00.000Z');
  });

  it('refuses text that is not a real date and time', () => {
    for (const bad of ['2026-02-31T10:00', '2026-11-20T25:00', '2026-11-20T10:61', 'garbage', '2026-11-20 09:00', '', '2026-11-20']) {
      expect(zonedLocalToIso(bad, 'Asia/Kolkata'), bad).toBeNull();
    }
  });

  it('shows nothing for a missing or broken instant', () => {
    expect(isoToZonedLocal(null, 'Asia/Kolkata')).toBe('');
    expect(isoToZonedLocal(undefined, 'Asia/Kolkata')).toBe('');
    expect(isoToZonedLocal('not a date', 'Asia/Kolkata')).toBe('');
  });
});
