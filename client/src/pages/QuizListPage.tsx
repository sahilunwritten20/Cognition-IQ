import { useCallback, useEffect, useState } from 'react';
import { api } from '../app/api';
import { messageOf } from '../app/errors';
import { Link } from '../app/router';
import { formatDateTime } from '../core/format';
import type { StudentQuiz } from '../core/types';
import { Layout } from '../components/Layout';
import { Alert, Spinner } from '../components/ui';

function QuizCard({ q }: { q: StudentQuiz }) {
  const resume = q.activeAttemptId !== null;
  return (
    <li className="card quiz-card">
      <div className="quiz-card-head">
        <h3>{q.title}</h3>
        {q.subject ? <span className="badge">{q.subject.name}</span> : null}
      </div>
      <dl className="facts">
        <div><dt>Opens</dt><dd>{formatDateTime(q.startAt)}</dd></div>
        <div><dt>Closes</dt><dd>{formatDateTime(q.endAt)}</dd></div>
        <div><dt>Time allowed</dt><dd>{q.durationMinutes ? `${q.durationMinutes} minutes` : 'Until it closes'}</dd></div>
        <div><dt>Questions</dt><dd>{q.questionCount} ({q.totalMarks} marks)</dd></div>
        <div><dt>Attempts left</dt><dd>{q.attemptsLeft} of {q.maxAttempts}</dd></div>
      </dl>
      {resume ? (
        <>
          <Alert kind="warn">You have an exam in progress. Resume it now: the timer keeps running.</Alert>
          <Link to={`/exam/${q.activeAttemptId}`} className="btn btn-primary">Resume exam</Link>
        </>
      ) : q.available ? (
        <Link to={`/quizzes/${q.id}`} className="btn btn-primary">View and start</Link>
      ) : (
        <p className="muted" role="status">{q.reasonText ?? 'Not available.'}</p>
      )}
    </li>
  );
}

export function QuizListPage() {
  const [items, setItems] = useState<StudentQuiz[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api.quizzes()).items);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void load();
    // A quiz can open while this page is on screen: refresh quietly while the tab is visible.
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [load]);

  const now = items?.filter((q) => q.activeAttemptId !== null || q.available) ?? [];
  const upcoming = items?.filter((q) => q.activeAttemptId === null && !q.available && q.reason === 'not_started') ?? [];
  const other = items?.filter((q) => q.activeAttemptId === null && !q.available && q.reason !== 'not_started') ?? [];

  return (
    <Layout title="My quizzes">
      <h1>My quizzes</h1>
      {error ? (
        <Alert>
          {error} <button type="button" className="btn btn-quiet" onClick={() => void load()}>Try again</button>
        </Alert>
      ) : null}
      {items === null && !error ? <Spinner label="Loading your quizzes..." /> : null}
      {items !== null && items.length === 0 ? <p className="muted">You have no quizzes at the moment.</p> : null}
      {now.length > 0 ? (
        <section aria-labelledby="h-now">
          <h2 id="h-now">Available now</h2>
          <ul className="card-list">{now.map((q) => <QuizCard key={q.id} q={q} />)}</ul>
        </section>
      ) : null}
      {upcoming.length > 0 ? (
        <section aria-labelledby="h-up">
          <h2 id="h-up">Coming up</h2>
          <ul className="card-list">{upcoming.map((q) => <QuizCard key={q.id} q={q} />)}</ul>
        </section>
      ) : null}
      {other.length > 0 ? (
        <section aria-labelledby="h-other">
          <h2 id="h-other">Earlier and unavailable</h2>
          <ul className="card-list">{other.map((q) => <QuizCard key={q.id} q={q} />)}</ul>
        </section>
      ) : null}
    </Layout>
  );
}
