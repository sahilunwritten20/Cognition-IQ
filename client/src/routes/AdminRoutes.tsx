import { matchRoute } from '../core/format';
import { Layout } from '../components/Layout';
import { AdminHomePage } from '../pages/admin/AdminHomePage';
import { AssignmentsPage } from '../pages/admin/AssignmentsPage';
import { AuditPage } from '../pages/admin/AuditPage';
import { EnrollmentsPage } from '../pages/admin/EnrollmentsPage';
import { ImportJobPage, ImportNewPage, ImportReissuePage, ImportsListPage } from '../pages/admin/ImportsPages';
import { StructurePage } from '../pages/admin/StructurePage';
import { UsersPage } from '../pages/admin/UsersPage';

/** Administrator screens (SUPER_ADMIN only; the server enforces it on every call). Loaded on demand, so nobody else downloads this code. */
export default function AdminRoutes({ path }: { path: string }) {
  if (path === '/' || path === '/login') return <AdminHomePage />;
  if (path === '/users') return <UsersPage />;
  if (path === '/structure') return <StructurePage />;
  if (path === '/assignments') return <AssignmentsPage />;
  if (path === '/enrollments') return <EnrollmentsPage />;
  if (path === '/audit') return <AuditPage />;
  if (path === '/imports') return <ImportsListPage />;
  if (path === '/imports/new') return <ImportNewPage />;
  if (path === '/imports/reissue') return <ImportReissuePage />;
  const job = matchRoute('/imports/:id', path);
  if (job?.id) return <ImportJobPage key={job.id} jobId={job.id} />;
  return (
    <Layout title="Page not found">
      <h1>Page not found</h1>
      <p><a href="/">Go to the administrator home</a></p>
    </Layout>
  );
}
