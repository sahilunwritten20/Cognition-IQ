import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link } from '../../app/router';
import { fieldErrors } from '../../core/fieldErrors';
import { DISPLAY_TZ, formatDateTime } from '../../core/format';
import { draftFromQuiz, publishProblems } from '../../core/quizForm';
import type { EligibleStudent, Paged, Quiz } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { ReasonDialog } from '../../components/ReasonDialog';
import { StateBadge, ToneBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';

type Dialog = 'pause' | 'close' | 'unpublish' | 'regenerate' | null;
const ACCESS: Record<string, string> = { scheduled: 'Anyone eligible can start during the window', code: 'Students need the access code', both: 'Window and access code' };
const VIS: Record<string, string> = { hidden: 'Hidden until released', score_only: 'Score only', score_and_answers: 'Score and answers' };

export function QuizManagePage({ quizId }: { quizId: string }) {
  const { user } = useAuth();
  const canWrite = user?.role === 'TEACHER';
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [freshCode, setFreshCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [students, setStudents] = useState<Paged<EligibleStudent> | null>(null);
  const [studentPage, setStudentPage] = useState(1);
  const [showStudents, setShowStudents] = useState(false);

  const load = useCallback(async () => {
    try {
      setQuiz(await tapi.quiz(quizId));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [quizId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!showStudents) return;
    let cancelled = false;
    tapi
      .eligible(quizId, { page: studentPage, pageSize: 50 })
      .then((r) => !cancelled && setStudents(r))
      .catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, [showStudents, studentPage, quizId]);

  /** Runs an action, shows its result, and reloads. A code returned by the server is shown ONCE and kept only in memory. */
  async function run(action: () => Promise<Quiz | unknown>) {
    setBusy(true);
    setError(null);
    setProblems([]);
    try {
      const r = await action();
      const code = (r as Quiz | undefined)?.accessCode;
      if (code) setFreshCode(code);
      await load();
    } catch (e) {
      const fe = fieldErrors(e);
      if (Object.keys(fe).length > 0) setProblems(Object.values(fe));
      else setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (error && !quiz) {
    return (
      <Layout title="Quiz">
        <Alert>{error}</Alert>
        <Link to="/">Back to my quizzes</Link>
      </Layout>
    );
  }
  if (!quiz) {
    return (
      <Layout title="Quiz">
        <Spinner />
      </Layout>
    );
  }

  const owner = canWrite && quiz.mine;
  const preflight = quiz.status === 'draft' ? publishProblems(draftFromQuiz(quiz, DISPLAY_TZ), quiz.totalMarks, Date.now(), DISPLAY_TZ) : [];
  const finish = (fn: () => Promise<unknown>) => async () => {
    await fn();
    setDialog(null);
    await load();
  };

  return (
    <Layout title={quiz.title}>
      <p>
        <Link to="/">Back to the quiz list</Link>
      </p>
      <div className="page-head">
        <h1>{quiz.title}</h1>
        <StateBadge state={quiz.state} />
      </div>
      {quiz.statusReason ? <p className="muted">Reason: {quiz.statusReason}</p> : null}
      {error ? <Alert>{error}</Alert> : null}
      {problems.length > 0 ? (
        <Alert>
          <strong>It cannot be published yet:</strong>
          <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </Alert>
      ) : null}

      {freshCode ? (
        <div className="code-box" role="status">
          <p className="small">Access code. <strong>Write it down or share it now: it is shown only this once.</strong></p>
          <p className="code" aria-label="Access code">{freshCode}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void navigator.clipboard?.writeText(freshCode).then(() => setCopied(true)).catch(() => undefined);
            }}
          >
            {copied ? 'Copied' : 'Copy code'}
          </button>
        </div>
      ) : quiz.requiresCode && quiz.hasCode ? (
        <Alert kind="info">An access code is set. It cannot be shown again{owner && quiz.status !== 'closed' ? '; create a new one if you need to give it out again.' : '.'}</Alert>
      ) : null}

      <div className="card">
        <dl className="facts">
          <div><dt>Subject</dt><dd>{quiz.subject?.name ?? '-'}</dd></div>
          <div><dt>Classes</dt><dd>{quiz.targets.map((t) => `${t.class?.code ?? '?'} ${t.division?.name ?? ''}`.trim()).join(', ') || '-'}</dd></div>
          <div><dt>Opens</dt><dd>{formatDateTime(quiz.startAt)}</dd></div>
          <div><dt>Closes</dt><dd>{formatDateTime(quiz.endAt)}</dd></div>
          <div><dt>Time allowed</dt><dd>{quiz.durationMinutes ? `${quiz.durationMinutes} minutes` : '-'}</dd></div>
          <div><dt>Questions</dt><dd>{quiz.questionCount} ({quiz.totalMarks} marks)</dd></div>
          <div><dt>Attempts</dt><dd>{quiz.maxAttempts}</dd></div>
          <div><dt>Access</dt><dd>{ACCESS[quiz.accessMode]}</dd></div>
          <div><dt>Pass marks</dt><dd>{quiz.passMarks ?? 'not set'}</dd></div>
          <div><dt>Results for students</dt><dd>{VIS[quiz.resultVisibility]} {quiz.resultsPublished ? <ToneBadge tone="ok">Released</ToneBadge> : null}</dd></div>
        </dl>
        {quiz.instructions ? <p className="prewrap">{quiz.instructions}</p> : null}
      </div>

      {quiz.status === 'draft' ? (
        <div className="card">
          <h2>Before students can see it</h2>
          {preflight.length === 0 ? <Alert kind="ok">Everything needed is in place.</Alert> : <ul className="checklist">{preflight.map((p) => <li key={p}>{p}</li>)}</ul>}
          {owner ? (
            <div className="form-actions">
              <Link to={`/quizzes/${quiz.id}/edit`} className="btn">
                Edit the quiz
              </Link>
              <button type="button" className="btn btn-primary" disabled={busy || preflight.length > 0} onClick={() => void run(() => tapi.publishQuiz(quiz.id))}>
                {busy ? 'Please wait...' : 'Publish'}
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="card">
          <h2>While it runs</h2>
          <div className="form-actions">
            <Link to={`/quizzes/${quiz.id}/monitor`} className="btn btn-primary">
              Live monitor
            </Link>
            <Link to={`/quizzes/${quiz.id}/results`} className="btn">
              Results
            </Link>
            {owner && quiz.status === 'published' ? <button type="button" className="btn" onClick={() => setDialog('pause')}>Pause new starts</button> : null}
            {owner && quiz.status === 'paused' ? <button type="button" className="btn" disabled={busy} onClick={() => void run(() => tapi.resumeQuiz(quiz.id))}>Resume</button> : null}
            {owner && (quiz.status === 'published' || quiz.status === 'paused') ? <button type="button" className="btn" onClick={() => setDialog('close')}>Close the quiz</button> : null}
            {owner && quiz.status === 'published' && quiz.requiresCode ? <button type="button" className="btn" onClick={() => setDialog('regenerate')}>New access code</button> : null}
            {owner && quiz.status !== 'closed' ? <button type="button" className="btn btn-quiet" onClick={() => setDialog('unpublish')}>Unpublish</button> : null}
          </div>
          {owner && quiz.status === 'published' ? <p className="hint">Pausing only stops NEW starts: students already working carry on. Unpublishing works only before any student has started.</p> : null}
        </div>
      )}

      <div className="card">
        <h2>Students who can take it</h2>
        {!showStudents ? (
          <button type="button" className="btn" onClick={() => setShowStudents(true)}>
            Show the list
          </button>
        ) : !students ? (
          <Spinner />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">Eligible students</caption>
                <thead><tr><th scope="col">Roll no.</th><th scope="col">Name</th><th scope="col">Login ID</th><th scope="col">Account</th></tr></thead>
                <tbody>
                  {students.items.map((s) => (
                    <tr key={`${s.rollNo}-${s.student?.id ?? 'x'}`}>
                      <td>{s.rollNo}</td>
                      <td>{s.student?.name ?? '(missing)'}</td>
                      <td>{s.student?.loginId ?? '-'}</td>
                      <td>{s.eligible ? <ToneBadge tone="ok">Active</ToneBadge> : <ToneBadge tone="bad">{s.accountStatus}</ToneBadge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={students.page} pageSize={students.pageSize} total={students.total} onPage={setStudentPage} />
            {students.items.some((s) => !s.eligible) ? <p className="hint">Students whose account is not active (for example pending approval) cannot start the quiz.</p> : null}
          </>
        )}
      </div>

      {dialog === 'pause' ? (
        <ReasonDialog title="Pause new starts" intro="Students already working are not affected. Nobody new can start until you resume." confirmLabel="Pause" onCancel={() => setDialog(null)} onConfirm={(reason) => finish(() => tapi.pauseQuiz(quiz.id, reason))()} />
      ) : null}
      {dialog === 'close' ? (
        <ReasonDialog title="Close the quiz" intro="No new starts. Students who are working keep their time; their attempts end at their own deadline. To stop everyone right now, use the live monitor's emergency close." confirmLabel="Close the quiz" danger onCancel={() => setDialog(null)} onConfirm={(reason) => finish(() => tapi.closeQuiz(quiz.id, reason))()} />
      ) : null}
      {dialog === 'unpublish' ? (
        <ReasonDialog title="Unpublish" intro="The quiz goes back to a draft you can edit. This is only possible before any student has started." confirmLabel="Unpublish" danger onCancel={() => setDialog(null)} onConfirm={(reason) => finish(() => tapi.unpublishQuiz(quiz.id, reason))()} />
      ) : null}
      {dialog === 'regenerate' ? (
        <Modal title="Create a new access code" onClose={() => setDialog(null)}>
          <p>The old code stops working at once. The new code is shown only once.</p>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setDialog(null);
                setCopied(false);
                void run(() => tapi.regenerateCode(quiz.id));
              }}
            >
              Create new code
            </button>
          </div>
        </Modal>
      ) : null}
    </Layout>
  );
}
