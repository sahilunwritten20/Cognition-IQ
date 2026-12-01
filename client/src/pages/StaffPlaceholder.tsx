
import { useAuth } from '../app/AuthContext';
import { Layout } from '../components/Layout';

/** Keeps staff accounts away from student pages until staff screens are available. */
export function StaffPlaceholder() {
  const { user, pending, logout } = useAuth();

  const needs2fa = pending.includes('setup_2fa');

  return (
    <Layout title="Staff" minimal>
      <div className="card card-narrow">
        <h1>Hello, {user?.name}</h1>

        <p>
          The administrator screens (college structure, users, student
          imports and the audit log) are coming in the next release.
          Until then, administrator tasks are handled using the college's
          operations guide.
        </p>

        <p>
          This is the student app. The screens for your role (
          {user?.role.toLowerCase().replace('_', ' ')}) are coming in the
          next release.
        </p>

        {needs2fa ? (
          <p>
            Your account also needs two-factor authentication to be set up
            before you can use staff features.
          </p>
        ) : null}

        <button
          type="button"
          className="btn"
          onClick={() => void logout()}
        >
          Sign out
        </button>
      </div>
    </Layout>
  );
}
