import type { SessionBody } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | undefined;
  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
  /** Worth trying again later: no connection, timeout, rate limit or a server problem. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;
export interface HttpOptions {
  fetchFn: FetchFn;
  baseUrl?: string;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}
export interface RequestOptions {
  body?: unknown;
  /** false = no Authorization header and no automatic refresh (login, refresh itself). */
  auth?: boolean;
  /** 'text' for downloads such as a CSV export (errors are still the JSON envelope). */
  as?: 'json' | 'text';
  /** Overrides the default JSON request content type. */
  contentType?: string;
}

/**
 * The only way the app talks to the server. Access token in memory only (never localStorage); the refresh token is an HttpOnly cookie
 * the browser sends by itself. A 401 triggers ONE shared refresh and a single retry of the request.
 */
export class HttpClient {
  onSession: ((s: SessionBody) => void) | undefined;
  onAuthLost: (() => void) | undefined;
  private token: string | null = null;
  private refreshing: Promise<SessionBody | null> | null = null;
  private readonly fetchFn: FetchFn;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(o: HttpOptions) {
    this.fetchFn = o.fetchFn;
    this.baseUrl = o.baseUrl ?? '/api/v1';
    this.timeoutMs = o.timeoutMs ?? 20_000;
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  setToken(t: string | null): void {
    this.token = t;
  }

  async request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    try {
      return await this.send<T>(method, path, opts);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && e.code === 'UNAUTHENTICATED' && opts.auth !== false) {
        const session = await this.restore(); // may throw a network ApiError: that is NOT a lost session
        if (session) return this.send<T>(method, path, opts);
        this.onAuthLost?.();
      }
      throw e;
    }
  }

  /** Asks the server for a new access token using the refresh cookie. null = there is no valid session. */
  restore(): Promise<SessionBody | null> {
    if (!this.refreshing) {
      this.refreshing = this.refreshSession().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async refreshSession(): Promise<SessionBody | null> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const s = await this.send<SessionBody>('POST', '/auth/refresh', { auth: false });
        this.token = s.accessToken;
        this.onSession?.(s);
        return s;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && e.code === 'REFRESH_IN_PROGRESS') {
          await this.sleep(300 * (attempt + 1)); // another tab/request is rotating the cookie: wait and try again
          continue;
        }
        if (e instanceof ApiError && e.status === 401) {
          this.token = null;
          return null;
        }
        throw e;
      }
    }
    return null;
  }

  private async send<T>(method: string, path: string, opts: RequestOptions): Promise<T> {
const headers: Record<string, string> = {
  'X-Requested-With': 'cognition-iq',
  Accept: 'application/json',
};

let body: BodyInit | undefined;

if (opts.body !== undefined) {
  const contentType = opts.contentType ?? 'application/json';
  headers['Content-Type'] = contentType;

  if (contentType === 'application/json') {
    body = JSON.stringify(opts.body);
  } else if (typeof opts.body === 'string') {
    body = opts.body;
  } else {
    throw new TypeError(
      `Request body must be a string when content type is "${contentType}".`,
    );
  }
}
    if (opts.auth !== false && this.token) headers.Authorization = `Bearer ${this.token}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      let res: Response;
      try {
        res = await this.fetchFn(this.baseUrl + path, { method, headers, body, credentials: 'same-origin', signal: ctrl.signal });
      } catch {
        throw ctrl.signal.aborted ? new ApiError(0, 'TIMEOUT', 'The server took too long to answer.') : new ApiError(0, 'NETWORK', 'Cannot reach the server.');
      }
      if (res.status === 204) return undefined as T;
      if (opts.as === 'text' && res.ok) {
        try {
          return (await res.text()) as T;
        } catch {
          throw ctrl.signal.aborted ? new ApiError(0, 'TIMEOUT', 'The server took too long to answer.') : new ApiError(0, 'NETWORK', 'The download was interrupted.');
        }
      }
      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        if (ctrl.signal.aborted) throw new ApiError(0, 'TIMEOUT', 'The server took too long to answer.');
        if (res.ok) throw new ApiError(res.status, 'BAD_RESPONSE', 'Unexpected response from the server.');
      }
      if (!res.ok) {
        const env = (data as { error?: { code?: string; message?: string; details?: unknown; requestId?: string } } | null)?.error;
        throw new ApiError(res.status, env?.code ?? 'HTTP_ERROR', env?.message ?? `Request failed (${res.status}).`, env?.details, env?.requestId);
      }
      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }
}
