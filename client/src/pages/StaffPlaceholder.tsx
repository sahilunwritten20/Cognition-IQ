import { useAuth } from '../app/AuthContext';
import { Layout } from '../components/Layout';

/** Teacher, HOD and administrator screens are built in the next steps; this page keeps staff accounts from landing on student pages. */
export function StaffPlaceholder() {
<<<<<<< HEAD
  const { user, logout } = useAuth();
=======
  const { user, pending, logout } = useAuth();
  const needs2fa = pending.includes('setup_2fa');
>>>>>>> 996e42f (fronetned)
  return (
    <Layout title="Staff" minimal>
      <div className="card card-narrow">
        <h1>Hello, {user?.name}</h1>
<<<<<<< HEAD
        <p>The administrator screens (college structure, users, student imports and the audit log) are coming in the next release. Until then the administrator tasks are done with the college's operations guide.</p>
=======
        <p>This page is the student app. The screens for your role ({user?.role.toLowerCase().replace('_', ' ')}) are coming in the next release.</p>
        {needs2fa ? <p>Your account also needs two-factor authentication to be set up before you can use staff features.</p> : null}
>>>>>>> 996e42f (fronetned)
        <button type="button" className="btn" onClick={() => void logout()}>
          Sign out
        </button>
      </div>
    </Layout>
  );
}
