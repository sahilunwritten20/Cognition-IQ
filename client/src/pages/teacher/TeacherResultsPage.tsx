import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { saveTextFile } from '../../app/download';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link } from '../../app/router';
import { formatDateTime } from '../../core/format';
import type { ResultStatus, ResultsResponse, Visibility } from '../../core/teacherTypes';
import type { Tone } from '../../core/monitorView';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { ReasonDialog } from '../../components/ReasonDialog';
import { ToneBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';
import { RegradeDialog } from './RegradeDialog';

type Dialog = 'publish' | 'unpublish' | 'regrade' | 'visibility' | null;
const STATUS: Record<ResultStatus, { text: string; tone: Tone }> = {
  not_started: { text: 'Did not start', tone: 'idle' },
  in_progress: { text: 'Still working', tone: 'work' },
  grading_pending: { text: 'Being marked', tone: 'warn' },
  submitted: { text: 'Submitted', tone: 'ok' },
  auto_submitted: { text: 'Auto-submitted', tone: 'warn' },
};
const VIS_TEXT: Record<Visibility, string> = { hidden: 'Nothing (hidden)', score_only: 'Score only', score_and_answers: 'Score and their answers' };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'results';

export function TeacherResultsPage({ quizId }: { quizId: string }) {
  const { user } = useAuth();
  const canAct = user?.role === 'TEACHER';
  const [data, setData] = useState<ResultsResponse | null>(null);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [visibility, setVisibility] = useState<Visibility>('hidden');

  const load = useCallback(async () => {
    try {
      const r = await tapi.results(quizId, { status, page, pageSize: 50 });
      setData(r);
      setVisibility(r.quiz.resultVisibility);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [quizId, status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(fn: () => Promise<string | void>) {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const msg = await fn();
      if (msg) setNotice(msg);
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <Layout title="Results">
        {error ? <Alert>{error}</Alert> : <Spinner label="Loading results..." />}
        <Link to={`/quizzes/${quizId}`}>Back to the quiz</Link>
      </Layout>
    );
  }
  const { quiz, summary } = data;
  const unfinished = summary.inProgress > 0 || summary.gradingPending > 0;

  return (
    <Layout title={`Results: ${quiz.title}`}>
      <p>
        <Link to={`/quizzes/${quizId}`}>Back to the quiz</Link> | <Link to={`/quizzes/${quizId}/monitor`}>Live monitor</Link>
      </p>
      <h1>{quiz.title}: results</h1>
      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}

      <div className="stats" aria-label="Summary">
        <div className="stat"><span className="stat-n">{summary.enrolled}</span><span>Enrolled</span></div>
        <div className="stat"><span className="stat-n">{summary.completed}</span><span>Have a result</span></div>
        <div className="stat"><span className="stat-n">{summary.notStarted}</span><span>Did not start</span></div>
        <div className={summary.inProgress > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{summary.inProgress}</span><span>Still working</span></div>
        <div className={summary.gradingPending > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{summary.gradingPending}</span><span>Being marked</span></div>
        <div className="stat"><span className="stat-n">{summary.average ?? '-'}</span><span>Average (of {quiz.totalMarks})</span></div>
        <div className="stat"><span className="stat-n">{summary.highest ?? '-'}</span><span>Highest</span></div>
        <div className="stat"><span className="stat-n">{summary.lowest ?? '-'}</span><span>Lowest</span></div>
        {quiz.passMarks !== null ? <div className="stat"><span className="stat-n">{summary.passed ?? '-'} / {summary.failed ?? '-'}</span><span>Passed / not passed</span></div> : null}
      </div>
      {unfinished ? <Alert kind="warn">Some attempts are not finished or not marked yet. {canAct ? 'You can close attempts that are past their deadline below.' : ''} Results can be released once everything is finished.</Alert> : null}

      <section className="card" aria-labelledby="h-publish">
        <h2 id="h-publish">Releasing results to students</h2>
        <p>
          Status: {quiz.resultsPublished ? <ToneBadge tone="ok">Released</ToneBadge> : <ToneBadge tone="idle">Not released</ToneBadge>}{' '}
          {quiz.resultsPublished ? <span className="muted">on {formatDateTime(quiz.resultsPublishedAt)}</span> : null}
        </p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="vis">What students will see</label>
            <select id="vis" value={visibility} disabled={!canAct || busy} onChange={(e) => setVisibility(e.target.value as Visibility)}>
              {(Object.keys(VIS_TEXT) as Visibility[]).map((v) => (
                <option key={v} value={v}>{VIS_TEXT[v]}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-actions">
          {canAct && visibility !== quiz.resultVisibility ? (
            <button type="button" className="btn" disabled={busy} onClick={() => (quiz.resultsPublished ? setDialog('visibility') : void act(async () => { await tapi.setVisibility(quizId, visibility); return 'Saved. Students still see nothing until you release the results.'; }))}>
              Save this choice
            </button>
          ) : null}
          {canAct && !quiz.resultsPublished ? <button type="button" className="btn btn-primary" disabled={busy || unfinished} onClick={() => setDialog('publish')}>Release results to students</button> : null}
          {canAct && quiz.resultsPublished ? <button type="button" className="btn" disabled={busy} onClick={() => setDialog('unpublish')}>Take results back</button> : null}
        </div>
        {!quiz.resultsPublished ? <p className="hint">Release is possible once the quiz is over and every attempt is finished and marked. Students then see exactly what is chosen above.</p> : null}
      </section>

      <div className="toolbar">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void act(async () => { saveTextFile(`results-${slug(quiz.title)}.csv`, await tapi.exportResults(quizId)); return 'The file was saved to your downloads. It can be opened in Excel.'; })}
        >
          Download as CSV (Excel)
        </button>
        {canAct ? <button type="button" className="btn" disabled={busy} onClick={() => void act(async () => { const r = await tapi.finalizeExpired(quizId); return `${r.finalized} attempt${r.finalized === 1 ? '' : 's'} closed after the deadline. ${r.stillRunning} still running.`; })}>Close attempts past their deadline</button> : null}
        {canAct ? <button type="button" className="btn" onClick={() => setDialog('regrade')}>Correct the marking</button> : null}
        <button type="button" className="btn btn-quiet" onClick={() => void load()}>Refresh</button>
      </div>

      <div className="filters">
        <label>
          Show
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Everyone</option>
            <option value="submitted">Submitted</option>
            <option value="auto_submitted">Auto-submitted</option>
            <option value="grading_pending">Being marked</option>
            <option value="in_progress">Still working</option>
            <option value="not_started">Did not start</option>
          </select>
        </label>
      </div>

      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">Results for every enrolled student</caption>
          <thead>
            <tr>
              <th scope="col">Roll</th><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Status</th>
              <th scope="col">Attempts</th><th scope="col">Score</th><th scope="col">%</th>{quiz.passMarks !== null ? <th scope="col">Result</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.items.map((r) => {
              const s = STATUS[r.status];
              return (
                <tr key={`${r.rollNo}-${r.student?.id ?? 'x'}`}>
                  <td>{r.rollNo}</td>
                  <td>{r.student?.name ?? '(missing)'}<div className="muted small">{r.student?.loginId}</div></td>
                  <td>{r.class?.code} {r.division?.name}</td>
                  <td><ToneBadge tone={s.tone}>{s.text}</ToneBadge></td>
                  <td className="num">{r.attemptsCount}{r.counted && r.attemptsCount > 1 ? ` (counted: ${r.counted.attemptNo})` : ''}</td>
                  <td className="num">{r.score === null ? '-' : `${r.score} / ${r.totalMarks}`}</td>
                  <td className="num">{r.percentage === null ? '-' : r.percentage}</td>
                  {quiz.passMarks !== null ? <td>{r.passed === null ? '-' : r.passed ? <ToneBadge tone="ok">Pass</ToneBadge> : <ToneBadge tone="bad">Not passed</ToneBadge>}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />

      {dialog === 'publish' ? (
        <Modal title="Release results to students" onClose={() => setDialog(null)}>
          <p>Students will see: <strong>{VIS_TEXT[quiz.resultVisibility]}</strong>. You can take the results back later, but anyone who has already looked has seen them.</p>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => setDialog(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => { setDialog(null); void act(async () => { await tapi.publishResults(quizId); return 'Results released. Students can now see them under "My results".'; }); }}>Release now</button>
          </div>
        </Modal>
      ) : null}
      {dialog === 'unpublish' ? (
        <ReasonDialog title="Take results back" intro="Students will no longer see their results." confirmLabel="Take results back" danger onCancel={() => setDialog(null)} onConfirm={async (reason) => { await tapi.unpublishResults(quizId, reason); setDialog(null); setNotice('The results are hidden from students again.'); await load(); }} />
      ) : null}
      {dialog === 'visibility' ? (
        <ReasonDialog title="Change what students see" intro="The results are already released: the change applies at once. Say why." confirmLabel="Change" onCancel={() => { setDialog(null); setVisibility(quiz.resultVisibility); }} onConfirm={async (reason) => { await tapi.setVisibility(quizId, visibility, reason); setDialog(null); setNotice('Saved.'); await load(); }} />
      ) : null}
      {dialog === 'regrade' ? <RegradeDialog quizId={quizId} published={quiz.resultsPublished} onClose={() => setDialog(null)} onDone={(m) => { setDialog(null); setNotice(m); void load(); }} /> : null}
    </Layout>
  );
}
