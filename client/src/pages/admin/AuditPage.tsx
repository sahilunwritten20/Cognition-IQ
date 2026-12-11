import { useEffect, useState, type FormEvent } from 'react';
import { aapi } from '../../app/adminApi';
import { messageOf } from '../../app/errors';
import { ACTION_GROUPS, buildAuditParams, describeAction, summaryText, type AuditFilters } from '../../core/auditView';
import type { AuditEntry } from '../../core/adminTypes';
import { DISPLAY_TZ, formatDateTime } from '../../core/format';
import { ROLE_TEXT } from '../../core/adminForms';
import type { Paged } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Pager } from '../../components/Pager';
import { Alert, Spinner } from '../../components/ui';

const EMPTY: AuditFilters = { prefix: '', targetId: '', from: '', to: '' };

/** Read-only. The log is append-only: nothing on this page (or anywhere in the application) can change or delete an entry (D-18: administrators only). */
export function AuditPage() {
  const [form, setForm] = useState<AuditFilters>(EMPTY);
  const [applied, setApplied] = useState<AuditFilters>(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<AuditEntry> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);

  useEffect(() => {
    const built = buildAuditParams(applied, DISPLAY_TZ);
    if (built.error) {
      setFilterError(built.error);
      return;
    }
    setFilterError(null);
    let cancelled = false;
    setData(null);
    aapi.audit({ ...built.params, page, pageSize: 50 }).then((r) => !cancelled && setData(r)).catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, [applied, page]);

  function apply(e: FormEvent) {
    e.preventDefault();
    const built = buildAuditParams(form, DISPLAY_TZ);
    if (built.error) {
      setFilterError(built.error);
      return;
    }
    setError(null);
    setApplied(form);
    setPage(1);
  }

  return (
    <Layout title="Audit log">
      <h1>Audit log</h1>
      <p className="muted">Who did what, and when. Entries are written by the system and cannot be edited or deleted. Passwords, tokens and answers are never recorded.</p>
      <form className="filters" onSubmit={apply}>
        <label>What
          <select value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })}>
            {ACTION_GROUPS.map((g) => <option key={g.prefix} value={g.prefix}>{g.label}</option>)}
          </select>
        </label>
        <label>From<input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
        <label>To<input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label>
        <label className="grow">About one item (its id)<input value={form.targetId} maxLength={100} onChange={(e) => setForm({ ...form, targetId: e.target.value })} placeholder="For example a quiz id from its page address" /></label>
        <button type="submit" className="btn btn-primary">Show</button>
        <button type="button" className="btn btn-quiet" onClick={() => { setForm(EMPTY); setApplied(EMPTY); setPage(1); setFilterError(null); }}>Clear</button>
      </form>
      {filterError ? <Alert kind="warn">{filterError}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error && !filterError ? <Spinner label="Loading the log..." /> : null}
      {data && data.items.length === 0 ? <p className="muted">Nothing matches these filters.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Audit entries, newest first</caption>
            <thead><tr><th scope="col">When (India time)</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">About</th><th scope="col">Details</th><th scope="col">Where from</th></tr></thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id}>
                  <td className="nowrap">{formatDateTime(a.at)}</td>
                  <td>{a.actor ? <>{a.actor.name ?? a.actor.loginId ?? 'Unknown'}<div className="muted small">{a.actor.role ? (ROLE_TEXT[a.actor.role] ?? a.actor.role) : ''}</div></> : <span className="muted">System</span>}</td>
                  <td>{describeAction(a.action)}<div className="muted small">{a.action}</div></td>
                  <td>{a.targetType ?? ''}{a.targetId ? <div className="muted small">{a.targetId}</div> : null}</td>
                  <td className="cell-wide small">{summaryText(a.summary)}</td>
                  <td className="small">{a.ip ?? ''}{a.requestId ? <div className="muted">{a.requestId}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {data ? <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
    </Layout>
  );
}
