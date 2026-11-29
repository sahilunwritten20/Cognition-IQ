import { useState, type FormEvent } from 'react';
import { messageOf } from '../app/errors';
import { useAuth } from '../app/AuthContext';
import { navigate } from '../app/router';
import { Layout } from '../components/Layout';
import { Alert, Field } from '../components/ui';

const MIN = 10;

/** Shown to everyone whose password was issued by the college (imports, resets): nothing else is reachable until it is changed. */
export function ChangePasswordPage() {
  const auth = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problem = next.length > 0 && next.length < MIN ? `Use at least ${MIN} characters.` : again.length > 0 && again !== next ? 'The two new passwords do not match.' : next.length > 0 && next === current ? 'Choose a password different from the current one.' : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    try {
      await auth.changePassword(current, next);
      navigate('/', { replace: true });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout title="Choose a new password" minimal>
      <div className="card card-narrow">
        <h1>Choose a new password</h1>
        <p>For your safety you must replace the password you were given before you continue.</p>
        <form onSubmit={(e) => void submit(e)} noValidate>
          <Field id="current" label="Password you were given">
            <input id="current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus />
          </Field>
          <Field id="next" label="New password" hint={`At least ${MIN} characters. A few random words is a good password.`}>
            <input id="next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="next-hint" required />
          </Field>
          <Field id="again" label="New password again">
            <input id="again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          </Field>
          {problem ? <Alert kind="warn">{problem}</Alert> : null}
          {error ? <Alert>{error}</Alert> : null}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || problem !== null || current.length === 0 || next.length < MIN || again !== next}>
            {busy ? 'Saving...' : 'Save new password'}
          </button>
        </form>
      </div>
    </Layout>
  );
}
