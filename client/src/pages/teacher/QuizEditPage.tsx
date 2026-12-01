import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link, navigate } from '../../app/router';
import { fieldErrors } from '../../core/fieldErrors';
import { DISPLAY_TZ } from '../../core/format';
import { ApiError } from '../../core/http';
import { draftFromQuiz, emptyQuizDraft, publishProblems, toCreateBody, toUpdateBody, totalMarks, validateQuizDraft, type QuizDraft } from '../../core/quizForm';
import type { AccessMode, Assignment, AuthoringQuestion, Paged, Quiz, Ref, Visibility } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Pager } from '../../components/Pager';
import { Alert, Field, Spinner } from '../../components/ui';

const snippet = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n)}...` : s);

export function QuizEditPage({ quizId }: { quizId: string | null }) {
  const editing = quizId !== null;
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [original, setOriginal] = useState<Quiz | null>(null);
  const [draft, setDraft] = useState<QuizDraft>(emptyQuizDraft());
  const [bank, setBank] = useState<Map<string, AuthoringQuestion | null>>(new Map()); // null = the question could not be loaded (archived or removed)
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [pick, setPick] = useState<Paged<AuthoringQuestion> | null>(null);
  const [pickPage, setPickPage] = useState(1);
  const [pickInput, setPickInput] = useState('');
  const [pickQuery, setPickQuery] = useState('');
  const [pickError, setPickError] = useState<string | null>(null);

  // ---------------------------------------------------------------- load assignments (and the quiz when editing)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const a = (await tapi.assignments()).items;
        if (cancelled) return;
        setAssignments(a);
        if (quizId) {
          const q = await tapi.quiz(quizId);
          if (cancelled) return;
          setOriginal(q);
          setDraft(draftFromQuiz(q, DISPLAY_TZ));
          const ids = q.items.map((i) => i.questionId);
          for (let i = 0; i < ids.length; i += 8) {
            const chunk = ids.slice(i, i + 8);
            const got = await Promise.allSettled(chunk.map((id) => tapi.question(id)));
            if (cancelled) return;
            setBank((prev) => {
              const next = new Map(prev);
              got.forEach((g, k) => next.set(chunk[k] as string, g.status === 'fulfilled' ? g.value : null));
              return next;
            });
          }
        }
      } catch (e) {
        if (!cancelled) setLoadError(messageOf(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  // ---------------------------------------------------------------- the question picker follows the chosen subject
  useEffect(() => {
    if (!draft.subjectId) {
      setPick(null);
      return;
    }
    let cancelled = false;
    tapi
      .questions({ subjectId: draft.subjectId, status: 'active', q: pickQuery, page: pickPage, pageSize: 10 })
      .then((r) => {
        if (cancelled) return;
        setPick(r);
        setPickError(null);
        setBank((prev) => {
          const next = new Map(prev);
          r.items.forEach((x) => next.set(x.id, x));
          return next;
        });
      })
      .catch((e: unknown) => !cancelled && setPickError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, [draft.subjectId, pickQuery, pickPage]);

  const subjects = useMemo<Ref[]>(() => {
    const m = new Map<string, Ref>();
    for (const a of assignments ?? []) if (a.subject && !m.has(a.subject.id)) m.set(a.subject.id, a.subject);
    return [...m.values()];
  }, [assignments]);

  const targetOptions = useMemo(
    () =>
      (assignments ?? []).flatMap((a) => (a.subject?.id === draft.subjectId && a.class && a.division ? [{ classId: a.class.id, divisionId: a.division.id, label: `${a.class.code} - ${a.class.name}, division ${a.division.name}` }] : [])),
    [assignments, draft.subjectId],
  );

  const bankMarks = useMemo(() => {
    const m = new Map<string, { marks: number }>();
    bank.forEach((q, id) => q && m.set(id, { marks: q.marks }));
    return m;
  }, [bank]);
  const total = totalMarks(draft, bankMarks);
  const todo = publishProblems(draft, total, Date.now(), DISPLAY_TZ);
  const update = (patch: Partial<QuizDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const hasTarget = (classId: string, divisionId: string) => draft.targets.some((t) => t.classId === classId && t.divisionId === divisionId);

  const addQuestion = (id: string) => setDraft((d) => (d.items.some((i) => i.questionId === id) ? d : { ...d, items: [...d.items, { questionId: id, marks: '' }] }));
  const removeQuestion = (id: string) => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.questionId !== id) }));
  const move = (index: number, by: -1 | 1) =>
    setDraft((d) => {
      const j = index + by;
      if (j < 0 || j >= d.items.length) return d;
      const items = [...d.items];
      [items[index], items[j]] = [items[j] as (typeof items)[number], items[index] as (typeof items)[number]];
      return { ...d, items };
    });

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validateQuizDraft(draft, DISPLAY_TZ);
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      if (original) {
        const body = toUpdateBody(draft, original, DISPLAY_TZ);
        if (body) await tapi.updateQuiz(original.id, body);
        navigate(`/quizzes/${original.id}`);
      } else {
        const created = await tapi.createQuiz(toCreateBody(draft, DISPLAY_TZ));
        navigate(`/quizzes/${created.id}`);
      }
    } catch (err) {
      const server = fieldErrors(err);
      if (Object.keys(server).length > 0) setErrors(server);
      setSaveError(err instanceof ApiError && err.status === 409 ? 'This quiz was changed somewhere else since you opened it, or it can no longer be edited. Open it again from the quiz page.' : messageOf(err));
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <Layout title="Quiz">
        <Alert>{loadError}</Alert>
        <Link to="/">Back to my quizzes</Link>
      </Layout>
    );
  }
  if (!assignments || (editing && !original)) {
    return (
      <Layout title="Quiz">
        <Spinner />
      </Layout>
    );
  }
  if (original && original.status !== 'draft') {
    return (
      <Layout title="Quiz">
        <Alert kind="info">Only a draft can be edited. Unpublish the quiz first (possible only before any student has started).</Alert>
        <Link to={`/quizzes/${original.id}`}>Back to the quiz</Link>
      </Layout>
    );
  }

  return (
    <Layout title={editing ? 'Edit quiz' : 'New quiz'}>
      <p>
        <Link to={editing ? `/quizzes/${quizId}` : '/'}>Cancel</Link>
      </p>
      <h1>{editing ? 'Edit quiz' : 'New quiz'}</h1>
      {assignments.length === 0 ? <Alert kind="warn">You are not assigned to any class and subject yet. Ask the administrator to assign you before creating a quiz.</Alert> : null}

      <form onSubmit={(e) => void save(e)} noValidate>
        <section className="card form-grid" aria-labelledby="s-basics">
          <h2 id="s-basics">1. The basics</h2>
          <Field id="title" label="Title">
            <input id="title" value={draft.title} onChange={(e) => update({ title: e.target.value })} maxLength={200} aria-invalid={errors.title ? true : undefined} />
            {errors.title ? <p className="field-error">{errors.title}</p> : null}
          </Field>
          <Field id="subject" label="Subject" hint={editing ? 'The subject of a quiz cannot be changed.' : undefined}>
            <select id="subject" value={draft.subjectId} disabled={editing} onChange={(e) => update({ subjectId: e.target.value, targets: [], items: [] })} aria-invalid={errors.subjectId ? true : undefined}>
              <option value="">Choose...</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
            {errors.subjectId ? <p className="field-error">{errors.subjectId}</p> : null}
          </Field>
          <Field id="instructions" label="Instructions for students (optional)">
            <textarea id="instructions" rows={3} value={draft.instructions} onChange={(e) => update({ instructions: e.target.value })} maxLength={5000} />
          </Field>
        </section>

        <section className="card" aria-labelledby="s-who">
          <h2 id="s-who">2. Who takes it</h2>
          {!draft.subjectId ? <p className="muted">Choose a subject first.</p> : (
            <fieldset className="check-list">
              <legend>Classes and divisions you teach this subject to</legend>
              {targetOptions.map((t) => (
                <label key={`${t.classId}:${t.divisionId}`} className="check">
                  <input
                    type="checkbox"
                    checked={hasTarget(t.classId, t.divisionId)}
                    onChange={(e) => update({ targets: e.target.checked ? [...draft.targets, { classId: t.classId, divisionId: t.divisionId }] : draft.targets.filter((x) => !(x.classId === t.classId && x.divisionId === t.divisionId)) })}
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </fieldset>
          )}
          {errors.targets ? <p className="field-error">{errors.targets}</p> : null}
        </section>

        <section className="card" aria-labelledby="s-questions">
          <h2 id="s-questions">3. Questions</h2>
          {!draft.subjectId ? <p className="muted">Choose a subject first.</p> : (
            <>
              <h3>In this quiz ({draft.items.length}, {total} marks)</h3>
              {draft.items.length === 0 ? <p className="muted">No questions yet. Add some from the list below.</p> : (
                <ol className="picked">
                  {draft.items.map((it, i) => {
                    const q = bank.get(it.questionId);
                    return (
                      <li key={it.questionId}>
                        <span className="picked-text">{q === undefined ? 'Loading...' : q === null ? 'This question is no longer available. Remove it.' : snippet(q.text)}</span>
                        <label className="picked-marks">
                          Marks
                          <input inputMode="decimal" value={it.marks} placeholder={q ? String(q.marks) : ''} aria-label={`Marks for question ${i + 1}`} onChange={(e) => update({ items: draft.items.map((x) => (x.questionId === it.questionId ? { ...x, marks: e.target.value } : x)) })} />
                        </label>
                        <button type="button" className="btn btn-quiet" aria-label={`Move question ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>Up</button>
                        <button type="button" className="btn btn-quiet" aria-label={`Move question ${i + 1} down`} disabled={i === draft.items.length - 1} onClick={() => move(i, 1)}>Down</button>
                        <button type="button" className="btn btn-quiet" aria-label={`Remove question ${i + 1}`} onClick={() => removeQuestion(it.questionId)}>Remove</button>
                        {errors[`items.${i}`] ? <p className="field-error">{errors[`items.${i}`]}</p> : null}
                      </li>
                    );
                  })}
                </ol>
              )}
              {errors.items ? <p className="field-error">{errors.items}</p> : null}

              <h3>Add from your question bank</h3>
              <div className="filters">
                <label className="grow">
                  Search
                  <input type="search" value={pickInput} maxLength={100} onChange={(e) => setPickInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setPickQuery(pickInput.trim()); setPickPage(1); } }} />
                </label>
                <button type="button" className="btn" onClick={() => { setPickQuery(pickInput.trim()); setPickPage(1); }}>Search</button>
                <Link to="/questions/new" className="btn btn-quiet">Write a new question</Link>
              </div>
              {pickError ? <Alert>{pickError}</Alert> : null}
              {!pick && !pickError ? <Spinner label="Loading questions..." /> : null}
              {pick && pick.items.length === 0 ? <p className="muted">No active questions for this subject{pickQuery ? ' match your search' : ' yet'}.</p> : null}
              {pick && pick.items.length > 0 ? (
                <ul className="pick-list">
                  {pick.items.map((q) => {
                    const added = draft.items.some((i) => i.questionId === q.id);
                    return (
                      <li key={q.id}>
                        <span className="picked-text">{snippet(q.text)} <span className="muted small">({q.marks} {q.marks === 1 ? 'mark' : 'marks'}, {q.difficulty})</span></span>
                        <button type="button" className={added ? 'btn btn-quiet' : 'btn'} aria-pressed={added} onClick={() => (added ? removeQuestion(q.id) : addQuestion(q.id))}>
                          {added ? 'Added (remove)' : 'Add'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {pick ? <Pager page={pick.page} pageSize={pick.pageSize} total={pick.total} onPage={setPickPage} /> : null}
            </>
          )}
        </section>

        <section className="card form-grid" aria-labelledby="s-when">
          <h2 id="s-when">4. When</h2>
          <p className="hint">Times are in {DISPLAY_TZ} (the college time zone), whatever your computer is set to.</p>
          <div className="grid-3">
            <Field id="startAt" label="Opens">
              <input id="startAt" type="datetime-local" value={draft.startAt} onChange={(e) => update({ startAt: e.target.value })} aria-invalid={errors.startAt ? true : undefined} />
              {errors.startAt ? <p className="field-error">{errors.startAt}</p> : null}
            </Field>
            <Field id="endAt" label="Closes">
              <input id="endAt" type="datetime-local" value={draft.endAt} onChange={(e) => update({ endAt: e.target.value })} aria-invalid={errors.endAt ? true : undefined} />
              {errors.endAt ? <p className="field-error">{errors.endAt}</p> : null}
            </Field>
            <Field id="duration" label="Time allowed (minutes)" hint="Each student's own timer.">
              <input id="duration" inputMode="numeric" value={draft.durationMinutes} onChange={(e) => update({ durationMinutes: e.target.value })} aria-invalid={errors.durationMinutes ? true : undefined} />
              {errors.durationMinutes ? <p className="field-error">{errors.durationMinutes}</p> : null}
            </Field>
          </div>
        </section>

        <section className="card form-grid" aria-labelledby="s-rules">
          <h2 id="s-rules">5. Rules</h2>
          <div className="grid-3">
            <Field id="attempts" label="Attempts allowed">
              <select id="attempts" value={draft.maxAttempts} onChange={(e) => update({ maxAttempts: e.target.value })}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={String(n)}>{n}</option>
                ))}
              </select>
              {errors.maxAttempts ? <p className="field-error">{errors.maxAttempts}</p> : null}
            </Field>
            <Field id="pass" label="Pass marks (optional)">
              <input id="pass" inputMode="decimal" value={draft.passMarks} onChange={(e) => update({ passMarks: e.target.value })} aria-invalid={errors.passMarks ? true : undefined} />
              {errors.passMarks ? <p className="field-error">{errors.passMarks}</p> : null}
            </Field>
            <Field id="visibility" label="What students see afterwards" hint="You release results yourself, later.">
              <select id="visibility" value={draft.resultVisibility} onChange={(e) => update({ resultVisibility: e.target.value as Visibility })}>
                <option value="hidden">Nothing until I release them</option>
                <option value="score_only">Score only</option>
                <option value="score_and_answers">Score and their answers</option>
              </select>
            </Field>
          </div>
          <fieldset className="check-list">
            <legend>How students get in</legend>
            {([['scheduled', 'Anyone eligible, during the window'], ['code', 'Only with an access code'], ['both', 'During the window and with an access code']] as Array<[AccessMode, string]>).map(([v, label]) => (
              <label key={v} className="check">
                <input type="radio" name="access" checked={draft.accessMode === v} onChange={() => update({ accessMode: v })} />
                <span>{label}</span>
              </label>
            ))}
            <p className="hint">If a code is used it is created when you publish and shown to you once.</p>
          </fieldset>
        </section>

        <section className="card" aria-labelledby="s-ready">
          <h2 id="s-ready">Before you can publish</h2>
          {todo.length === 0 ? <Alert kind="ok">Everything needed to publish is in place.</Alert> : <ul className="checklist">{todo.map((p) => <li key={p}>{p}</li>)}</ul>}
          <p className="muted">You can save a draft now and finish later.</p>
        </section>

        {saveError ? <Alert>{saveError}</Alert> : null}
        {Object.keys(errors).length > 0 && !saveError ? <Alert kind="warn">Please fix the highlighted problems.</Alert> : null}
        <div className="form-actions sticky-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving...' : 'Save draft'}
          </button>
          <span className="muted">{draft.items.length} questions, {total} marks</span>
        </div>
      </form>
    </Layout>
  );
}
