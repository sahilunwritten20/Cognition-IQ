import { useState, type FormEvent } from 'react';
import { api } from '../app/api';
import { useAuth } from '../app/AuthContext';
import { messageOf } from '../app/errors';
import { Layout } from '../components/Layout';
import { Alert, Field } from '../components/ui';

const grouped = (s: string) => s.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();

/** Mandatory for HOD and administrators before they can use staff features. */
export function TwoFactorSetupPage() {
  const auth = useAuth();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function begin() {
    setBusy(true);
    setError(null);
    try {
      setSetup(await api.setupTwoFactor());
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.enableTwoFactor(code.trim());
      setDone(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout title="Set up two-factor sign-in" minimal>
      <div className="card card-narrow">
        <h1>Set up two-factor sign-in</h1>
        {done ? (
          <>
            <Alert kind="ok">Two-factor sign-in is now on for your account.</Alert>
            <p>Sign in again with your password and the 6-digit code from your authenticator app.</p>
            <button type="button" className="btn btn-primary" onClick={() => void auth.logout()}>
              Sign in again
            </button>
          </>
        ) : !setup ? (
          <>
            <p>Your role requires a second step when you sign in. You need an authenticator app on your phone (for example Google Authenticator, Microsoft Authenticator or Aegis).</p>
            {error ? <Alert>{error}</Alert> : null}
            <button type="button" className="btn btn-primary" onClick={() => void begin()} disabled={busy}>
              {busy ? 'Please wait...' : 'Show my setup key'}
            </button>
          </>
        ) : (
          <form onSubmit={(e) => void verify(e)} noValidate>
            <ol className="steps">
              <li>
                In your authenticator app choose <strong>Add account</strong> and enter this key (or on a phone, <a href={setup.otpauthUrl}>open it in your authenticator app</a>):
                <p className="secret" aria-label="Setup key">{grouped(setup.secret)}</p>
              </li>
              <li>Type the 6-digit code the app now shows.</li>
            </ol>
            <Field id="code" label="6-digit code">
              <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
            </Field>
            {error ? <Alert>{error}</Alert> : null}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.trim().length !== 6}>
              {busy ? 'Checking...' : 'Turn on two-factor sign-in'}
            </button>
            <p className="hint">Keep this setup key private. If you lose your phone, the college administrator can reset it.</p>
          </form>
        )}
      </div>
    </Layout>
  );
}
