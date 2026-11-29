import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../app/api';
import { putBootstrap } from '../app/bootstrap';
import { messageOf } from '../app/errors';
import { Link, navigate } from '../app/router';
import { ApiError } from '../core/http';
import { formatDateTime } from '../core/format';
import type { StudentQuiz } from '../core/types';
import { Layout } from '../components/Layout';
import { Alert, Field, Spinner } from '../components/ui';

export function QuizStartPage({ quizId }: { quizId: string }) {
  const [quiz, setQuiz] = useState<StudentQuiz | null | undefined>(undefined); // undefined = loading, null = not found
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .quizzes()
      .then((r) => {
        if (cancelled) return;
        const found = r.items.find((q) => q.id === quizId) ?? null;
        if (found?.activeAttemptId) navigate(`/exam/${found.activeAttemptId}`, { replace: true }); // already running: just resume it
        else setQuiz(found);
      })
      .catch((e: unknown) => !cancelled && setLoadError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  async function start(e: FormEvent) {
    e.preventDefault();
    if (!quiz || busy) return;
    setBusy(true);
    setError(null);
    try {
      const live = await api.start(quiz.id, quiz.requiresCode ? code.trim() : undefined);
      putBootstrap(live);
      navigate(`/exam/${live.attempt.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'QUIZ_UNAVAILABLE' ? err.message : messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Layout title={quiz ? quiz.title : 'Quiz'}>
      <p><Link to="/">Back to my quizzes</Link></p>
      {loadError ? <Alert>{loadError}</Alert> : null}
      {quiz === undefined && !loadError ? <Spinner /> : null}
      {quiz === null ? <Alert kind="info">This quiz was not found. It may not be meant for your class.</Alert> : null}
      {quiz ? (
        <div className="card">
          <h1>{quiz.title}</h1>
          <dl className="facts">
            <div><dt>Time allowed</dt><dd>{quiz.durationMinutes ? `${quiz.durationMinutes} minutes` : 'Until the quiz closes'}</dd></div>
            <div><dt>Questions</dt><dd>{quiz.questionCount}</dd></div>
            <div><dt>Total marks</dt><dd>{quiz.totalMarks}</dd></div>
            <div><dt>Closes</dt><dd>{formatDateTime(quiz.endAt)}</dd></div>
          </dl>
          {quiz.instructions ? (
            <>
              <h2>Instructions</h2>
              <p className="prewrap">{quiz.instructions}</p>
            </>
          ) : null}
          <ul className="rules">
            <li>The timer starts the moment you press Start and cannot be paused.</li>
            <li>Your answers are saved automatically. If your connection drops, keep working: they are kept on this device and sent when it returns.</li>
            <li>If the page closes or refreshes, sign in and choose Resume: your time keeps running.</li>
            <li>When the time ends, your saved answers are submitted for you.</li>
          </ul>
          {!quiz.available ? (
            <Alert kind="info">{quiz.reasonText ?? 'This quiz is not available right now.'}</Alert>
          ) : (
            <form onSubmit={(e) => void start(e)} noValidate>
              {quiz.requiresCode ? (
                <Field id="code" label="Access code" hint="Your teacher will tell you the code.">
                  <input id="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} required />
                </Field>
              ) : null}
              <label className="check">
                <input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} />
                <span>I have read the instructions and I am ready to begin.</span>
              </label>
              {error ? <Alert>{error}</Alert> : null}
              <button type="submit" className="btn btn-primary" disabled={busy || !ready || (quiz.requiresCode && code.trim().length === 0)}>
                {busy ? 'Starting...' : 'Start exam'}
              </button>
            </form>
          )}
        </div>
      ) : null}
    </Layout>
  );
}
