import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Router } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { errorHandler, noStore, notFoundHandler, requestId } from './common/http';
import type { Logger } from './common/logger';
import { metrics, metricsHandler } from './common/metrics';
import { healthRouter, type HealthChecks } from './modules/health/health.routes';

export interface AppDeps {
  logger: Logger;
  clientOrigin: string;
  checks: HealthChecks;
  /** Mounts feature routers on /api/v1 (see modules/index.ts). Omitted in infrastructure-only tests. */
  mount?: (v1: Router) => void;
  /** How many reverse proxies / load balancers sit between the internet and this process (default 1). Decides what req.ip is. */
  trustProxyHops?: number;
  /** Enables GET /metrics (Bearer token). Without it the endpoint does not exist. */
  metricsToken?: string;
}

export function createApp({ logger, clientOrigin, checks, mount, trustProxyHops = 1, metricsToken }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  // req.ip drives the per-IP rate limits and the audit log: it must be the real client, so this MUST match the number of proxies in front.
  app.set('trust proxy', trustProxyHops);

  app.use(requestId);
  app.use((req, res, next) => {
    // One counter and one histogram per request, labelled by the route PATTERN (never the real URL: no ids, no cardinality explosion).
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.path === '/metrics') return;
      const metricBaseUrl =
  (res.locals as { metricBaseUrl?: string }).metricBaseUrl ?? req.baseUrl;

const pattern = req.route
  ? `${metricBaseUrl}${String((req.route as { path: unknown }).path)}`.replace(/(.)\/$/, '$1')
  : 'unmatched';
      metrics.httpRequests.inc({ method: req.method, route: pattern, status: String(res.statusCode) });
      metrics.httpDuration.observe({ method: req.method, route: pattern }, Number(process.hrtime.bigint() - start) / 1e9);
    });
    next();
  });
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).id,
      autoLogging: { ignore: (r) => r.url === '/health' },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: new URL(clientOrigin).origin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

app.use(healthRouter(checks));

// Do not register the route at all unless metrics are explicitly enabled.
if (metricsToken) {
  app.get('/metrics', metricsHandler(metricsToken));
}

  const v1 = express.Router();
  v1.use(noStore);
  mount?.(v1);
  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
