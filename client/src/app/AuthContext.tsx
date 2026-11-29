import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PendingAction, PublicUser, SessionBody } from '../core/types';
import { api, http } from './api';
import { navigate } from './router';

export type AuthStatus = 'loading' | 'anon' | 'authed' | 'unreachable';
export interface LoginOutcome {
  /** Set when a second step (authenticator code) is needed. */
  challengeToken: string | null;
}
interface AuthValue {
  status: AuthStatus;
  user: PublicUser | null;
  pending: PendingAction[];
  login(loginId: string, password: string): Promise<LoginOutcome>;
  verifyTwoFactor(challengeToken: string, code: string): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  logout(): Promise<void>;
  retry(): void;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [attempt, setAttempt] = useState(0);

  const apply = useCallback((s: SessionBody) => {
    http.setToken(s.accessToken);
    setUser(s.user);
    setPending(s.pendingActions);
    setStatus('authed');
  }, []);

  const clear = useCallback(() => {
    http.setToken(null);
    setUser(null);
    setPending([]);
    setStatus('anon');
  }, []);

  useEffect(() => {
    http.onSession = apply; // a silent refresh in the background updates the session
    http.onAuthLost = clear; // the refresh was refused: back to the sign-in page (answers on this device are kept)
    let cancelled = false;
    setStatus('loading');
    http
      .restore() // is there already a valid session (the refresh cookie)?
      .then((s) => {
        if (cancelled) return;
        if (s) apply(s);
        else clear();
      })
      .catch(() => {
        if (!cancelled) setStatus('unreachable');
      });
    return () => {
      cancelled = true;
    };
  }, [apply, clear, attempt]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      pending,
      async login(loginId, password) {
        const r = await api.login(loginId, password);
        if ('twoFactorRequired' in r) return { challengeToken: r.challengeToken };
        apply(r);
        return { challengeToken: null };
      },
      async verifyTwoFactor(challengeToken, code) {
        apply(await api.verifyTwoFactor(challengeToken, code));
      },
      async changePassword(currentPassword, newPassword) {
        apply(await api.changePassword(currentPassword, newPassword)); // the server issues a fresh session after a password change
      },
      async logout() {
        try {
          await api.logout();
        } catch {
          /* the cookie is cleared by the server when reachable; the local session ends either way */
        }
        clear();
        navigate('/login', { replace: true });
      },
      retry: () => setAttempt((n) => n + 1),
    }),
    [status, user, pending, apply, clear],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
