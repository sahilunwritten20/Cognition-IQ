import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { messageOf, UserError } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link } from '../../app/router';
import { canExtend, canReopen, formatRemaining, nextPollMs, rowLabel, savedAgo } from '../../core/monitorView';
import type { MonitorResponse, MonitorRow } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Pager } from '../../components/Pager';
import { ReasonDialog } from '../../components/ReasonDialog';
import { StateBadge, ToneBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';

type Dialog = { kind: 'extend' } | { kind: 'close' } | { kind: 'reopen'; row: MonitorRow } | null;
const FILTERS: Array<[string, string]> = [['', 'Everyone'], ['in_progress', 'Working'], ['stalled', 'No save for a while'], ['not_started', 'Not started'], ['submitted', 'Submitted'], ['auto_submitted', 'Auto-submitted']];

export function MonitorPage({ quizId }: { quizId: string }) {
  const { user } = useAuth();
  const canAct = user?.role === 'TEACHER';
  const [data, setData] = useState<MonitorResponse | null>(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState(0);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [, setTick] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<'all' | 'students'>('all');
  const [minutes, setMinutes] = useState('10');
  const failuresRef = useRef(0);

  // ---------------------------------------------------------------- polling: as the server suggests, backing off on failure, not while the tab is hidden
  const poll = useCallback(async (): Promise<number> => {
    try {
      const r = await tapi.monitor(quizId, { view: 'full', status: filter, page, pageSize: 100 });
      setData(r);
      setError(null);
      failuresRef.current = 0;
      setFailures(0);
      setFetchedAt(Date.now());
      return nextPollMs(r.pollAfterSeconds, 0);
    } catch (e) {
      failuresRef.current += 1;
      setFailures(failuresRef.current);
      setError(messageOf(e));
      return nextPollMs(10, failuresRef.current);
    }
  }, [quizId, filter, page]);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let timer: number | undefined;
    const loop = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      let delay = 5000;
      try {
        if (document.visibilityState === 'visible') delay = await poll();
      } finally {
        inFlight = false;
      }
      if (!cancelled) timer = window.setTimeout(() => void loop(), delay);
    };
    void loop();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timer);
        void loop(); // came back to the tab: refresh at once
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const clock = window.setInterval(() => setTick((t) => t + 1), 1000); // the countdowns and "updated" text move between polls
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [poll]);

  const refreshNow = async () => {
    await poll();
  };

  const rows = data?.items ?? [];
  const elapsed = fetchedAt ? Math.floor((Date.now() - fetchedAt) / 1000) : 0;
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const runningSelected = rows.filter((r) => r.student && selected.has(r.student.id) && canExtend(r));

  async function finalizeExpired() {
    setBusy(true);
    setNotice(null);
    try {
      const r = await tapi.finalizeExpired(quizId);
      setNotice(`${r.finalized} attempt${r.finalized === 1 ? '' : 's'} closed after the deadline. ${r.stillRunning} still running.`);
      await refreshNow();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <Layout title="Live monitor">
        {error ? <Alert>{error}</Alert> : <Spinner label="Loading the live monitor..." />}
        <Link to={`/quizzes/${quizId}`}>Back to the quiz</Link>
      </Layout>
    );
  }
  const c = data.counts;

  return (
    <Layout title={`Monitor: ${data.quiz.title}`}>
      <p>
        <Link to={`/quizzes/${quizId}`}>Back to the quiz</Link> | <Link to={`/quizzes/${quizId}/results`}>Results</Link>
      </p>
      <div className="page-head">
        <h1>{data.quiz.title}</h1>
        <StateBadge state={data.quiz.state} />
      </div>
      {!canAct ? <Alert kind="info">You are watching only. Extending time, reopening and closing are done by the teacher who owns the quiz.</Alert> : null}
      <p className="muted" role="status">
        {failures > 0 ? `Cannot refresh right now (${error ?? 'no connection'}). Showing what it looked like ${elapsed} s ago; trying again automatically.` : `Updated ${elapsed} s ago. It refreshes by itself.`}{' '}
        <button type="button" className="btn btn-quiet" onClick={() => void refreshNow()}>Refresh now</button>
      </p>

      <div className="stats" aria-label="Summary">
        <div className="stat"><span className="stat-n">{c.eligible}</span><span>Can take it</span></div>
        <div className="stat"><span className="stat-n">{c.inProgress}</span><span>Working</span></div>
        <div className={c.stalled > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{c.stalled}</span><span>No save for a while</span></div>
        <div className="stat"><span className="stat-n">{c.notStarted}</span><span>Not started</span></div>
        <div className="stat"><span className="stat-n">{c.submitted}</span><span>Submitted</span></div>
        <div className="stat"><span className="stat-n">{c.autoSubmitted}</span><span>Auto-submitted</span></div>
        <div className={c.ungraded > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{c.ungraded}</span><span>Not graded yet</span></div>
      </div>
      <p className="hint">&quot;No save for a while&quot; is only a hint (a student may be reading a long question). It never triggers anything by itself.</p>

      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {canAct ? (
        <div className="toolbar">
          <button type="button" className="btn btn-primary" disabled={c.inProgress === 0} onClick={() => { setScope(runningSelected.length > 0 ? 'students' : 'all'); setDialog({ kind: 'extend' }); }}>
            Give extra time
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void finalizeExpired()}>
            Close attempts past their deadline
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setDialog({ kind: 'close' })}>
            Emergency close
          </button>
        </div>
      ) : null}

      <div className="filters">
        <label>
          Show
          <select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
            {FILTERS.map(([v, label]) => (
              <option key={v} value={v}>{label}</option>
            ))}
          </select>
        </label>
        {canAct && selected.size > 0 ? <button type="button" className="btn btn-quiet" onClick={() => setSelected(new Set())}>Clear selection ({selected.size})</button> : null}
      </div>

      {rows.length === 0 ? <p className="muted">No students in this view.</p> : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Students and their progress</caption>
            <thead>
              <tr>
                {canAct ? <th scope="col"><span className="sr-only">Select</span></th> : null}
                <th scope="col">Roll</th>
                <th scope="col">Student</th>
                <th scope="col">Class</th>
                <th scope="col">Status</th>
                <th scope="col">Time left</th>
                <th scope="col">Last save</th>
                <th scope="col">Saves</th>
                <th scope="col">Extra</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const label = rowLabel(r);
                const sid = r.student?.id ?? '';
                const left = r.attempt?.remainingSeconds === null || r.attempt?.remainingSeconds === undefined ? null : Math.max(0, r.attempt.remainingSeconds - elapsed);
                return (
                  <tr key={`${r.rollNo}-${sid}`} className={r.stalled ? 'row-warn' : ''}>
                    {canAct ? (
                      <td>
                        {canExtend(r) ? <input type="checkbox" aria-label={`Select ${r.student?.name ?? r.rollNo}`} checked={selected.has(sid)} onChange={() => toggle(sid)} /> : null}
                      </td>
                    ) : null}
                    <td>{r.rollNo}</td>
                    <td>{r.student?.name ?? '(missing)'}<div className="muted small">{r.student?.loginId}</div></td>
                    <td>{r.class?.code} {r.division?.name}</td>
                    <td><ToneBadge tone={label.tone}>{label.text}</ToneBadge></td>
                    <td className="num">{formatRemaining(left)}</td>
                    <td>{r.status === 'in_progress' ? savedAgo(r.attempt?.lastSavedAt ?? null, new Date(Date.parse(data.serverNow) + elapsed * 1000).toISOString()) : '-'}</td>
                    <td className="num">{r.attempt?.lastSeq ?? '-'}</td>
                    <td className="num">{r.attempt && r.attempt.extendedMinutes > 0 ? `+${r.attempt.extendedMinutes} min` : '-'}</td>
                    <td className="nowrap">
                      {r.attempt ? <Link to={`/quizzes/${quizId}/attempts/${r.attempt.id}`}>Answers</Link> : null}
                      {canAct && canReopen(r) ? <> | <button type="button" className="btn btn-quiet" onClick={() => setDialog({ kind: 'reopen', row: r })}>Reopen</button></> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={data.page ?? 1} pageSize={data.pageSize ?? 100} total={data.total ?? rows.length} onPage={setPage} />

      {dialog?.kind === 'extend' ? (
        <ReasonDialog
          title="Give extra time"
          confirmLabel="Give extra time"
          onCancel={() => setDialog(null)}
          intro="The new deadline is added to the students' own deadline. They see it within a couple of minutes, or at their next answer."
          extra={
            <div className="form-grid">
              <fieldset className="check-list">
                <legend>Who gets it</legend>
                <label className="check"><input type="radio" name="scope" checked={scope === 'all'} onChange={() => setScope('all')} /><span>Everyone still working ({c.inProgress})</span></label>
                <label className="check"><input type="radio" name="scope" checked={scope === 'students'} disabled={runningSelected.length === 0} onChange={() => setScope('students')} /><span>Only the {runningSelected.length} student{runningSelected.length === 1 ? '' : 's'} I selected</span></label>
              </fieldset>
              <div className="field">
                <label htmlFor="minutes">Extra minutes (1 to 120)</label>
                <input id="minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </div>
            </div>
          }
          onConfirm={async (reason) => {
            const m = Number(minutes);
            if (!Number.isInteger(m) || m < 1 || m > 120) throw new UserError('Extra minutes must be a whole number from 1 to 120.');
            const body = scope === 'all' || runningSelected.length === 0 ? { scope: 'all', minutes: m, reason } : { scope: 'students', studentIds: runningSelected.map((r) => r.student?.id ?? ''), minutes: m, reason };
            const r = await tapi.extend(quizId, body);
            setNotice(`Extra time given to ${r.extended} student${r.extended === 1 ? '' : 's'}.${r.capped ? ` ${r.capped} already had the most allowed.` : ''}${r.expired ? ` ${r.expired} had already run out (use Reopen for them).` : ''}`);
            setDialog(null);
            setSelected(new Set());
            await refreshNow();
          }}
        />
      ) : null}

      {dialog?.kind === 'close' ? (
        <ReasonDialog
          title="Emergency close"
          danger
          confirmLabel="Close the quiz and submit everyone now"
          onCancel={() => setDialog(null)}
          intro={<p>This stops the quiz at once: nobody new can start, and every student who is working is submitted <strong>immediately</strong> with the answers saved so far. Use it for a fire alarm or a serious incident.</p>}
          onConfirm={async (reason) => {
            const r = await tapi.emergencyClose(quizId, reason);
            setNotice(`The quiz is closed. ${r.finalized} running attempt${r.finalized === 1 ? ' was' : 's were'} submitted.`);
            setDialog(null);
            await refreshNow();
          }}
        />
      ) : null}

      {dialog?.kind === 'reopen' ? (
        <ReasonDialog
          title={`Reopen ${dialog.row.student?.name ?? 'attempt'}`}
          confirmLabel="Reopen"
          onCancel={() => setDialog(null)}
          intro="For an accidental submit or a connection failure. The student's answers are kept and they continue with the time you give. Not possible once results are published."
          extra={
            <div className="field">
              <label htmlFor="reopen-minutes">Minutes to give (1 to 120)</label>
              <input id="reopen-minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </div>
          }
          onConfirm={async (reason) => {
            const m = Number(minutes);
            if (!Number.isInteger(m) || m < 1 || m > 120) throw new UserError('Minutes must be a whole number from 1 to 120.');
            const attemptId = dialog.row.attempt?.id;
            if (!attemptId) throw new UserError('This student has no attempt to reopen.');
            await tapi.reopen(quizId, attemptId, { minutes: m, reason });
            setNotice(`${dialog.row.student?.name ?? 'The student'} can continue. They will see it under "Resume exam".`);
            setDialog(null);
            await refreshNow();
          }}
        />
      ) : null}
    </Layout>
  );
}
