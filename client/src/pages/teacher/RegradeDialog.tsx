import { useEffect, useState, type FormEvent } from 'react';
import { messageOf } from '../../app/errors';
import { tapi } from '../../app/teacherApi';
import { fieldErrors } from '../../core/fieldErrors';
import { buildRegrade, type RegradeChoice } from '../../core/regrade';
import type { AuthoringQuestion } from '../../core/teacherTypes';
import { Modal } from '../../components/Modal';
import { Alert, Field, Spinner } from '../../components/ui';

const snippet = (s: string) => (s.length > 120 ? `${s.slice(0, 120)}...` : s);

/** Corrects the answer key or awards a faulty question to everyone (Runbook B). The original grades are kept as history. */
export function RegradeDialog({ quizId, published, onClose, onDone }: { quizId: string; published: boolean; onClose: () => void; onDone: (message: string) => void }) {
  const [questions, setQuestions] = useState<AuthoringQuestion[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, RegradeChoice>>({});
  const [reason, setReason] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [skipped, setSkipped] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const quiz = await tapi.quiz(quizId);
        const ids = quiz.items.map((i) => i.questionId);
        const out: AuthoringQuestion[] = [];
        for (let i = 0; i < ids.length; i += 8) {
          const got = await Promise.allSettled(ids.slice(i, i + 8).map((id) => tapi.question(id)));
          got.forEach((g) => g.status === 'fulfilled' && out.push(g.value));
          if (cancelled) return;
        }
        // keep the quiz's own order
        out.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        setQuestions(out);
      } catch (e) {
        if (!cancelled) setLoadError(messageOf(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  const choiceOf = (id: string): RegradeChoice => choices[id] ?? { action: 'none', correctOptionId: '' };
  const setChoice = (id: string, patch: Partial<RegradeChoice>) => setChoices((c) => ({ ...c, [id]: { ...choiceOf(id), ...patch } }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const built = buildRegrade({ reason, approvedBy, choices }, published);
    setErrors(built.errors);
    setError(null);
    if (!built.body) return;
    setBusy(true);
    try {
      const r = await tapi.regrade(quizId, built.body);
      setSkipped(r.skipped);
      if (r.skipped > 0) {
        setError(`${r.revised} of ${r.processed} attempts were re-marked; ${r.skipped} could not be updated right now. Use "Finish the correction" to retry them.`);
        setBusy(false);
      } else {
        onDone(`Correction applied (grading revision ${r.revision}): ${r.revised} attempt${r.revised === 1 ? '' : 's'} re-marked. Earlier grades are kept as history.`);
      }
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length > 0) setErrors(fe);
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function resume() {
    setBusy(true);
    try {
      const r = await tapi.resumeRegrade(quizId);
      if (r.skipped === 0) onDone(`Correction finished (grading revision ${r.revision}): ${r.revised} more attempt${r.revised === 1 ? '' : 's'} re-marked.`);
      else {
        setSkipped(r.skipped);
        setError(`${r.skipped} attempts still could not be updated. Try again in a moment.`);
        setBusy(false);
      }
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Correct the marking" onClose={() => !busy && onClose()} wide>
      {loadError ? <Alert>{loadError}</Alert> : !questions ? <Spinner label="Loading the questions..." /> : (
        <form onSubmit={(e) => void submit(e)} noValidate>
          <p>Choose the question(s) to correct. Every attempt is marked again with the corrected key; the old grade stays in the history. Students see the new score only if results are released.</p>
          <p className="hint">The text shown is the current wording in your question bank. If you edited a question after the exam, students saw the earlier wording.</p>
          <ul className="regrade-list">
            {questions.map((q, i) => {
              const c = choiceOf(q.id);
              const ce = errors[`change.${q.id}`];
              return (
                <li key={q.id} className="card">
                  <p className="q-text prewrap">{i + 1}. {snippet(q.text)}</p>
                  <div className="field">
                    <label htmlFor={`act-${q.id}`}>What to do</label>
                    <select id={`act-${q.id}`} value={c.action} onChange={(e) => setChoice(q.id, { action: e.target.value as RegradeChoice['action'] })}>
                      <option value="none">No change</option>
                      <option value="set_key">The answer key was wrong: choose the correct option</option>
                      <option value="award_all">The question was faulty: give everyone the marks</option>
                    </select>
                  </div>
                  {c.action === 'set_key' ? (
                    <fieldset className="check-list">
                      <legend>The correct option is</legend>
                      {q.options.map((o) => (
                        <label key={o.optionId} className="check">
                          <input type="radio" name={`key-${q.id}`} checked={c.correctOptionId === o.optionId} onChange={() => setChoice(q.id, { correctOptionId: o.optionId })} />
                          <span>{o.text}{o.optionId === q.correctOptionId ? ' (current key)' : ''}</span>
                        </label>
                      ))}
                    </fieldset>
                  ) : null}
                  {ce ? <p className="field-error">{ce}</p> : null}
                </li>
              );
            })}
          </ul>
          <Field id="rg-reason" label="Reason (kept in the audit log)">
            <textarea id="rg-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            {errors.reason ? <p className="field-error">{errors.reason}</p> : null}
          </Field>
          {published ? (
            <Field id="rg-approver" label="Approved by" hint="The results are already released to students: name the person (for example the exam controller) who approved this correction.">
              <input id="rg-approver" value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} maxLength={120} />
              {errors.approvedBy ? <p className="field-error">{errors.approvedBy}</p> : null}
            </Field>
          ) : null}
          {errors._ ? <p className="field-error">{errors._}</p> : null}
          {error ? <Alert>{error}</Alert> : null}
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
            {skipped > 0 ? <button type="button" className="btn" onClick={() => void resume()} disabled={busy}>Finish the correction</button> : null}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Working...' : 'Apply the correction'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
