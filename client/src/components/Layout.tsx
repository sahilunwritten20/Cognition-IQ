
import { useEffect, useRef, type ReactNode } from 'react';
import { useAuth } from '../app/AuthContext';
import { Link, usePath } from '../app/router';

/** `minimal` is the focus mode used during an exam: no navigation to wander off to. */
export function Layout({
  title,
  minimal = false,
  children,
}: {
  title: string;
  minimal?: boolean;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const path = usePath();
  const main = useRef<HTMLElement | null>(null);
  const first = useRef(true);

  useEffect(() => {
    document.title = `${title} - Cognition IQ`;
  }, [title]);

  // Move focus to the new page after navigation.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    main.current?.focus();
  }, [path]);

  const nav = (to: string, label: string, prefixes: string[] = []) => {
    const active =
      to === '/'
        ? path === '/' ||
          (user?.role !== 'STUDENT' && path.startsWith('/quizzes'))
        : path === to ||
          path.startsWith(`${to}/`) ||
          prefixes.some((prefix) => path.startsWith(prefix));

    return (
      <Link
        to={to}
        className={active ? 'nav-link active' : 'nav-link'}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">Cognition IQ</span>

          {!minimal && user ? (
            <nav aria-label="Main">
              {user.role === 'STUDENT' ? (
                <>
                  {nav('/', 'My quizzes')}
                  {nav('/results', 'My results')}
                </>
              ) : (
                <>
                  {nav(
                    '/',
                    user.role === 'TEACHER' ? 'My quizzes' : 'Quizzes',
                  )}

                  {user.role === 'TEACHER'
                    ? nav('/questions', 'Question bank')
                    : null}
                </>
              )}
            </nav>
          ) : null}

          {!minimal && user ? (
            <div className="who">
              <span className="who-name">{user.name}</span>

              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => void logout()}
              >
                Sign out
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className={minimal ? 'content content-wide' : 'content'}
      >
        {children}
      </main>
    </>
  );
}
