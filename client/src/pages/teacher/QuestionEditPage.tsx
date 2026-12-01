import { useEffect, useState, type FormEvent } from 'react';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { Link, navigate } from '../../app/router';
import { fieldErrors } from '../../core/fieldErrors';
import { ApiError } from '../../core/http';
import { blankOption, draftFromQuestion, newQuestionDraft, toCreateBody, toUpdateBody, validateQuestion, type QuestionDraft } from '../../core/questionForm';
import type { AuthoringQuestion, Difficulty, SubjectItem } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Alert, Field, Spinner } from '../../components/ui';

export function QuestionEditPage({ questionId }: { questionId: string | null }) {
  const editing = questionId !== null;
  const [subjects, setSubjects] = useState<SubjectItem[] | null>(null);
  const [original, setOriginal] = useState<AuthoringQuestion | null>(null);
  const [draft, setDraft] = useState<QuestionDraft | null>(editing ? null : newQuestionDraft(''));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const subs = (await tapi.mySubjects()).items;
        if (cancelled) return;
        setSubjects(subs);
        if (questionId) {
          const q = await tapi.question(questionId);
          if (cancelled) return;
          setOriginal(q);
          setDraft(draftFromQuestion(q));
        } else {
          setDraft(newQuestionDraft(subs.length === 1 ? (subs[0]?.id ?? '') : '')); // one subject: preselect it
        }
      } catch (e) {
        if (!cancelled) setLoadError(messageOf(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  const archived = original?.status === 'archived';
  const update = (patch: Partial<QuestionDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    const found = validateQuestion(draft);
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      if (original) {
        const body = toUpdateBody(draft, original);
        if (!body) {
          navigate('/questions');
          return;
        }
        await tapi.updateQuestion(original.id, body);
      } else {
        await tapi.createQuestion(toCreateBody(draft));
      }
      navigate('/questions');
    } catch (err) {
      const server = fieldErrors(err);
      if (Object.keys(server).length > 0) setErrors(server);
      setSaveError(err instanceof ApiError && err.status === 409 ? 'This question was changed somewhere else since you opened it. Go back to the list and open it again.' : messageOf(err));
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <Layout title="Question">
        <Alert>{loadError}</Alert>
        <Link to="/questions">Back to the question bank</Link>
      </Layout>
    );
  }
  if (!draft || !subjects) {
    return (
      <Layout title="Question">
        <Spinner />
      </Layout>
    );
  }

  const optionError = errors.options;
  return (
    <Layout title={editing ? 'Edit question' : 'New question'}>
      <p>
        <Link to="/questions">Back to the question bank</Link>
      </p>
      <h1>{editing ? 'Edit question' : 'New question'}</h1>
      {archived ? <Alert kind="info">This question is archived. Restore it from the list to edit it.</Alert> : null}
      {subjects.length === 0 ? <Alert kind="warn">You are not assigned to any subject yet. Ask the administrator to assign you before writing questions.</Alert> : null}

      <form onSubmit={(e) => void save(e)} noValidate className="card form-grid">
        <Field id="subject" label="Subject">
          <select id="subject" value={draft.subjectId} onChange={(e) => update({ subjectId: e.target.value })} disabled={editing || archived} aria-invalid={errors.subjectId ? true : undefined}>
            <option value="">Choose...</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} - {s.name}
              </option>
            ))}
          </select>
          {errors.subjectId ? <p className="field-error">{errors.subjectId}</p> : null}
        </Field>

        {!editing ? (
          <fieldset className="inline-choice">
            <legend>Type</legend>
            <label>
              <input type="radio" name="qtype" checked={draft.type === 'mcq'} onChange={() => update({ type: 'mcq' })} /> Multiple choice
            </label>
            <label>
              <input type="radio" name="qtype" checked={draft.type === 'true_false'} onChange={() => update({ type: 'true_false' })} /> True / false
            </label>
          </fieldset>
        ) : null}

        <Field id="text" label="Question">
          <textarea id="text" rows={4} value={draft.text} onChange={(e) => update({ text: e.target.value })} disabled={archived} maxLength={2000} aria-invalid={errors.text ? true : undefined} />
          {errors.text ? <p className="field-error">{errors.text}</p> : null}
        </Field>

        {draft.type === 'mcq' ? (
          <fieldset className="options-editor" disabled={archived}>
            <legend>Options (choose the correct one)</legend>
            {draft.options.map((o, i) => (
              <div className="option-row" key={o.key}>
                <input type="radio" name="correct" aria-label={`Option ${i + 1} is the correct answer`} checked={o.correct} onChange={() => update({ options: draft.options.map((x) => ({ ...x, correct: x.key === o.key })) })} />
                <input
                  type="text"
                  aria-label={`Option ${i + 1} text`}
                  value={o.text}
                  maxLength={500}
                  onChange={(e) => update({ options: draft.options.map((x) => (x.key === o.key ? { ...x, text: e.target.value } : x)) })}
                />
                <button type="button" className="btn btn-quiet" aria-label={`Remove option ${i + 1}`} disabled={draft.options.length <= 2} onClick={() => update({ options: draft.options.filter((x) => x.key !== o.key) })}>
                  Remove
                </button>
                {errors[`option.${i}`] ? <p className="field-error">{errors[`option.${i}`]}</p> : null}
              </div>
            ))}
            {draft.options.length < 6 ? (
              <button type="button" className="btn" onClick={() => update({ options: [...draft.options, blankOption()] })}>
                Add an option
              </button>
            ) : null}
            {optionError ? <p className="field-error">{optionError}</p> : null}
            <p className="hint">Leave unused rows empty. Students see the options in this order.</p>
          </fieldset>
        ) : (
          <fieldset className="inline-choice" disabled={archived}>
            <legend>Correct answer</legend>
            <label>
              <input type="radio" name="tf" checked={draft.tfCorrect} onChange={() => update({ tfCorrect: true })} /> True
            </label>
            <label>
              <input type="radio" name="tf" checked={!draft.tfCorrect} onChange={() => update({ tfCorrect: false })} /> False
            </label>
          </fieldset>
        )}

        <div className="grid-3">
          <Field id="marks" label="Marks">
            <input id="marks" inputMode="decimal" value={draft.marks} onChange={(e) => update({ marks: e.target.value })} disabled={archived} aria-invalid={errors.marks ? true : undefined} />
            {errors.marks ? <p className="field-error">{errors.marks}</p> : null}
          </Field>
          <Field id="difficulty" label="Difficulty">
            <select id="difficulty" value={draft.difficulty} onChange={(e) => update({ difficulty: e.target.value as Difficulty })} disabled={archived}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </Field>
          <Field id="topic" label="Topic (optional)">
            <input id="topic" value={draft.topic} onChange={(e) => update({ topic: e.target.value })} disabled={archived} maxLength={100} />
          </Field>
        </div>

        {saveError ? <Alert>{saveError}</Alert> : null}
        {Object.keys(errors).length > 0 && !saveError ? <Alert kind="warn">Please fix the highlighted problems.</Alert> : null}
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || archived}>
            {busy ? 'Saving...' : editing ? 'Save changes' : 'Create question'}
          </button>
          <Link to="/questions" className="btn">
            Cancel
          </Link>
        </div>
      </form>
    </Layout>
  );
}
