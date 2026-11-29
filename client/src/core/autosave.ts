import { ApiError } from './http';
import type { AnswerChange, SaveResult } from './types';

/**
 * Autosave for an exam attempt. The contract with the server (docs/architecture/EXAM_ENGINE.md):
 *  - every request is CUMULATIVE: it carries ALL answers changed since the last server-acknowledged save, with a strictly increasing seq;
 *  - so a dropped, delayed or reordered request loses nothing: the next one repeats everything not yet acknowledged;
 *  - an answer leaves `pending` only when the server acknowledged a request that carried that same value.
 * Every change is also written to the device (`persist`) immediately, so a refresh, crash or long outage loses nothing either.
 */
export type SaveState = 'saved' | 'unsaved' | 'saving' | 'retrying' | 'offline' | 'auth_lost' | 'error' | 'finished';
export type PendingValues = Record<string, string | null>;

export interface EngineSnapshot {
  state: SaveState;
  pendingCount: number;
  ackedSeq: number;
  lastSavedAt: number | null;
  failures: number;
  errorCode: string | null;
}
export interface EnginePorts {
  save(seq: number, answers: AnswerChange[]): Promise<SaveResult>;
  persist(pending: PendingValues): void;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  random(): number;
  onChange(s: EngineSnapshot): void;
  onSaved(r: SaveResult): void;
  onFinished(code: string): void;
}
export interface EngineConfig {
  /** A change is sent at most this long after it was made (changes in between are batched). */
  debounceMs: number;
  retryBaseMs: number;
  retryMaxMs: number;
  /** After this many failures in a row the status changes from "retrying" to "offline". */
  offlineAfterFailures: number;
  /** Consecutive "someone else is ahead" answers tolerated before giving up (a second tab on the same attempt). */
  maxConflicts: number;
}
export const DEFAULT_CONFIG: EngineConfig = { debounceMs: 3000, retryBaseMs: 2000, retryMaxMs: 30_000, offlineAfterFailures: 3, maxConflicts: 5 };

const TERMINAL: SaveState[] = ['auth_lost', 'error', 'finished'];

export class AutosaveEngine {
  private readonly pending = new Map<string, string | null>();
  private seq: number;
  private acked: number;
  private inFlight = false;
  private timer: unknown = null;
  private timerAt = Infinity;
  private failures = 0;
  private conflicts = 0;
  private state: SaveState = 'saved';
  private lastSavedAt: number | null = null;
  private errorCode: string | null = null;
  private waiters: Array<(ok: boolean) => void> = [];
  private stopped = false;

  constructor(
    private readonly ports: EnginePorts,
    init: { lastSeq: number; pending?: PendingValues },
    private readonly cfg: EngineConfig = DEFAULT_CONFIG,
  ) {
    this.seq = init.lastSeq;
    this.acked = init.lastSeq;
    for (const [q, v] of Object.entries(init.pending ?? {})) this.pending.set(q, v);
    if (this.pending.size > 0) {
      this.state = 'unsaved'; // answers left on the device by an earlier session: send them straight away
      this.schedule(0);
    }
  }

  snapshot(): EngineSnapshot {
    return { state: this.state, pendingCount: this.pending.size, ackedSeq: this.acked, lastSavedAt: this.lastSavedAt, failures: this.failures, errorCode: this.errorCode };
  }

  /** The student chose (or cleared) an answer. */
  setAnswer(questionId: string, optionId: string | null): void {
    if (this.stopped) return;
    this.pending.set(questionId, optionId);
    this.persist();
    if (this.state === 'saved') this.state = 'unsaved';
    if (this.failures === 0 && !TERMINAL.includes(this.state)) this.schedule(this.cfg.debounceMs); // during an outage the backoff timer already runs
    this.emit();
  }

  /** Try now (the connection came back, the tab became visible, the student pressed submit). */
  kick(): void {
    if (this.stopped || this.inFlight || this.pending.size === 0 || TERMINAL.includes(this.state)) return;
    this.schedule(0);
  }

  /** After the student signed in again following a lost session. */
  resumeAfterAuth(): void {
    if (this.stopped || this.state !== 'auth_lost') return;
    this.state = this.pending.size > 0 ? 'unsaved' : 'saved';
    this.errorCode = null;
    this.emit();
    this.kick();
  }

  /** Resolves true when nothing is left to send, false when sending cannot succeed right now (sign-in lost, fatal error, finished). */
  flush(): Promise<boolean> {
    if (this.pending.size === 0 && !this.inFlight) return Promise.resolve(true);
    if (this.stopped || TERMINAL.includes(this.state)) return Promise.resolve(false);
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      this.kick();
    });
  }

  /** The cumulative payload to attach to the final submit request (null when nothing is pending). Consumes a sequence number. */
  submitPayload(): { seq: number; answers: AnswerChange[] } | null {
    if (this.pending.size === 0) return null;
    const seq = Math.max(this.seq, this.acked) + 1;
    this.seq = seq;
    return { seq, answers: this.toChanges(this.pending) };
  }

  /** The attempt is over (submitted successfully): drop everything and stop. */
  complete(): void {
    this.end('finished', null);
  }

  /** The screen is going away. The device copy is kept (the attempt is still running). */
  stop(): void {
    this.stopped = true;
    this.clearTimer();
    this.drain(false);
  }

  // ------------------------------------------------------------------------------------------------------------------ internals
  private toChanges(m: Map<string, string | null>): AnswerChange[] {
    return [...m].map(([questionId, selectedOptionId]) => ({ questionId, selectedOptionId }));
  }

  private persist(): void {
    this.ports.persist(Object.fromEntries(this.pending));
  }

  private schedule(ms: number): void {
    if (this.stopped) return;
    const at = this.ports.now() + ms;
    if (this.timer !== null && this.timerAt <= at) return; // an earlier send is already planned
    this.clearTimer();
    this.timerAt = at;
    this.timer = this.ports.setTimer(() => {
      this.timer = null;
      this.timerAt = Infinity;
      void this.send();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) this.ports.clearTimer(this.timer);
    this.timer = null;
    this.timerAt = Infinity;
  }

  private async send(): Promise<void> {
    if (this.stopped || this.inFlight) return;
    if (this.pending.size === 0) {
      if (this.state !== 'saved' && !TERMINAL.includes(this.state)) {
        this.state = 'saved';
        this.emit();
      }
      return;
    }
    const sent = new Map(this.pending);
    const seq = Math.max(this.seq, this.acked) + 1;
    this.seq = seq;
    this.inFlight = true;
    this.state = 'saving';
    this.emit();
    try {
      const r = await this.ports.save(seq, this.toChanges(sent));
      this.inFlight = false;
      this.onSuccess(sent, r);
    } catch (e) {
      this.inFlight = false;
      this.onFailure(e);
    }
  }

  private onSuccess(sent: Map<string, string | null>, r: SaveResult): void {
    this.acked = Math.max(this.acked, r.lastSeq);
    this.seq = Math.max(this.seq, r.lastSeq);
    this.ports.onSaved(r);
    if (r.stale) {
      // The server already holds a newer save: another tab or device is writing to this attempt, and OUR changes were not applied.
      // Keep them pending and send again above the server's sequence number.
      this.conflicts++;
      if (this.conflicts > this.cfg.maxConflicts) {
        this.fail('error', 'CONFLICT');
        return;
      }
      this.state = 'unsaved';
      this.schedule(500);
      this.emit();
      return;
    }
    this.conflicts = 0;
    this.failures = 0;
    this.errorCode = null;
    for (const [q, v] of sent) {
      if (this.pending.has(q) && this.pending.get(q) === v) this.pending.delete(q); // unchanged since it was sent: now safe on the server
    }
    this.persist();
    this.lastSavedAt = this.ports.now();
    if (this.pending.size > 0) {
      this.state = 'unsaved'; // the student changed something while the request was in flight
      this.schedule(1000);
    } else {
      this.state = 'saved';
    }
    this.emit();
  }

  private onFailure(e: unknown): void {
    const err = e instanceof ApiError ? e : new ApiError(0, 'NETWORK', 'Cannot reach the server.');
    if (err.status === 409 && (err.code === 'ATTEMPT_FINISHED' || err.code === 'TIME_UP')) {
      this.end('finished', err.code);
      return;
    }
    if (err.status === 401) {
      this.state = 'auth_lost'; // keep the answers; resume after the student signs in again
      this.errorCode = err.code;
      this.emit();
      return;
    }
    if (!err.retryable) {
      this.fail('error', err.code);
      return;
    }
    this.failures++;
    this.errorCode = err.code;
    const base = Math.min(this.cfg.retryMaxMs, this.cfg.retryBaseMs * 2 ** (this.failures - 1));
    const delay = Math.round(base * (0.8 + 0.4 * this.ports.random()));
    this.state = this.failures >= this.cfg.offlineAfterFailures ? 'offline' : 'retrying';
    this.schedule(delay);
    this.emit();
  }

  private fail(state: SaveState, code: string): void {
    this.state = state;
    this.errorCode = code;
    this.emit();
  }

  private end(state: SaveState, code: string | null): void {
    this.stopped = true;
    this.clearTimer();
    this.pending.clear();
    this.persist();
    this.state = state;
    this.drain(false);
    this.ports.onChange(this.snapshot());
    if (code) this.ports.onFinished(code);
  }

  private emit(): void {
    if (!this.stopped) this.ports.onChange(this.snapshot());
    if (this.waiters.length === 0) return;
    if (this.pending.size === 0 && !this.inFlight) this.drain(true);
    else if (TERMINAL.includes(this.state)) this.drain(false);
  }

  private drain(ok: boolean): void {
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f(ok);
  }
}
