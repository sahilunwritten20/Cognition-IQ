# Monitoring and alerting (guide Section 13)

The application exposes its own health as Prometheus metrics, and `ops/prometheus/alerts.yml` turns the important ones into alerts with the guide's severities.
**What is built here is the instrumentation and the rules. Running Prometheus and Alertmanager, delivering alerts to named people, and watching them on exam days are operations
tasks (see "Still open").**

## Turning it on
1. Choose a long random token (at least 24 characters) and set `METRICS_TOKEN` for the API (and the worker). **Without it `/metrics` does not exist** (404).
2. Optionally give the worker its own private port: `WORKER_METRICS_PORT=9464` (a tiny server that serves only `/metrics`).
3. **Scrape from inside the private network only.** Never publish `/metrics` through the public reverse proxy (the DEPLOY-CLIENT.md example forwards `/api/` only, so it is not exposed).
4. Use `ops/prometheus/prometheus.yml` as the starting point for Prometheus and `alerts.yml` for the rules; put the token in a file readable only by Prometheus.

## What is measured (no personal data, no secrets, no ids)
| Metric | Meaning |
|---|---|
| `http_requests_total{method,route,status}`, `http_request_duration_seconds` | Every request by route PATTERN (e.g. `/api/v1/quizzes/:id`), never the real URL |
| `ciq_attempts_started_total`, `ciq_attempts_finalized_total{how}`, `ciq_autosaves_total{outcome}` | The exam flow: starts, closures (submitted / auto_submitted), saves (applied / stale / closed) |
| `ciq_attempts_in_progress` | Exams running right now |
| **`ciq_attempts_overdue`** | Running attempts more than 90 s past deadline + grace: **the sweeper is not keeping up, however it failed** |
| **`ciq_attempts_ungraded`**, `ciq_grading_failures_total` | Finished attempts without a grade; automatic grading that failed |
| **`ciq_audit_write_failures_total`** | Audit entries that could not be written (the audit write is best-effort by design: this makes a gap visible) |
| `ciq_sweeper_runs_total{result}`, `ciq_sweeper_last_success_timestamp_seconds` | The deadline sweeper's heartbeat (from the worker) |
| `ciq_import_jobs{status}` | Student import queue |
| `ciq_up{component}` | 1/0: MongoDB and Redis health checks |
| `nodejs_eventloop_lag_seconds`, `process_resident_memory_bytes`, `process_uptime_seconds` | Process health |
The registry is bounded (at most 500 label sets per metric), so a bug cannot make `/metrics` grow without limit.

## The alerts
| Severity | Meaning | Alerts | First action |
|---|---|---|---|
| **sev1** | An exam cannot proceed: act now | no API instance, database unreachable, >5% server errors, autosaves failing | `RUNBOOK-exam-day.md`: tell the room, check the proxy, hosts and database; students keep their answers on their devices; **extend time** afterwards |
| **sev2** | Degraded or failing silently: within the hour | sweeper not keeping up / heartbeat lost, grading failed, attempts ungraded >10 min, audit writes failing, autosave p95 > 500 ms, event loop blocked | restart the worker; regrade from the results page; fix the audit-write cause and note the gap; add capacity |
| **sev3** | Watch: next working day | Redis down (limits fall back to per instance), many 429s, login failure spike, import stuck, high memory | restore Redis; check `TRUST_PROXY_HOPS`; see the audit log |
Thresholds are starting points. After the load test (`LOAD_TESTING.md`) set them from the measured numbers.

## Without Prometheus (the minimum for a pilot)
- An external uptime check on `https://<site>/ready` (it reports MongoDB and Redis) with an SMS or WhatsApp alert to the on-call person.
- Log search for `grading_failed`, `audit_write_failed`, `sweeper_error` and 5xx (every error response carries a request id that appears in the log).
- During an exam: the teacher's live monitor, plus the technical lead watching `/ready` and the API logs.

## Still open (people and providers; not code)
1. Run Prometheus and Alertmanager (or the hosting provider's equivalent) and **deliver alerts to named people**; test one alert of each severity before the pilot.
2. Dashboards: the panels that matter are requests/s and errors by route, autosave p95, attempts in progress / overdue / ungraded, event-loop lag, database CPU and connections (from the provider).
3. An on-call rota for exam windows, and the incident contacts written into `RUNBOOK-exam-day.md` (D-15).
4. Log shipping and retention (the application logs JSON with a request id, and never credentials, tokens, cookies or answer keys).
