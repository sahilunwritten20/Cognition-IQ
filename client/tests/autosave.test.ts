import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/core/http';
import { flush, okResult, setupEngine } from './fakes';

const net = () => new ApiError(0, 'NETWORK', 'down');
const sorted = (a: Array<{ questionId: string }>) => [...a].map((x) => x.questionId).sort();

describe('autosave: batching and acknowledgement', () => {
  it('batches changes made close together into ONE cumulative request, at most debounceMs after the first change', async () => {
    const s = setupEngine();
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(1000);
    s.engine.setAnswer('q2', 'b1');
    await s.t.advance(1999);
    expect(s.calls).toHaveLength(0);
    await s.t.advance(1);
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]?.seq).toBe(1);
    expect(sorted(s.calls[0]?.answers ?? [])).toEqual(['q1', 'q2']);
    expect(s.engine.snapshot()).toMatchObject({ state: 'saved', pendingCount: 0, ackedSeq: 1 });
  });

  it('writes every change to the device at once, and clears the device copy only when the server acknowledged it', async () => {
    const s = setupEngine();
    s.engine.setAnswer('q1', 'a1');
    s.engine.setAnswer('q2', 'b1');
    expect(s.persisted).toEqual([{ q1: 'a1' }, { q1: 'a1', q2: 'b1' }]); // before ANY network request
    await s.t.advance(3000);
    expect(s.persisted[s.persisted.length - 1]).toEqual({});
  });

  it('keeps a value that changed while its request was in flight, and sends it next', async () => {
    const s = setupEngine();
    let release: (v: ReturnType<typeof okResult>) => void = () => undefined;
    s.setBehaviour(() => new Promise((res) => (release = res)));
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    expect(s.calls).toHaveLength(1);
    s.engine.setAnswer('q1', 'a2'); // changed during the request
    s.engine.setAnswer('q2', 'b1');
    s.setBehaviour(async (seq) => okResult(seq));
    release(okResult(1));
    await flush();
    expect(s.engine.snapshot()).toMatchObject({ state: 'unsaved', pendingCount: 2 }); // q1 is NOT considered saved
    await s.t.advance(1000);
    expect(s.calls).toHaveLength(2);
    expect(s.calls[1]?.seq).toBe(2);
    expect(s.calls[1]?.answers).toEqual([{ questionId: 'q1', selectedOptionId: 'a2' }, { questionId: 'q2', selectedOptionId: 'b1' }]);
    expect(s.engine.snapshot().state).toBe('saved');
  });

  it('a cleared answer (null) is sent and acknowledged like any other', async () => {
    const s = setupEngine();
    s.engine.setAnswer('q1', null);
    await s.t.advance(3000);
    expect(s.calls[0]?.answers).toEqual([{ questionId: 'q1', selectedOptionId: null }]);
    expect(s.engine.snapshot().state).toBe('saved');
  });
});

describe('autosave: failures never lose an answer', () => {
  it('retries with growing delays, resends EVERYTHING pending with a higher seq, and reports retrying then offline', async () => {
    const s = setupEngine();
    let fails = 3;
    s.setBehaviour(async (seq) => {
      if (fails-- > 0) throw net();
      return okResult(seq);
    });
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000); // failure 1
    expect(s.engine.snapshot()).toMatchObject({ state: 'retrying', failures: 1 });
    s.engine.setAnswer('q2', 'b1'); // chosen during the outage: must not hammer the server
    await s.t.advance(1999);
    expect(s.calls).toHaveLength(1);
    await s.t.advance(1); // +2000: failure 2
    expect(s.calls).toHaveLength(2);
    await s.t.advance(4000); // failure 3 -> offline
    expect(s.calls).toHaveLength(3);
    expect(s.engine.snapshot()).toMatchObject({ state: 'offline', failures: 3, pendingCount: 2 });
    await s.t.advance(8000); // success
    expect(s.calls.map((c) => c.seq)).toEqual([1, 2, 3, 4]);
    expect(sorted(s.calls[3]?.answers ?? [])).toEqual(['q1', 'q2']);
    expect(s.engine.snapshot()).toMatchObject({ state: 'saved', pendingCount: 0, failures: 0 });
  });

  it('caps the retry delay (30 s) and keeps trying for as long as the outage lasts', async () => {
    const s = setupEngine();
    s.setBehaviour(async () => {
      throw net();
    });
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    for (let i = 0; i < 9; i++) await s.t.advance(30_000);
    const gaps = s.calls.slice(1).map((c, i) => c.at - (s.calls[i]?.at ?? 0));
    expect(Math.max(...gaps)).toBeLessThanOrEqual(30_000);
    expect(gaps.slice(-3)).toEqual([30_000, 30_000, 30_000]);
    expect(s.engine.snapshot().pendingCount).toBe(1); // nothing was dropped
  });

  it('treats 429 and 5xx as retryable', async () => {
    for (const status of [429, 500, 503]) {
      const s = setupEngine();
      s.setBehaviour(async () => {
        throw new ApiError(status, 'X', 'x');
      });
      s.engine.setAnswer('q1', 'a1');
      await s.t.advance(3000);
      expect(s.engine.snapshot().state).toBe('retrying');
    }
  });

  it('a non-retryable error (400) stops sending, keeps the answers and says so', async () => {
    const s = setupEngine();
    s.setBehaviour(async () => {
      throw new ApiError(400, 'VALIDATION_ERROR', 'bad');
    });
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    expect(s.engine.snapshot()).toMatchObject({ state: 'error', errorCode: 'VALIDATION_ERROR', pendingCount: 1 });
    expect(s.t.activeTimers).toBe(0);
  });

  it('kick() (connection back, tab visible) sends at once instead of waiting for the backoff', async () => {
    const s = setupEngine();
    let down = true;
    s.setBehaviour(async (seq) => {
      if (down) throw net();
      return okResult(seq);
    });
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    down = false;
    s.engine.kick();
    await s.t.advance(0);
    expect(s.calls).toHaveLength(2);
    expect(s.engine.snapshot().state).toBe('saved');
  });
});

describe('autosave: the server ends the attempt, or the session is lost', () => {
  it('TIME_UP / ATTEMPT_FINISHED end the engine: no more requests, device copy cleared, the screen is told', async () => {
    for (const code of ['TIME_UP', 'ATTEMPT_FINISHED']) {
      const s = setupEngine();
      s.setBehaviour(async () => {
        throw new ApiError(409, code, 'over');
      });
      s.engine.setAnswer('q1', 'a1');
      await s.t.advance(3000);
      expect(s.finished).toEqual([code]);
      expect(s.engine.snapshot().state).toBe('finished');
      expect(s.persisted[s.persisted.length - 1]).toEqual({});
      expect(s.t.activeTimers).toBe(0);
      s.engine.setAnswer('q2', 'b1'); // ignored
      await s.t.advance(10_000);
      expect(s.calls).toHaveLength(1);
    }
  });

  it('a lost sign-in keeps the answers and stops; after signing in again it carries on', async () => {
    const s = setupEngine();
    let authed = false;
    s.setBehaviour(async (seq) => {
      if (!authed) throw new ApiError(401, 'UNAUTHENTICATED', 'sign in');
      return okResult(seq);
    });
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    expect(s.engine.snapshot()).toMatchObject({ state: 'auth_lost', pendingCount: 1 });
    expect(await s.engine.flush()).toBe(false);
    authed = true;
    s.engine.resumeAfterAuth();
    await s.t.advance(0);
    expect(s.engine.snapshot()).toMatchObject({ state: 'saved', pendingCount: 0 });
    expect(s.calls[1]?.answers).toEqual([{ questionId: 'q1', selectedOptionId: 'a1' }]);
  });

  it('a "stale" reply (another tab is ahead) means our changes were NOT applied: resend above the server sequence', async () => {
    const s = setupEngine();
    let first = true;
    s.setBehaviour(async (seq) => {
      if (first) {
        first = false;
        return okResult(7, { stale: true });
      }
      return okResult(seq);
    });
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    expect(s.engine.snapshot()).toMatchObject({ state: 'unsaved', pendingCount: 1 }); // not marked saved
    await s.t.advance(500);
    expect(s.calls[1]?.seq).toBe(8);
    expect(s.engine.snapshot()).toMatchObject({ state: 'saved', pendingCount: 0 });
  });

  it('gives up with a clear error if another session keeps overtaking us', async () => {
    const s = setupEngine();
    let n = 10;
    s.setBehaviour(async () => okResult((n += 10), { stale: true }));
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    for (let i = 0; i < 8; i++) await s.t.advance(500);
    expect(s.engine.snapshot()).toMatchObject({ state: 'error', errorCode: 'CONFLICT', pendingCount: 1 });
  });
});

describe('autosave: flush, submit payload, resume, stop', () => {
  it('flush() sends immediately (no waiting for the debounce) and resolves true once everything is acknowledged', async () => {
    const s = setupEngine();
    s.engine.setAnswer('q1', 'a1');
    const p = s.engine.flush();
    await s.t.advance(0);
    expect(await p).toBe(true);
    expect(s.calls).toHaveLength(1);
    expect(await s.engine.flush()).toBe(true); // nothing pending
  });

  it('flush() resolves false when sending cannot work (fatal error)', async () => {
    const s = setupEngine();
    s.setBehaviour(async () => {
      throw new ApiError(400, 'VALIDATION_ERROR', 'bad');
    });
    s.engine.setAnswer('q1', 'a1');
    const p = s.engine.flush();
    await s.t.advance(0);
    expect(await p).toBe(false);
  });

  it('submitPayload() carries everything not yet acknowledged with a fresh, higher seq, or null when nothing is pending', async () => {
    const s = setupEngine({ lastSeq: 4 });
    expect(s.engine.submitPayload()).toBeNull();
    s.engine.setAnswer('q1', 'a1');
    s.engine.setAnswer('q2', null);
    const p1 = s.engine.submitPayload();
    expect(p1?.seq).toBe(5);
    expect(sorted(p1?.answers ?? [])).toEqual(['q1', 'q2']);
    expect(s.engine.submitPayload()?.seq).toBe(6);
  });

  it('answers left on the device by an earlier session are sent straight away, above the server sequence', async () => {
    const s = setupEngine({ lastSeq: 5, pending: { q1: 'a1' } });
    expect(s.engine.snapshot().state).toBe('unsaved');
    await s.t.advance(0);
    expect(s.calls[0]).toMatchObject({ seq: 6, answers: [{ questionId: 'q1', selectedOptionId: 'a1' }] });
    expect(s.engine.snapshot().state).toBe('saved');
  });

  it('complete() drops the device copy and stops; stop() keeps the device copy (the attempt is still running)', async () => {
    const a = setupEngine();
    a.engine.setAnswer('q1', 'a1');
    a.engine.complete();
    expect(a.persisted[a.persisted.length - 1]).toEqual({});
    await a.t.advance(10_000);
    expect(a.calls).toHaveLength(0);

    const b = setupEngine();
    b.engine.setAnswer('q1', 'a1');
    b.engine.stop();
    expect(b.persisted[b.persisted.length - 1]).toEqual({ q1: 'a1' });
    await b.t.advance(10_000);
    expect(b.calls).toHaveLength(0);
    expect(b.t.activeTimers).toBe(0);
  });

  it('reports the server time and deadline from every acknowledged save (the timer follows them)', async () => {
    const s = setupEngine();
    s.setBehaviour(async (seq) => okResult(seq, { endsAt: '2026-11-20T10:35:00.000Z' })); // the teacher extended time
    s.engine.setAnswer('q1', 'a1');
    await s.t.advance(3000);
    expect(s.saved[0]?.endsAt).toBe('2026-11-20T10:35:00.000Z');
  });
});
