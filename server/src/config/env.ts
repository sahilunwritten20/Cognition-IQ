import { z } from 'zod';

const boolString = z.enum(['true', 'false']).transform((v) => v === 'true');
const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CLIENT_ORIGIN: z.string().url(),
    MONGODB_URI: z.string().min(1),
    REDIS_URL: z.string().min(1),
    COLLEGE_ID: z.string().regex(/^[a-f0-9]{24}$/i, 'must be a 24-character hex ObjectId'),
    ACCESS_TOKEN_SECRET: z.string().min(32, 'must be at least 32 characters'),
    REFRESH_TOKEN_SECRET: z.string().min(32, 'must be at least 32 characters'),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    TWO_FACTOR_ENCRYPTION_KEY: z
      .string()
      .regex(/^[a-f0-9]{64}$/i, 'must be 64 hex characters (32 bytes)'),
    ARGON2_MEMORY_KIB: z.coerce.number().int().min(1024).default(19456),
    ARGON2_TIME_COST: z.coerce.number().int().min(2).max(10).default(2),
    // Where the import worker runs: 'inline' inside this API process (dev), or 'off' when a dedicated
    // worker process (npm run start:worker) does the work. Large imports hash passwords: CPU heavy.
    IMPORT_WORKER: z.enum(['inline', 'off']).default('inline'),
    // Import rows hold names and login IDs. They are deleted automatically this many days after completion (D-06).
    IMPORT_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    // D-12 (PROPOSED): the server still accepts autosaves/submits up to endsAt + this many seconds (network delay tolerance).
    EXAM_GRACE_SECONDS: z.coerce.number().int().min(0).max(120).default(15),
    // Deadline sweeper: 'inline' runs it inside this API process; 'off' when a dedicated worker process runs it.
    SWEEPER: z.enum(['inline', 'off']).default('inline'),
    // Times are STORED in UTC and shown/exported in this IANA time zone (guide Section 0).
    DISPLAY_TIMEZONE: z.string().default('Asia/Kolkata').refine(isTimeZone, 'must be a valid IANA time zone, e.g. Asia/Kolkata'),
    // Live monitor: an attempt with no accepted save for this long (while it still has time) is flagged "stalled".
    MONITOR_STALL_SECONDS: z.coerce.number().int().min(15).max(900).default(90),
    // Load testing only: relaxes the PER-IP login/registration limits, because one load generator looks like one IP.
    // Per-user limits (exam endpoints, 2FA, access codes) are NOT relaxed. Refused in production.
    LOAD_TEST_MODE: boolString.default('false'),
    // MongoDB connection pool per process. Raise only if the load test shows queueing for connections.
    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(5).max(500).default(100),
    // Reverse proxies / load balancers between the internet and the API. Too low: every user shares one IP and the per-IP limits lock the
    // college out. Too high: a client can forge its IP with X-Forwarded-For. Count them (e.g. Nginx only = 1; cloud LB + Nginx = 2).
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
    // Enables GET /metrics (Bearer token). Unset = the endpoint does not exist. Use a long random value; scrape it from inside the private network.
    METRICS_TOKEN: z.string().min(24).optional(),
    // The worker process has no web server: set this to expose its /metrics on a private port (needs METRICS_TOKEN).
    WORKER_METRICS_PORT: z.coerce.number().int().min(1024).max(65535).optional(),


    COOKIE_SECURE: boolString.default('false'),

    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((e, ctx) => {
    if (e.ACCESS_TOKEN_SECRET === e.REFRESH_TOKEN_SECRET) {
      ctx.addIssue({ code: 'custom', message: 'token secrets must differ', path: ['REFRESH_TOKEN_SECRET'] });
    }
    if ((e.NODE_ENV === 'production' || e.NODE_ENV === 'staging') && !e.CLIENT_ORIGIN.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', message: 'must use https outside development', path: ['CLIENT_ORIGIN'] });
    }
    if (e.NODE_ENV === 'production' && e.LOAD_TEST_MODE) {
      ctx.addIssue({ code: 'custom', message: 'must be false in production', path: ['LOAD_TEST_MODE'] });
    }
    if ((e.NODE_ENV === 'production' || e.NODE_ENV === 'staging') && !e.COOKIE_SECURE) {
      ctx.addIssue({ code: 'custom', message: 'must be true outside development', path: ['COOKIE_SECURE'] });
    }
  });

export type Env = z.infer<typeof schema>;

/** Fail fast: throws with a readable list of problems (never prints secret values). */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
