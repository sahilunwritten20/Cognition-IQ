import { describe, expect, it } from 'vitest';
import { ApiError, HttpClient, type FetchFn } from '../src/core/http';
import type { SessionBody } from '../src/core/types';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const errBody = (code: string, message = 'm') => ({ error: { code, message, requestId: 'req-1' } });
const session = (token: string): SessionBody => ({ accessToken: token, expiresIn: 900, pendingActions: [], user: { id: 'u1', name: 'A', loginId: 'a.b', role: 'STUDENT', status: 'active', departmentId: null, mustChangePassword: false, twoFactorEnabled: false, createdAt: '2026-01-01T00:00:00.000Z' } });

interface Call { url: string; method: string; headers: Record<string, string>; body: string | undefined }
function make(handler: (c: Call, n: number) => Response | Promise<Response>, over: { timeoutMs?: number } = {}) {
  const calls: Call[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    const c: Call = { url, method: init?.method ?? 'GET', headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body as string | undefined };
    calls.push(c);
    return handler(c, calls.length);
  };
  const http = new HttpClient({ fetchFn, sleep: async () => undefined, ...over });
  return { http, calls };
}

describe('http client', () => {
  it('sends the CSRF header, JSON body and the bearer token', async () => {
    const { http, calls } = make(() => json(200, { ok: true }));
    http.setToken('tok');
    await http.request('POST', '/x', { body: { a: 1 } });
    expect(calls[0]?.url).toBe('/api/v1/x');
    expect(calls[0]?.headers['X-Requested-With']).toBe('cognition-iq');
    expect(calls[0]?.headers['Content-Type']).toBe('application/json');
    expect(calls[0]?.headers.Authorization).toBe('Bearer tok');
    expect(calls[0]?.body).toBe('{"a":1}');
  });

  it('does not send the token for auth:false calls, and returns undefined for 204', async () => {
    const { http, calls } = make(() => new Response(null, { status: 204 }));
    http.setToken('tok');
    expect(await http.request('POST', '/auth/logout', { auth: false })).toBeUndefined();
    expect(calls[0]?.headers.Authorization).toBeUndefined();
  });

  it('turns the error envelope into an ApiError', async () => {
    const { http } = make(() => json(409, errBody('QUIZ_UNAVAILABLE', 'This quiz has ended.')));
    const e = await http.request('GET', '/x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 409, code: 'QUIZ_UNAVAILABLE', message: 'This quiz has ended.', requestId: 'req-1' });
    expect((e as ApiError).retryable).toBe(false);
  });

  it('reports a network failure as a retryable ApiError with status 0', async () => {
    const { http } = make(() => {
      throw new TypeError('Failed to fetch');
    });
    const e = (await http.request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e).toMatchObject({ status: 0, code: 'NETWORK' });
    expect(e.retryable).toBe(true);
  });

  it('times out a request that never answers', async () => {
    const fetchFn: FetchFn = (_u, init) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))));
    const http = new HttpClient({ fetchFn, timeoutMs: 20 });
    const e = (await http.request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e).toMatchObject({ status: 0, code: 'TIMEOUT' });
  });

  it('on 401 refreshes ONCE and retries the request with the new token', async () => {
    const { http, calls } = make((c) => {
      if (c.url.endsWith('/auth/refresh')) return json(200, session('new-token'));
      return c.headers.Authorization === 'Bearer new-token' ? json(200, { ok: 1 }) : json(401, errBody('UNAUTHENTICATED'));
    });
    http.setToken('old-token');
    expect(await http.request('GET', '/student/quizzes')).toEqual({ ok: 1 });
    expect(calls.map((c) => c.url.replace('/api/v1', ''))).toEqual(['/student/quizzes', '/auth/refresh', '/student/quizzes']);
  });

  it('many requests failing at once share ONE refresh', async () => {
    const { http, calls } = make((c) => {
      if (c.url.endsWith('/auth/refresh')) return json(200, session('t2'));
      return c.headers.Authorization === 'Bearer t2' ? json(200, { ok: 1 }) : json(401, errBody('UNAUTHENTICATED'));
    });
    http.setToken('t1');
    await Promise.all([http.request('GET', '/a'), http.request('GET', '/b'), http.request('GET', '/c')]);
    expect(calls.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('when the refresh is refused the session is lost: the 401 is returned and onAuthLost fires', async () => {
    const { http } = make((c) => (c.url.endsWith('/auth/refresh') ? json(401, errBody('UNAUTHENTICATED')) : json(401, errBody('UNAUTHENTICATED'))));
    let lost = 0;
    http.onAuthLost = () => lost++;
    const e = (await http.request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e.status).toBe(401);
    expect(lost).toBe(1);
  });

  it('a network failure DURING the refresh is not a lost session', async () => {
    const { http } = make((c) => {
      if (c.url.endsWith('/auth/refresh')) throw new TypeError('offline');
      return json(401, errBody('UNAUTHENTICATED'));
    });
    let lost = 0;
    http.onAuthLost = () => lost++;
    const e = (await http.request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('NETWORK');
    expect(lost).toBe(0);
  });

  it('waits and retries when another tab is rotating the cookie (409 REFRESH_IN_PROGRESS)', async () => {
    let refreshCalls = 0;
    const { http } = make((c) => {
      if (c.url.endsWith('/auth/refresh')) return ++refreshCalls < 3 ? json(409, errBody('REFRESH_IN_PROGRESS')) : json(200, session('t9'));
      return c.headers.Authorization === 'Bearer t9' ? json(200, { ok: 1 }) : json(401, errBody('UNAUTHENTICATED'));
    });
    expect(await http.request('GET', '/x')).toEqual({ ok: 1 });
    expect(refreshCalls).toBe(3);
  });

  it('a wrong password (401 INVALID_CREDENTIALS) never triggers a refresh', async () => {
    const { http, calls } = make(() => json(401, errBody('INVALID_CREDENTIALS', 'Invalid login ID or password.')));
    const e = (await http.request('POST', '/auth/login', { auth: false, body: {} }).catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('INVALID_CREDENTIALS');
    expect(calls).toHaveLength(1);
  });

<<<<<<< HEAD
  it('downloads text (a CSV export) as text, and still reports errors from the JSON envelope', async () => {
    const ok = make(() => new Response('a,b\n1,2\n', { status: 200, headers: { 'Content-Type': 'text/csv' } }));
    expect(await ok.http.request<string>('GET', '/quizzes/x/results/export', { as: 'text' })).toBe('a,b\n1,2\n');
    const bad = make(() => json(403, errBody('FORBIDDEN', 'Not allowed')));
    const e = (await bad.http.request('GET', '/x', { as: 'text' }).catch((x: unknown) => x)) as ApiError;
    expect(e).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

=======
>>>>>>> 996e42f (fronetned)
  it('restore() returns the session and publishes it through onSession', async () => {
    const { http } = make(() => json(200, session('fresh')));
    let seen = '';
    http.onSession = (s) => (seen = s.accessToken);
    expect((await http.restore())?.accessToken).toBe('fresh');
    expect(seen).toBe('fresh');
  });

  it('restore() with no valid cookie returns null', async () => {
    const { http } = make(() => json(401, errBody('UNAUTHENTICATED')));
    expect(await http.restore()).toBeNull();
  });
});
