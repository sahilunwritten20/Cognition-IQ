import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link } from '../../app/router';
import { formatDateTime } from '../../core/format';
import type { Paged, Quiz } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Pager } from '../../components/Pager';
import { StateBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';

const PAGE_SIZE = 20;
const classesOf = (q: Quiz) => q.targets.map((t) => `${t.class?.code ?? '?'} ${t.division?.name ?? ''}`.trim()).join(', ');

export function TeacherQuizzesPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'TEACHER';
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<Quiz> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await tapi.quizzes({ status, page, pageSize: PAGE_SIZE }));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [status, page]);

  useEffect(() => {
    setData(null);
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(); // a quiz may go live while this page is open
    }, 30_000);
    return () => window.clearInterval(id);
  }, [load]);

  return (
    <Layout title={canWrite ? 'My quizzes' : 'Quizzes'}>
      <div className="page-head">
        <h1>{canWrite ? 'My quizzes' : 'Quizzes of your department'}</h1>
        {canWrite ? (
          <Link to="/quizzes/new" className="btn btn-primary">
            New quiz
          </Link>
        ) : null}
      </div>
      {!canWrite ? <Alert kind="info">You can watch live exams and read results. Changing a quiz is for the teacher who owns it.</Alert> : null}

      <div className="filters">
        <label>
          Show
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All quizzes</option>
            <option value="draft">Drafts</option>
            <option value="published">Published</option>
            <option value="paused">Paused</option>
            <option value="closed">Closed</option>
          </select>
        </label>
      </div>

      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner label="Loading quizzes..." /> : null}
      {data && data.items.length === 0 ? <p className="muted">{canWrite ? 'No quizzes here yet. Create one with "New quiz".' : 'No quizzes here.'}</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Quizzes</caption>
            <thead>
              <tr>
                <th scope="col">Quiz</th>
                <th scope="col">Classes</th>
                <th scope="col">Window</th>
                <th scope="col">Questions</th>
                <th scope="col">State</th>
                <th scope="col">
                  <span className="sr-only">Links</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((q) => (
                <tr key={q.id}>
                  <td className="cell-wide">
                    <Link to={`/quizzes/${q.id}`}>{q.title}</Link>
                    <div className="muted small">{q.subject?.name ?? ''}</div>
                  </td>
                  <td>{classesOf(q)}</td>
                  <td>
                    {formatDateTime(q.startAt)}
                    <div className="muted small">to {formatDateTime(q.endAt)}</div>
                  </td>
                  <td>
                    {q.questionCount} ({q.totalMarks} marks)
                  </td>
                  <td>
                    <StateBadge state={q.state} />
                  </td>
                  <td className="nowrap">
                    {q.status !== 'draft' ? (
                      <>
                        <Link to={`/quizzes/${q.id}/monitor`}>Monitor</Link> | <Link to={`/quizzes/${q.id}/results`}>Results</Link>
                      </>
                    ) : null}
                  </td>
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
