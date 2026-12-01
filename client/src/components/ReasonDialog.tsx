import { useState, type FormEvent, type ReactNode } from 'react';
import { messageOf } from '../app/errors';
import { Modal } from './Modal';
import { Alert, Field } from './ui';

/** Every consequential teacher action asks for a reason (it goes into the audit log). */
export function ReasonDialog({
  title, intro, confirmLabel, danger = false, extra, onCancel, onConfirm,
}: {
  title: string;
  intro?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  extra?: ReactNode;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooShort = reason.trim().length < 3;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || tooShort) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={() => !busy && onCancel()}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        {intro ? <div className="dialog-intro">{intro}</div> : null}
        {extra}
        <Field id="reason" label="Reason (kept in the audit log)" hint="At least 3 characters.">
          <textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required />
        </Field>
        {error ? <Alert>{error}</Alert> : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={danger ? 'btn btn-danger' : 'btn btn-primary'} disabled={busy || tooShort}>
            {busy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
