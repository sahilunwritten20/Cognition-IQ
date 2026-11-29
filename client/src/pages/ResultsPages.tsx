import { useEffect, useState } from 'react';
import { api } from '../app/api';
import { messageOf } from '../app/errors';
import { Link } from '../app/router';
import { ApiError } from '../core/http';
import { formatDateTime, formatMarks } from '../core/format';
import type { ResultDetail, ResultListItem } from '../core/types';
import { Layout } from '../components/Layout';
import { Alert, Spinner } from '../components/ui';

const passLabel = (p: boolean | null) => (p === null ? null : p ? <span className="badge badge-ok">Passed</span> : <span className="badge badge-bad">Not passed</span>);

export function ResultsListPage() {
  const [items, setItems] = useState<ResultListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api
      .results()
      .then((r) => !cancelled && setItems(r.items))
      .catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <Layout title="My results">
      <h1>My results</h1>
      <p className="muted">Results appear here when your teacher releases them.</p>
      {error ? <Alert>{error}</Alert> : null}
      {items === null && !error ? <Spinner /> : null}
      {items !== null && items.length === 0 ? <p className="muted">No results have been released yet.</p> : null}
      <ul className="card-list">
        {items?.map((r) => (
          <li key={r.quizId} className="card">
            <div className="quiz-card-head">
              <h3>{r.title}</h3>
              {r.subject ? <span className="badge">{r.subject.name}</span> : null}
            </div>
            <p className="score">
              {formatMarks(r.score)} <span className="muted">out of {formatMarks(r.totalMarks)}</span> ({formatMarks(r.percentage)}%) {passLabel(r.passed)}
            </p>
            <p className="muted">Released {formatDateTime(r.releasedAt)}</p>
            <Link to={`/results/${r.quizId}`} className="btn">{r.visibility === 'score_and_answers' ? 'See my answers' : 'Details'}</Link>
          </li>
        ))}
      </ul>
    </Layout>
  );
}

export function ResultDetailPage({ quizId }: { quizId: string }) {
  const [data, setData] = useState<ResultDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notReleased, setNotReleased] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api
      .result(quizId)
      .then((r) => !cancelled && setData(r))
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && (e.code === 'RESULT_NOT_RELEASED' || e.code === 'RESULT_NOT_READY')) setNotReleased(true);
        setError(messageOf(e));
      });
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  const title = data ? data.quiz.title : 'Result';
  return (
    <Layout title={title}>
      <p><Link to="/results">Back to my results</Link></p>
      {error ? <Alert kind={notReleased ? 'info' : 'error'}>{error}</Alert> : null}
      {!data && !error ? <Spinner /> : null}
      {data ? (
        <>
          <h1>{data.quiz.title}</h1>
          <div className="card">
            <p className="score score-big">
              {formatMarks(data.result.score)} <span className="muted">out of {formatMarks(data.result.totalMarks)}</span>
            </p>
            <p>{formatMarks(data.result.percentage)}% {passLabel(data.result.passed)}</p>
            {data.result.status === 'auto_submitted' ? <p className="muted">This attempt was submitted automatically when time ended.</p> : null}
            {data.attempts.length > 1 ? (
              <>
                <h2>Your attempts</h2>
                <ul>
                  {data.attempts.map((a) => (
                    <li key={a.attemptNo}>Attempt {a.attemptNo}: {a.score === null ? 'not marked yet' : formatMarks(a.score)}{a.attemptNo === data.result.attemptNo ? ' (counted)' : ''}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
          {data.review ? (
            <section aria-labelledby="h-review">
              <h2 id="h-review">Your answers</h2>
              <ol className="review">
                {data.review.map((q) => (
                  <li key={q.questionId} className="card">
                    <p className="prewrap q-text">{q.text}</p>
                    <ul className="review-options">
                      {q.options.map((o) => {
                        const chosen = o.optionId === q.selectedOptionId;
                        const correct = o.optionId === q.correctOptionId;
                        return (
                          <li key={o.optionId} className={correct ? 'opt-correct' : chosen ? 'opt-wrong' : ''}>
                            <span>{o.text}</span>
                            {chosen ? <span className="tag">Your answer</span> : null}
                            {correct ? <span className="tag tag-ok">Correct answer</span> : null}
                          </li>
                        );
                      })}
                    </ul>
                    <p className="muted">
                      {q.selectedOptionId === null ? 'Not answered. ' : q.isCorrect ? 'Correct. ' : 'Incorrect. '}
                      {formatMarks(q.awarded)} of {formatMarks(q.marks)} marks
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          <p className="muted">Released {formatDateTime(data.releasedAt)}</p>
        </>
      ) : null}
    </Layout>
  );
}
