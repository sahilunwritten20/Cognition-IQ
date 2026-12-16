import { useAuth } from '../app/AuthContext';
import { Layout } from '../components/Layout';

/** Teacher, HOD and administrator screens are built in the next steps; this page keeps staff accounts from landing on student pages. */
export function StaffPlaceholder() {
  const { user, logout } = useAuth();
  return (
    <Layout title="Staff" minimal>
      <div className="card card-narrow">
        <h1>Hello, {user?.name}</h1>
        <p>The administrator screens (college structure, users, student imports and the audit log) are coming in the next release. Until then the administrator tasks are done with the college's operations guide.</p>
        <button type="button" className="btn" onClick={() => void logout()}>
          Sign out
        </button>
      </div>
    </Layout>
  );
}
