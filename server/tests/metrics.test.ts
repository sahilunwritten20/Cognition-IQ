import { describe, expect, it } from 'vitest';
import { Counter, Gauge, Histogram, Registry, metricsHandler } from '../src/common/metrics';

describe('metrics registry (Prometheus text format)', () => {
  it('counts per label set and renders HELP, TYPE and one line per series', async () => {
    const r = new Registry();
    const c = r.counter('demo_total', 'A demo counter');
    c.inc({ outcome: 'applied' });
    c.inc({ outcome: 'applied' }, 2);
    c.inc({ outcome: 'stale' });
    expect(c.get({ outcome: 'applied' })).toBe(3);
    expect(c.get({ outcome: 'closed' })).toBe(0);
    const text = await r.render();
    expect(text).toContain('# HELP demo_total A demo counter');
    expect(text).toContain('# TYPE demo_total counter');
    expect(text).toContain('demo_total{outcome="applied"} 3');
    expect(text).toContain('demo_total{outcome="stale"} 1');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('sorts label names and escapes quotes, backslashes and newlines in values', async () => {
    const r = new Registry();
    r.counter('esc_total', 'x').inc({ z: 'a', a: 'say "hi"\nback\\slash' });
    expect(await r.render()).toContain('esc_total{a="say \\"hi\\"\\nback\\\\slash",z="a"} 1');
  });

  it('gauges are set (not added) and can be reset', async () => {
    const g = new Gauge('g', 'x');
    g.set(5, { s: 'a' });
    g.set(2, { s: 'a' });
    expect(g.get({ s: 'a' })).toBe(2);
    expect(g.render().join('\n')).toContain('g{s="a"} 2');
    g.reset();
    expect(g.get({ s: 'a' })).toBeUndefined();
  });

  it('histogram buckets are cumulative and carry sum and count', () => {
    const h = new Histogram('lat', 'x', [0.05, 0.5]);
    h.observe({ route: '/a' }, 0.03);
    h.observe({ route: '/a' }, 0.3);
    h.observe({ route: '/a' }, 7);
    const text = h.render().join('\n');
    expect(text).toContain('lat_bucket{le="0.05",route="/a"} 1');
    expect(text).toContain('lat_bucket{le="0.5",route="/a"} 2');
    expect(text).toContain('lat_bucket{le="+Inf",route="/a"} 3');
    expect(text).toContain('lat_sum{route="/a"} 7.33');
    expect(text).toContain('lat_count{route="/a"} 3');
  });

  it('refuses to grow without bound: at most 500 label sets per instrument', () => {
    const c = new Counter('many_total', 'x');
    for (let i = 0; i < 700; i++) c.inc({ id: String(i) });
    expect(c.render().length).toBe(2 + 500); // HELP + TYPE + 500 series
    c.inc({ id: '3' }); // an existing series still counts
    expect(c.get({ id: '3' })).toBe(2);
  });

  it('runs collectors at render time, and a failing collector never breaks the scrape', async () => {
    const r = new Registry();
    const g = r.gauge('from_db', 'x');
    r.addCollector(() => g.set(42));
    r.addCollector(() => {
      throw new Error('database down');
    });
    expect(await r.render()).toContain('from_db 42');
  });
});

// A minimal response double, enough for the handler.
function fakeRes() {
  const r = { code: 200, headers: {} as Record<string, string>, body: '', ended: false } as { code: number; headers: Record<string, string>; body: string; ended: boolean; [k: string]: unknown };
  const res = {
    status(c: number) { r.code = c; return res; },
    set(k: string, v: string) { r.headers[k] = v; return res; },
    type(t: string) { r.headers['Content-Type'] = t; return res; },
    send(b: string) { r.body = b; r.ended = true; return res; },
    end() { r.ended = true; return res; },
  };
  return { res, r };
}
const call = async (token: string | undefined, authorization: string | undefined) => {
  const reg = new Registry();
  reg.counter('x_total', 'x').inc();
  const { res, r } = fakeRes();
  await metricsHandler(token, reg)({ headers: { authorization } } as never, res as never, () => undefined);
  return r;
};

describe('GET /metrics guard', () => {
  it('does not exist when no token is configured', async () => {
    expect((await call(undefined, 'Bearer anything')).code).toBe(404);
  });
  it('refuses a missing, wrong or differently-cased token', async () => {
    const token = 'a-long-random-metrics-token-1234';
    for (const header of [undefined, '', 'Bearer', 'Bearer wrong', `bearer ${token}`, token, `Bearer ${token}x`]) {
      const r = await call(token, header);
      expect(r.code, String(header)).toBe(401);
      expect(r.body).toBe('');
    }
  });
  it('serves the metrics, uncached, to the right token', async () => {
    const token = 'a-long-random-metrics-token-1234';
    const r = await call(token, `Bearer ${token}`);
    expect(r.code).toBe(200);
    expect(r.headers['Content-Type']).toContain('text/plain');
    expect(r.headers['Cache-Control']).toBe('no-store');
    expect(r.body).toContain('x_total 1');
  });
});
