import { useEffect, useState } from 'react';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link } from '../../app/router';
import { formatDateTime, formatMarks } from '../../core/format';
import type { AttemptDetail } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Alert, Spinner } from '../../components/ui';

export function AttemptDetailPage({ quizId, attemptId }: { quizId: string; attemptId: string }) {
  const [data, setData] = useState<AttemptDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    tapi
      .attempt(quizId, attemptId)
      .then((r) => !cancelled && setData(r))
      .catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, [quizId, attemptId]);

  return (
    <Layout title="Attempt">
      <p>
        <Link to={`/quizzes/${quizId}/monitor`}>Back to the live monitor</Link> | <Link to={`/quizzes/${quizId}/results`}>Results</Link>
      </p>
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner /> : null}
      {data ? (
        <>
          <h1>{data.attempt.student?.name ?? 'Student'}: attempt {data.attempt.attemptNo}</h1>
          <div className="card">
            <dl className="facts">
              <div><dt>Login ID</dt><dd>{data.attempt.student?.loginId ?? '-'}</dd></div>
              <div><dt>Status</dt><dd>{data.attempt.status.replace('_', ' ')}</dd></div>
              <div><dt>Started</dt><dd>{formatDateTime(data.attempt.startedAt)}</dd></div>
              <div><dt>Submitted</dt><dd>{formatDateTime(data.attempt.submittedAt)}</dd></div>
              <div><dt>Score</dt><dd>{data.grading.score === null ? 'not marked yet' : `${formatMarks(data.grading.score)} / ${formatMarks(data.grading.totalMarks ?? 0)}`}</dd></div>
              <div><dt>Marking revision</dt><dd>{data.grading.revision}</dd></div>
            </dl>
            {data.grading.history.length > 0 ? (
              <>
                <h2>Earlier grades</h2>
                <ul>{data.grading.history.map((h) => <li key={h.revision}>Revision {h.revision}: {formatMarks(h.score)} / {formatMarks(h.totalMarks)} ({formatDateTime(h.gradedAt)})</li>)}</ul>
              </>
            ) : null}
          </div>
          <ol className="review">
            {data.questions.map((q) => (
              <li key={q.questionId} className="card">
                <p className="q-text prewrap">{q.text}</p>
                <ul className="review-options">
                  {q.options.map((o) => {
                    const chosen = o.optionId === q.selectedOptionId;
                    const correct = o.optionId === q.correctOptionId;
                    return (
                      <li key={o.optionId} className={correct ? 'opt-correct' : chosen ? 'opt-wrong' : ''}>
                        <span>{o.text}</span>
                        {chosen ? <span className="tag">Student&apos;s answer</span> : null}
                        {correct ? <span className="tag tag-ok">Correct</span> : null}
                      </li>
                    );
                  })}
                </ul>
                <p className="muted">
                  {q.selectedOptionId === null ? 'Not answered. ' : q.correct ? 'Correct. ' : 'Incorrect. '}
                  {q.awarded === null ? '' : `${formatMarks(q.awarded)} of ${formatMarks(q.marks)} marks`}
                  {q.adjusted ? ' (adjusted by a correction)' : ''}
                </p>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Layout>
  );
}
