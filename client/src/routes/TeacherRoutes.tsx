import { useAuth } from '../app/AuthContext';
import { matchRoute } from '../core/format';
import { Layout } from '../components/Layout';
import { AttemptDetailPage } from '../pages/teacher/AttemptDetailPage';
import { MonitorPage } from '../pages/teacher/MonitorPage';
import { QuestionEditPage } from '../pages/teacher/QuestionEditPage';
import { QuestionsPage } from '../pages/teacher/QuestionsPage';
import { QuizEditPage } from '../pages/teacher/QuizEditPage';
import { QuizManagePage } from '../pages/teacher/QuizManagePage';
import { TeacherQuizzesPage } from '../pages/teacher/TeacherQuizzesPage';
import { TeacherResultsPage } from '../pages/teacher/TeacherResultsPage';

/** Teacher and HOD screens. Loaded on demand (lazy), so students never download this code. HOD gets the read-only ones. */
export default function TeacherRoutes({ path }: { path: string }) {
  const { user } = useAuth();
  const teacher = user?.role === 'TEACHER';

  if (path === '/' || path === '/login') return <TeacherQuizzesPage />;

  if (teacher) {
    if (path === '/questions') return <QuestionsPage />;
    if (path === '/questions/new') return <QuestionEditPage key="new" questionId={null} />;
    const q = matchRoute('/questions/:id', path);
    if (q?.id) return <QuestionEditPage key={q.id} questionId={q.id} />;
    if (path === '/quizzes/new') return <QuizEditPage key="new" quizId={null} />;
    const edit = matchRoute('/quizzes/:id/edit', path);
    if (edit?.id) return <QuizEditPage key={edit.id} quizId={edit.id} />;
  }

  const monitor = matchRoute('/quizzes/:id/monitor', path);
  if (monitor?.id) return <MonitorPage key={monitor.id} quizId={monitor.id} />;
  const results = matchRoute('/quizzes/:id/results', path);
  if (results?.id) return <TeacherResultsPage key={results.id} quizId={results.id} />;
  const attempt = matchRoute('/quizzes/:id/attempts/:attemptId', path);
  if (attempt?.id && attempt.attemptId) return <AttemptDetailPage key={attempt.attemptId} quizId={attempt.id} attemptId={attempt.attemptId} />;
  const quiz = matchRoute('/quizzes/:id', path);
  if (quiz?.id) return <QuizManagePage key={quiz.id} quizId={quiz.id} />;

  return (
    <Layout title="Page not found">
      <h1>Page not found</h1>
      <p><a href="/">Go to the quiz list</a></p>
    </Layout>
  );
}
