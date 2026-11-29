import { useState, type FormEvent } from 'react';
import { messageOf } from '../app/errors';
import { useAuth } from '../app/AuthContext';
import { Layout } from '../components/Layout';
import { Alert, Field } from '../components/ui';

export function LoginPage() {
  const auth = useAuth();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (challenge) await auth.verifyTwoFactor(challenge, code.trim());
      else {
        const r = await auth.login(loginId.trim(), password);
        if (r.challengeToken) setChallenge(r.challengeToken);
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout title="Sign in" minimal>
      <div className="card card-narrow">
        <h1>Sign in</h1>
        <form onSubmit={(e) => void submit(e)} noValidate>
          {challenge ? (
            <>
              <p>Enter the 6-digit code from your authenticator app.</p>
              <Field id="code" label="Authenticator code">
                <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} autoFocus required />
              </Field>
            </>
          ) : (
            <>
              <Field id="loginId" label="Login ID">
                <input id="loginId" autoComplete="username" autoCapitalize="none" spellCheck={false} value={loginId} onChange={(e) => setLoginId(e.target.value)} autoFocus required />
              </Field>
              <Field id="password" label="Password">
                <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
            </>
          )}
          {error ? <Alert>{error}</Alert> : null}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || (challenge ? code.trim().length !== 6 : loginId.trim().length < 3 || password.length === 0)}>
            {busy ? 'Please wait...' : challenge ? 'Verify' : 'Sign in'}
          </button>
        </form>
        <p className="hint">Forgot your password? Ask your teacher or the college administrator to reset it.</p>
      </div>
    </Layout>
  );
}
