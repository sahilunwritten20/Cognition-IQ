import { useState, type FormEvent } from 'react';
import { messageOf } from '../app/errors';
import { fieldErrors } from '../core/fieldErrors';
import { Modal } from './Modal';
import { Alert, Field } from './ui';

export interface FieldDef {
  key: string;
  label: string;
  type?: 'text' | 'date' | 'select';
  options?: Array<{ value: string; label: string }>;
  hint?: string;
  disabled?: boolean;
  maxLength?: number;
}

/** A small generic form in a dialog: the screens describe their fields, the rules come from core/adminForms (and the server decides). */
export function FormDialog({
  title, intro, fields, initial, validate, submitLabel, onSubmit, onCancel,
}: {
  title: string;
  intro?: string;
  fields: FieldDef[];
  initial: Record<string, string>;
  validate: (v: Record<string, string>) => Record<string, string>;
  submitLabel: string;
  onSubmit: (v: Record<string, string>) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validate(values);
    setErrors(found);
    setError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await onSubmit(values);
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length > 0) setErrors(fe);
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={() => !busy && onCancel()}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        {intro ? <p className="dialog-intro">{intro}</p> : null}
        {fields.map((f) => {
          const id = `ff-${f.key}`;
          return (
            <Field key={f.key} id={id} label={f.label} hint={f.hint}>
              {f.type === 'select' ? (
                <select id={id} value={values[f.key] ?? ''} disabled={f.disabled} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} aria-invalid={errors[f.key] ? true : undefined}>
                  <option value="">Choose...</option>
                  {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input id={id} type={f.type === 'date' ? 'date' : 'text'} value={values[f.key] ?? ''} disabled={f.disabled} maxLength={f.maxLength} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} aria-invalid={errors[f.key] ? true : undefined} />
              )}
              {errors[f.key] ? <p className="field-error">{errors[f.key]}</p> : null}
            </Field>
          );
        })}
        {error ? <Alert>{error}</Alert> : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
