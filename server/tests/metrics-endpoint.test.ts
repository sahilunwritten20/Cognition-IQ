import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createLogger } from '../src/common/logger';
import { metrics } from '../src/common/metrics';
import { registerDbMetrics } from '../src/modules/ops/ops.metrics';
import { bearer, CLIENT_ORIGIN, makeUser, startTestApp, tokenFor, type TestCtx } from './helpers';

const TOKEN = 'integration-test-metrics-token-0123456789';
let ctx: TestCtx;
let app: ReturnType<typeof createApp>;
let teacherToken: string;
const scrape = (token = TOKEN) => request(app).get('/metrics').set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  ctx = await startTestApp();
  const checks = { mongo: async () => true, redis: async () => false };
  registerDbMetrics({ graceSeconds: 15, checks });
  app = createApp({ logger: createLogger('silent'), clientOrigin: CLIENT_ORIGIN, checks, mount: ctx.modules.mount, metricsToken: TOKEN });
  teacherToken = tokenFor(ctx, (await makeUser(ctx, { role: 'TEACHER' })).user);
});
afterAll(async () => {
  await ctx.stop();
});

describe('metrics endpoint in the real application', () => {
  it('does not exist unless a token is configured', async () => {
    expect((await request(ctx.app).get('/metrics')).status).toBe(404);
    expect((await request(ctx.app).get('/metrics').set('Authorization', `Bearer ${TOKEN}`)).status).toBe(404);
  });

  it('is closed to anyone without the token', async () => {
    expect((await request(app).get('/metrics')).status).toBe(401);
    expect((await scrape('wrong-token-wrong-token-wrong-token')).status).toBe(401);
    expect((await request(app).get('/metrics').set('Authorization', `Bearer ${TOKEN}`).set('Origin', 'https://evil.example')).status).toBe(200); // a token, not a cookie: not a CSRF target
  });

  it('counts requests by route PATTERN and status, never by real URL or id', async () => {
    await request(app).get('/health');
    const hex = 'a1b2c3d4e5f60718293a4b5c';
    await request(app).get(`/api/v1/quizzes/${hex}`).set(bearer(teacherToken)); // a 404 for an id that does not exist
    await request(app).get('/api/v1/does-not-exist');
    const text = (await scrape()).text;
    expect(text).toContain('http_requests_total{method="GET",route="/health",status="200"}');
    expect(text).toContain('route="/api/v1/quizzes/:id"');
    expect(text).not.toContain(hex);
    expect(text).toContain('route="unmatched"');
    expect(text).toContain('http_request_duration_seconds_bucket{');
    expect(text).not.toContain('route="/metrics"'); // scraping itself is not counted
  });

  it('exposes the outcome gauges that alerts are built on', async () => {
    const text = (await scrape()).text;
    for (const name of ['ciq_attempts_in_progress 0', 'ciq_attempts_overdue 0', 'ciq_attempts_ungraded 0', 'ciq_up{component="mongo"} 1', 'ciq_up{component="redis"} 0', 'ciq_import_jobs{status="queued"} 0', 'process_resident_memory_bytes']) {
      expect(text, name).toContain(name);
    }
  });

  it('contains no secrets, tokens, names or personal data', async () => {
    const text = (await scrape()).text;
    for (const bad of [TOKEN, 'passwordHash', 'Bearer', '@']) expect(text, bad).not.toContain(bad);
  });

  it('a failed audit write is counted (and the request that caused it is not failed)', async () => {
    const before = metrics.auditWriteFailures.get();
    await ctx.modules.audit.record({ collegeId: ctx.collegeId } as never); // missing action: the write fails
    expect(metrics.auditWriteFailures.get()).toBe(before + 1);
    expect((await scrape()).text).toContain('ciq_audit_write_failures_total 1');
  });

  it('a sweeper round is counted and stamps the time of its last success', async () => {
    await ctx.modules.sweeper.runOnce({ ignoreLease: true });
    expect(metrics.sweeperRuns.get({ result: 'ok' })).toBeGreaterThanOrEqual(1);
    const stamp = metrics.sweeperLastSuccess.get();
    expect(stamp).toBeGreaterThan(Date.now() / 1000 - 60);
  });
});
