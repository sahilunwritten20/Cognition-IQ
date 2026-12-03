import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

/**
 * A small Prometheus-compatible metrics registry (text exposition format 0.0.4), with no dependencies.
 * Labels are always from small fixed sets (never user ids, never raw URLs), and each instrument caps its distinct label sets,
 * so a bug can never make the metrics endpoint grow without bound.
 */
export type Labels = Record<string, string>;
const MAX_SERIES = 500;

const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
const keyOf = (labels: Labels) => Object.keys(labels).sort().map((k) => `${k}=${labels[k] ?? ''}`).join('\u0000');
const fmtLabels = (labels: Labels, extra?: Labels) => {
  const all = { ...labels, ...extra };
  const names = Object.keys(all).sort();
  return names.length === 0 ? '' : `{${names.map((n) => `${n}="${esc(all[n] ?? '')}"`).join(',')}}`;
};
const num = (n: number) => (Number.isFinite(n) ? String(n) : n > 0 ? '+Inf' : n < 0 ? '-Inf' : 'NaN');

interface Instrument {
  readonly name: string;
  render(): string[];
}
const head = (name: string, help: string, type: string) => [`# HELP ${name} ${help.replace(/\n/g, ' ')}`, `# TYPE ${name} ${type}`];

export class Counter implements Instrument {
  private readonly series = new Map<string, { labels: Labels; value: number }>();
  constructor(readonly name: string, private readonly help: string) {}
  inc(labels: Labels = {}, by = 1): void {
    const k = keyOf(labels);
    const s = this.series.get(k);
    if (s) s.value += by;
    else if (this.series.size < MAX_SERIES) this.series.set(k, { labels, value: by });
  }
  get(labels: Labels = {}): number {
    return this.series.get(keyOf(labels))?.value ?? 0;
  }
  render(): string[] {
    return [...head(this.name, this.help, 'counter'), ...[...this.series.values()].map((s) => `${this.name}${fmtLabels(s.labels)} ${num(s.value)}`)];
  }
}

export class Gauge implements Instrument {
  private readonly series = new Map<string, { labels: Labels; value: number }>();
  constructor(readonly name: string, private readonly help: string) {}
  set(value: number, labels: Labels = {}): void {
    const k = keyOf(labels);
    const s = this.series.get(k);
    if (s) s.value = value;
    else if (this.series.size < MAX_SERIES) this.series.set(k, { labels, value });
  }
  get(labels: Labels = {}): number | undefined {
    return this.series.get(keyOf(labels))?.value;
  }
  reset(): void {
    this.series.clear();
  }
  render(): string[] {
    return [...head(this.name, this.help, 'gauge'), ...[...this.series.values()].map((s) => `${this.name}${fmtLabels(s.labels)} ${num(s.value)}`)];
  }
}

export class Histogram implements Instrument {
  private readonly series = new Map<string, { labels: Labels; counts: number[]; sum: number; count: number }>();
  constructor(readonly name: string, private readonly help: string, private readonly buckets: number[]) {}
  observe(labels: Labels, value: number): void {
    const k = keyOf(labels);
    let s = this.series.get(k);
    if (!s) {
      if (this.series.size >= MAX_SERIES) return;
      s = { labels, counts: this.buckets.map(() => 0), sum: 0, count: 0 };
      this.series.set(k, s);
    }
    this.buckets.forEach((b, i) => {
      if (value <= b) s.counts[i] = (s.counts[i] ?? 0) + 1;
    });
    s.sum += value;
    s.count += 1;
  }
  render(): string[] {
    const out = head(this.name, this.help, 'histogram');
    for (const s of this.series.values()) {
      this.buckets.forEach((b, i) => out.push(`${this.name}_bucket${fmtLabels(s.labels, { le: String(b) })} ${s.counts[i] ?? 0}`));
      out.push(`${this.name}_bucket${fmtLabels(s.labels, { le: '+Inf' })} ${s.count}`);
      out.push(`${this.name}_sum${fmtLabels(s.labels)} ${num(s.sum)}`);
      out.push(`${this.name}_count${fmtLabels(s.labels)} ${s.count}`);
    }
    return out;
  }
}

export class Registry {
  private readonly instruments: Instrument[] = [];
  private readonly collectors: Array<() => Promise<void> | void> = [];
  counter(name: string, help: string): Counter {
    const c = new Counter(name, help);
    this.instruments.push(c);
    return c;
  }
  gauge(name: string, help: string): Gauge {
    const g = new Gauge(name, help);
    this.instruments.push(g);
    return g;
  }
  histogram(name: string, help: string, buckets: number[]): Histogram {
    const h = new Histogram(name, help, [...buckets].sort((a, b) => a - b));
    this.instruments.push(h);
    return h;
  }
  /** Runs at every scrape to refresh gauges that come from the database. A collector that fails or hangs never breaks the scrape. */
  addCollector(fn: () => Promise<void> | void): void {
    this.collectors.push(fn);
  }
  async render(): Promise<string> {
    for (const c of this.collectors) {
      try {
        await Promise.race([Promise.resolve(c()), new Promise<void>((_, rej) => setTimeout(() => rej(new Error('collector timeout')), 3000).unref())]);
      } catch {
        /* the previous value stays; the failure itself is visible as a gap in the data */
      }
    }
    return `${this.instruments.flatMap((i) => i.render()).join('\n')}\n`;
  }
}

// ------------------------------------------------------------------------------------------------------------------ the application's instruments
export const registry = new Registry();
export const metrics = {
  httpRequests: registry.counter('http_requests_total', 'HTTP requests by method, route pattern and status'),
  httpDuration: registry.histogram('http_request_duration_seconds', 'HTTP request duration in seconds, by method and route pattern', [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]),
  attemptsStarted: registry.counter('ciq_attempts_started_total', 'Exam attempts started'),
  attemptsFinalized: registry.counter('ciq_attempts_finalized_total', 'Exam attempts closed, by how (submitted by the student, auto_submitted by time or the system)'),
  autosaves: registry.counter('ciq_autosaves_total', 'Autosave requests by outcome (applied, stale, closed)'),
  gradingFailures: registry.counter('ciq_grading_failures_total', 'Attempts whose automatic grading failed (they need a regrade)'),
  auditWriteFailures: registry.counter('ciq_audit_write_failures_total', 'Audit log entries that could not be written'),
  sweeperRuns: registry.counter('ciq_sweeper_runs_total', 'Deadline sweeper rounds by result (ok, skipped, error)'),
  sweeperLastSuccess: registry.gauge('ciq_sweeper_last_success_timestamp_seconds', 'Unix time of the last completed sweeper round on this process'),
  attemptsInProgress: registry.gauge('ciq_attempts_in_progress', 'Exam attempts currently running'),
  attemptsOverdue: registry.gauge('ciq_attempts_overdue', 'Running attempts more than 90 s past their deadline plus grace: the sweeper is not keeping up'),
  attemptsUngraded: registry.gauge('ciq_attempts_ungraded', 'Finished attempts that are not graded (pending or failed)'),
  importJobs: registry.gauge('ciq_import_jobs', 'Student import jobs by status'),
  up: registry.gauge('ciq_up', '1 when a dependency answers its health check, else 0'),
  eventLoopLag: registry.gauge('nodejs_eventloop_lag_seconds', 'How late timers fire: the event loop is blocked for about this long'),
  memoryRss: registry.gauge('process_resident_memory_bytes', 'Resident memory of this process'),
  uptime: registry.gauge('process_uptime_seconds', 'Seconds since this process started'),
};

/** Event-loop lag and process gauges. Call once per process. */
export function startRuntimeMetrics(): void {
  let expected = Date.now() + 1000;
  const t = setInterval(() => {
    const now = Date.now();
    metrics.eventLoopLag.set(Math.max(0, now - expected) / 1000);
    expected = now + 1000;
  }, 1000);
  t.unref();
  registry.addCollector(() => {
    metrics.memoryRss.set(process.memoryUsage().rss);
    metrics.uptime.set(process.uptime());
  });
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/** GET /metrics: off unless a token is configured (then it does not exist), and the token is compared in constant time. */
export function metricsHandler(token: string | undefined, reg: Registry = registry): RequestHandler {
  return async (req, res) => {
    if (!token) {
      res.status(404).end();
      return;
    }
    const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
    if (!timingSafeEqual(digest(given), digest(token))) {
      res.status(401).set('WWW-Authenticate', 'Bearer').end();
      return;
    }
    res.set('Cache-Control', 'no-store').type('text/plain; version=0.0.4; charset=utf-8').send(await reg.render());
  };
}
