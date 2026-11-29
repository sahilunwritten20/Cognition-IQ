import { AutosaveEngine, DEFAULT_CONFIG, type EngineConfig, type EnginePorts, type EngineSnapshot, type PendingValues } from '../src/core/autosave';
import type { AnswerChange, SaveResult } from '../src/core/types';

export const flush = () => new Promise<void>((r) => setImmediate(r));

/** Manual clock and timers: the test decides when time passes. */
export class FakeTimers {
  time = 0;
  private nextId = 1;
  private timers = new Map<number, { at: number; fn: () => void }>();
  now = (): number => this.time;
  setTimer = (fn: () => void, ms: number): unknown => {
    const id = this.nextId++;
    this.timers.set(id, { at: this.time + ms, fn });
    return id;
  };
  clearTimer = (h: unknown): void => {
    this.timers.delete(h as number);
  };
  get activeTimers(): number {
    return this.timers.size;
  }
  async advance(ms: number): Promise<void> {
    const target = this.time + ms;
    for (;;) {
      const due = [...this.timers].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.time = Math.max(this.time, due[1].at);
      due[1].fn();
      await flush();
    }
    this.time = target;
    await flush();
  }
}

export const okResult = (lastSeq: number, over: Partial<SaveResult> = {}): SaveResult => ({ ok: true, lastSeq, stale: false, serverNow: '2026-11-20T10:00:00.000Z', endsAt: '2026-11-20T10:30:00.000Z', ...over });

export function setupEngine(opts: { lastSeq?: number; pending?: PendingValues; cfg?: Partial<EngineConfig> } = {}) {
  const t = new FakeTimers();
  const calls: Array<{ seq: number; answers: AnswerChange[]; at: number }> = [];
  const persisted: PendingValues[] = [];
  const snaps: EngineSnapshot[] = [];
  const finished: string[] = [];
  const saved: SaveResult[] = [];
  let behaviour: (seq: number, answers: AnswerChange[]) => Promise<SaveResult> = async (seq) => okResult(seq);
  const ports: EnginePorts = {
    save: (seq, answers) => {
      calls.push({ seq, answers, at: t.time });
      return behaviour(seq, answers);
    },
    persist: (p) => persisted.push(p),
    now: t.now,
    setTimer: t.setTimer,
    clearTimer: t.clearTimer,
    random: () => 0.5, // jitter factor exactly 1: delays are predictable
    onChange: (s) => snaps.push(s),
    onSaved: (r) => saved.push(r),
    onFinished: (c) => finished.push(c),
  };
  const engine = new AutosaveEngine(ports, { lastSeq: opts.lastSeq ?? 0, pending: opts.pending }, { ...DEFAULT_CONFIG, ...opts.cfg });
  return { t, calls, persisted, snaps, finished, saved, engine, setBehaviour: (b: typeof behaviour) => void (behaviour = b) };
}
