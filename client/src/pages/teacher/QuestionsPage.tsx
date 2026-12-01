import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link } from '../../app/router';
import type { AuthoringQuestion, Paged, SubjectItem } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Pager } from '../../components/Pager';
import { ToneBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';

const PAGE_SIZE = 20;
const snippet = (s: string) => (s.length > 140 ? `${s.slice(0, 140)}...` : s);

export function QuestionsPage() {
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [filters, setFilters] = useState({ subjectId: '', difficulty: '', type: '', status: 'active', q: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<AuthoringQuestion> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    tapi
      .mySubjects()
      .then((r) => !cancelled && setSubjects(r.items))
      .catch(() => undefined); // the filter just stays empty; the list itself reports problems
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setData(await tapi.questions({ ...filters, page, pageSize: PAGE_SIZE }));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [filters, page]);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const change = (patch: Partial<typeof filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  async function toggle(q: AuthoringQuestion) {
    setBusyId(q.id);
    setNotice(null);
    try {
      if (q.status === 'active') await tapi.archiveQuestion(q.id);
      else await tapi.restoreQuestion(q.id);
      setNotice(q.status === 'active' ? 'Question archived. Quizzes that already use it keep working; it cannot be added to new quizzes.' : 'Question restored.');
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Layout title="Question bank">
      <div className="page-head">
        <h1>Question bank</h1>
        <Link to="/questions/new" className="btn btn-primary">
          New question
        </Link>
      </div>
      <p className="muted">Only you can see the questions you write.</p>

      <form
        className="filters"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          change({ q: search.trim() });
        }}
      >
        <label>
          Subject
          <select value={filters.subjectId} onChange={(e) => change({ subjectId: e.target.value })}>
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} - {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select value={filters.type} onChange={(e) => change({ type: e.target.value })}>
            <option value="">Any</option>
            <option value="mcq">Multiple choice</option>
            <option value="true_false">True / false</option>
          </select>
        </label>
        <label>
          Difficulty
          <select value={filters.difficulty} onChange={(e) => change({ difficulty: e.target.value })}>
            <option value="">Any</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <label>
          Show
          <select value={filters.status} onChange={(e) => change({ status: e.target.value })}>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </label>
        <label className="grow">
          Search the question text
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100} />
        </label>
        <button type="submit" className="btn">
          Search
        </button>
      </form>

      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner label="Loading questions..." /> : null}
      {data && data.items.length === 0 ? <p className="muted">No questions match. Try different filters, or write a new question.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Your questions</caption>
            <thead>
              <tr>
                <th scope="col">Question</th>
                <th scope="col">Type</th>
                <th scope="col">Marks</th>
                <th scope="col">Difficulty</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((q) => (
                <tr key={q.id}>
                  <td className="cell-wide">
                    <Link to={`/questions/${q.id}`}>{snippet(q.text)}</Link>
                    {q.topic ? <div className="muted small">{q.topic}</div> : null}
                  </td>
                  <td>{q.type === 'mcq' ? 'Multiple choice' : 'True / false'}</td>
                  <td>{q.marks}</td>
                  <td>{q.difficulty}</td>
                  <td>{q.status === 'active' ? <ToneBadge tone="ok">Active</ToneBadge> : <ToneBadge tone="idle">Archived</ToneBadge>}</td>
                  <td>
                    <button type="button" className="btn btn-quiet" disabled={busyId === q.id} onClick={() => void toggle(q)}>
                      {q.status === 'active' ? 'Archive' : 'Restore'}
                    </button>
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
