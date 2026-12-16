import { useState } from 'react';

/** A secret the system will not show again (a temporary password): shown large, with a copy button and a clear warning. */
export function CopyOnce({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code-box" role="status">
      <p className="small">{label}. <strong>It is shown only now: give it to the person securely and do not store it.</strong></p>
      <p className="code" aria-label={label}>{value}</p>
      <button
        type="button"
        className="btn"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => setCopied(true)).catch(() => undefined);
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
