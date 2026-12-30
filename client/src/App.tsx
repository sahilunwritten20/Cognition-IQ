import { lazy, Suspense, useEffect, useMemo } from 'react';
import { AuthProvider, useAuth } from './app/AuthContext';
import { navigate, usePath } from './app/router';
import { safeStorage } from './app/storage';
import { BackupStore } from './core/backup';
import { matchRoute } from './core/format';
import { Layout } from './components/Layout';
import { Alert, Spinner } from './components/ui';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ExamPage } from './pages/ExamPage';
import { LoginPage } from './pages/LoginPage';
import { QuizListPage } from './pages/QuizListPage';
import { QuizStartPage } from './pages/QuizStartPage';
import { ResultDetailPage, ResultsListPage } from './pages/ResultsPages';
import { StaffPlaceholder } from './pages/StaffPlaceholder';
import { TwoFactorSetupPage } from './pages/TwoFactorSetupPage';

// Teacher and HOD screens are a separate chunk: students never download them.
const TeacherRoutes = lazy(() => import('./routes/TeacherRoutes'));
const AdminRoutes = lazy(() => import('./routes/AdminRoutes'));

function Unreachable({ path }: { path: string }) {
  const auth = useAuth();
  const backup = useMemo(() => new BackupStore(safeStorage()), []);
  const exam = matchRoute('/exam/:attemptId', path);
  const resumable = useMemo(() => backup.cachedAttemptIds(), [backup]);

  // The server cannot be reached, but this device holds a copy of an exam in progress: let the student keep working.
  if (exam?.attemptId) return <ExamPage key={exam.attemptId} attemptId={exam.attemptId} />;
  return (
    <Layout title="Cannot connect" minimal>
      <div className="card card-narrow">
        <h1>Cannot reach the server</h1>
        <Alert>Check your connection. Nothing you have already answered is lost.</Alert>
        <button type="button" className="btn btn-primary" onClick={auth.retry}>
          Try again
        </button>
        {resumable.length > 0 ? (
          <>
            <h2>You have an exam in progress on this device</h2>
            <p>You can continue answering now. Your answers are sent to the server as soon as the connection returns.</p>
            {resumable.map((id) => (
              <button key={id} type="button" className="btn" onClick={() => navigate(`/exam/${id}`)}>
                Continue my exam
              </button>
            ))}
          </>
        ) : null}
      </div>
    </Layout>
  );
}

function Screens() {
  const auth = useAuth();
  const path = usePath();

  useEffect(() => {
    if (auth.status === 'anon' && path !== '/login') navigate('/login', { replace: true });
    if (auth.status === 'authed' && path === '/login') navigate('/', { replace: true });
  }, [auth.status, path]);

  if (auth.status === 'loading') {
    return (
      <Layout title="Starting" minimal>
        <Spinner label="Starting..." />
      </Layout>
    );
  }
  if (auth.status === 'unreachable') return <Unreachable path={path} />;
  if (auth.status === 'anon') return <LoginPage />;

  if (auth.pending.includes('change_password')) return <ChangePasswordPage />; // nothing else is reachable until it is done
  if (auth.pending.includes('setup_2fa')) return <TwoFactorSetupPage />; // HOD and administrators must use two-factor sign-in
  if (auth.user?.role === 'TEACHER' || auth.user?.role === 'HOD') {
    return (
      <Suspense
        fallback={
          <Layout title="Loading" minimal>
            <Spinner label="Loading..." />
          </Layout>
        }
      >
        <TeacherRoutes path={path} />
      </Suspense>
    );
  }
  if (auth.user?.role === 'SUPER_ADMIN') {
    return (
      <Suspense
        fallback={
          <Layout title="Loading" minimal>
            <Spinner label="Loading..." />
          </Layout>
        }
      >
        <AdminRoutes path={path} />
      </Suspense>
    );
  }
  if (auth.user?.role !== 'STUDENT') return <StaffPlaceholder />;

  if (path === '/' || path === '/login') return <QuizListPage />;
  if (path === '/results') return <ResultsListPage />;
  const result = matchRoute('/results/:quizId', path);
  if (result?.quizId) return <ResultDetailPage key={result.quizId} quizId={result.quizId} />;
  const quiz = matchRoute('/quizzes/:id', path);
  if (quiz?.id) return <QuizStartPage key={quiz.id} quizId={quiz.id} />;
  const exam = matchRoute('/exam/:attemptId', path);
  if (exam?.attemptId) return <ExamPage key={exam.attemptId} attemptId={exam.attemptId} />;

  return (
    <Layout title="Page not found">
      <h1>Page not found</h1>
      <p>
        <a href="/">Go to my quizzes</a>
      </p>
    </Layout>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Screens />
    </AuthProvider>
  );
}
