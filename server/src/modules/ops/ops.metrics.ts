import { metrics, registry } from '../../common/metrics';
import { Attempt } from '../attempts/attempt.model';
import type { HealthChecks } from '../health/health.routes';
import { IMPORT_STATUSES, ImportJob } from '../imports/import.models';

/**
 * Gauges that come from the database or the health checks, refreshed at every scrape (about every 15 s). They are the OUTCOME measures:
 * a stalled sweeper shows up as "attempts overdue" however it failed; a lost grading step as "attempts ungraded".
 * All queries use existing indexes ({status, endsAt}, {status, grading.status}).
 */
export function registerDbMetrics(opts: { graceSeconds: number; checks?: HealthChecks; now?: () => number }): void {
  registry.addCollector(async () => {
    const now = (opts.now ?? Date.now)();
    const [inProgress, overdue, ungraded, jobs] = await Promise.all([
      Attempt.countDocuments({ status: 'in_progress' }),
      Attempt.countDocuments({ status: 'in_progress', endsAt: { $lt: new Date(now - (opts.graceSeconds + 90) * 1000) } }),
      Attempt.countDocuments({ status: { $in: ['submitted', 'auto_submitted'] }, 'grading.status': { $in: ['pending', 'failed'] } }),
      ImportJob.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    metrics.attemptsInProgress.set(inProgress);
    metrics.attemptsOverdue.set(overdue);
    metrics.attemptsUngraded.set(ungraded);
    metrics.importJobs.reset();
    for (const s of IMPORT_STATUSES) metrics.importJobs.set(0, { status: s });
    for (const j of jobs) metrics.importJobs.set(j.n, { status: j._id });
  });
  const checks = opts.checks;
  if (checks) {
    registry.addCollector(async () => {
      for (const [component, check] of Object.entries(checks)) {
        let ok = false;
        try {
          ok = Boolean(await check());
        } catch {
          ok = false;
        }
        metrics.up.set(ok ? 1 : 0, { component });
      }
    });
  }
}
