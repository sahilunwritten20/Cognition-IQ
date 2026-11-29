export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export type PendingMap = Record<string, string | null>;

const PREFIX = 'ciq:attempt:';
const THREE_DAYS = 3 * 24 * 3_600_000;

/**
 * The student's local safety copy, kept on THIS device only:
 *  - `pending`: answers chosen but not yet acknowledged by the server (rewritten on every click, so a crash or refresh loses nothing),
 *  - `answers`: every answer the student has chosen on this device, so the screen can be rebuilt truthfully during an outage,
 *  - the exam payload (questions have no answer key), so the page can reopen during a network outage.
 * Everything is removed when the attempt ends. It never throws: if the browser refuses storage, `healthy` turns false and the app warns.
 */
export class BackupStore {
  healthy: boolean;
  constructor(
    private readonly storage: StorageLike | null,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.healthy = storage !== null;
  }

  private pendingKey = (id: string) => `${PREFIX}${id}:pending`;
  private payloadKey = (id: string) => `${PREFIX}${id}:payload`;
  private answersKey = (id: string) => `${PREFIX}${id}:answers`;

  private read(key: string): { savedAt: number; data: unknown } | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return null;
      const o = parsed as { v?: unknown; savedAt?: unknown; data?: unknown };
      if (o.v !== 1 || typeof o.savedAt !== 'number') return null;
      return { savedAt: o.savedAt, data: o.data };
    } catch {
      return null; // corrupt: treated as absent
    }
  }

  private write(key: string, data: unknown): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(key, JSON.stringify({ v: 1, savedAt: this.now(), data }));
    } catch {
      this.healthy = false; // quota exceeded or storage blocked
    }
  }

  loadPending(attemptId: string): PendingMap {
    return this.loadMap(this.pendingKey(attemptId));
  }

  /** Every answer chosen on this device (acknowledged or not). */
  loadAnswers(attemptId: string): PendingMap {
    return this.loadMap(this.answersKey(attemptId));
  }

  saveAnswers(attemptId: string, answers: PendingMap): void {
    this.write(this.answersKey(attemptId), answers);
  }

  private loadMap(key: string): PendingMap {
    const r = this.read(key);
    if (!r || typeof r.data !== 'object' || r.data === null) return {};
    const out: PendingMap = {};
    for (const [q, v] of Object.entries(r.data as Record<string, unknown>)) {
      if (typeof v === 'string' || v === null) out[q] = v;
    }
    return out;
  }

  savePending(attemptId: string, pending: PendingMap): void {
    if (Object.keys(pending).length === 0) {
      try {
        this.storage?.removeItem(this.pendingKey(attemptId));
      } catch {
        this.healthy = false;
      }
      return;
    }
    this.write(this.pendingKey(attemptId), pending);
  }

  /** The cached exam payload and when it was cached (device time), or null. */
  loadPayload<T>(attemptId: string): { payload: T; savedAt: number } | null {
    const r = this.read(this.payloadKey(attemptId));
    return r && r.data !== undefined && r.data !== null ? { payload: r.data as T, savedAt: r.savedAt } : null;
  }

  savePayload(attemptId: string, payload: unknown): void {
    this.write(this.payloadKey(attemptId), payload);
  }

  clear(attemptId: string): void {
    try {
      this.storage?.removeItem(this.pendingKey(attemptId));
      this.storage?.removeItem(this.payloadKey(attemptId));
      this.storage?.removeItem(this.answersKey(attemptId));
    } catch {
      this.healthy = false;
    }
  }

  /** Attempts that have an exam copy on this device (so the app can offer "continue offline" when the server cannot be reached). */
  cachedAttemptIds(): string[] {
    if (!this.storage) return [];
    const ids: string[] = [];
    try {
      for (let i = 0; i < this.storage.length; i++) {
        const key = this.storage.key(i);
        if (key && key.startsWith(PREFIX) && key.endsWith(':payload') && this.read(key)) ids.push(key.slice(PREFIX.length, -':payload'.length));
      }
    } catch {
      /* best effort */
    }
    return ids;
  }

  /** Forgets copies of attempts that ended long ago (a crashed browser may have left them behind). */
  sweep(maxAgeMs: number = THREE_DAYS): void {
    if (!this.storage) return;
    try {
      const stale: string[] = [];
      for (let i = 0; i < this.storage.length; i++) {
        const key = this.storage.key(i);
        if (!key || !key.startsWith(PREFIX)) continue;
        const r = this.read(key);
        if (!r || this.now() - r.savedAt > maxAgeMs) stale.push(key);
      }
      for (const key of stale) this.storage.removeItem(key);
    } catch {
      /* best effort */
    }
  }
}
