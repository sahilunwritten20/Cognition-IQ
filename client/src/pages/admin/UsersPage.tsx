import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { aapi } from '../../app/adminApi';
import { useAuth } from '../../app/AuthContext';
import { messageOf } from '../../app/errors';
import { Link } from '../../app/router';
import { fieldErrors } from '../../core/fieldErrors';
import { formatDateTime } from '../../core/format';
import { ROLE_TEXT, STAFF_ROLES, newUserBody, validateNewUser, type NewUserDraft, type StaffRole } from '../../core/adminForms';
import type { Department } from '../../core/adminTypes';
import type { Paged } from '../../core/teacherTypes';
import type { PublicUser } from '../../core/types';
import { CopyOnce } from '../../components/CopyOnce';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { ReasonDialog } from '../../components/ReasonDialog';
import { ToneBadge } from '../../components/badges';
import { Alert, Field, Spinner } from '../../components/ui';

type Dialog =
  | { kind: 'new' }
  | { kind: 'secret'; title: string; label: string; value: string }
  | { kind: 'reject' | 'deactivate' | 'reset2fa'; user: PublicUser }
  | { kind: 'department'; user: PublicUser }
  | null;
const STATUS_TEXT: Record<string, { text: string; tone: 'ok' | 'warn' | 'idle' | 'bad' }> = {
  active: { text: 'Active', tone: 'ok' },
  pending: { text: 'Waiting for approval', tone: 'warn' },
  inactive: { text: 'Deactivated', tone: 'idle' },
  rejected: { text: 'Rejected', tone: 'bad' },
};

export function UsersPage() {
  const { user: me } = useAuth();
  const [role, setRole] = useState('');
  const [status, setStatus] = useState(() => new URLSearchParams(window.location.search).get('status') ?? ''); // /users?status=pending from the home page
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<PublicUser> | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  useEffect(() => {
    let cancelled = false;
    aapi.departments().then((r) => !cancelled && setDepartments(r.items)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setData(await aapi.users({ role, status, q, page, pageSize: 25 }));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [role, status, q, page]);

  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const deptName = (id: string | null) => departments.find((d) => d.id === id)?.name ?? (id ? '(unknown)' : '-');

  async function act(u: PublicUser, fn: () => Promise<unknown>, done: string) {
    setBusyId(u.id);
    setNotice(null);
    setError(null);
    try {
      await fn();
      setNotice(done);
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusyId(null);
    }
  }

  async function resetPassword(u: PublicUser) {
    setBusyId(u.id);
    setNotice(null);
    setError(null);
    try {
      const r = await aapi.resetPassword(u.id);
      setDialog({ kind: 'secret', title: `New password for ${u.name}`, label: 'Temporary password', value: r.temporaryPassword });
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Layout title="People">
      <div className="page-head">
        <h1>People</h1>
        <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'new' })}>New staff account</button>
      </div>
      <p className="muted">Students are added by importing a class list (<Link to="/imports">Imports</Link>). Teachers, heads of department and administrators are created here.</p>

      <form className="filters" onSubmit={(e: FormEvent) => { e.preventDefault(); setQ(search.trim()); setPage(1); }}>
        <label>Role
          <select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
            <option value="">Everyone</option>
            {Object.entries(ROLE_TEXT).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <label>Status
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Any</option>
            {Object.entries(STATUS_TEXT).map(([v, s]) => <option key={v} value={v}>{s.text}</option>)}
          </select>
        </label>
        <label className="grow">Find by name or login ID
          <input type="search" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <button type="submit" className="btn">Search</button>
      </form>

      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner label="Loading people..." /> : null}
      {data && data.items.length === 0 ? <p className="muted">No one matches.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">People</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">Login ID</th><th scope="col">Role</th><th scope="col">Department</th><th scope="col">Status</th><th scope="col">Added</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {data.items.map((u) => {
                const s = STATUS_TEXT[u.status] ?? { text: u.status, tone: 'idle' as const };
                const self = u.id === me?.id;
                const staff = u.role !== 'STUDENT';
                return (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td>{u.loginId}</td>
                    <td>{ROLE_TEXT[u.role] ?? u.role}</td>
                    <td>{staff ? deptName(u.departmentId) : '-'}</td>
                    <td><ToneBadge tone={s.tone}>{s.text}</ToneBadge></td>
                    <td>{formatDateTime(u.createdAt)}</td>
                    <td className="actions-cell">
                      {u.status === 'pending' ? <>
                        <button type="button" className="btn btn-quiet" disabled={busyId === u.id} onClick={() => void act(u, () => aapi.approveUser(u.id), `${u.name} approved.`)}>Approve</button>
                        <button type="button" className="btn btn-quiet" onClick={() => setDialog({ kind: 'reject', user: u })}>Reject</button>
                      </> : null}
                      {u.status === 'active' && !self ? <button type="button" className="btn btn-quiet" onClick={() => setDialog({ kind: 'deactivate', user: u })}>Deactivate</button> : null}
                      {(u.status === 'inactive' || u.status === 'rejected') ? <button type="button" className="btn btn-quiet" disabled={busyId === u.id} onClick={() => void act(u, () => aapi.activateUser(u.id), `${u.name} can sign in again.`)}>Reactivate</button> : null}
                      {!self && u.status === 'active' ? <button type="button" className="btn btn-quiet" disabled={busyId === u.id} onClick={() => void resetPassword(u)}>Reset password</button> : null}
                      {staff && u.twoFactorEnabled && !self ? <button type="button" className="btn btn-quiet" onClick={() => setDialog({ kind: 'reset2fa', user: u })}>Reset two-factor</button> : null}
                      {staff && u.role !== 'SUPER_ADMIN' ? <button type="button" className="btn btn-quiet" onClick={() => setDialog({ kind: 'department', user: u })}>Department</button> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {data ? <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}

      {dialog?.kind === 'new' ? <NewUserDialog departments={departments} onCancel={() => setDialog(null)} onCreated={(u, pw) => { setDialog({ kind: 'secret', title: `Account created for ${u.name}`, label: `Temporary password for ${u.loginId}`, value: pw }); void load(); }} /> : null}
      {dialog?.kind === 'secret' ? (
        <Modal title={dialog.title} onClose={() => setDialog(null)}>
          <CopyOnce label={dialog.label} value={dialog.value} />
          <p>They must choose their own password the first time they sign in.</p>
          <div className="dialog-actions"><button type="button" className="btn btn-primary" onClick={() => setDialog(null)}>I have given it to them</button></div>
        </Modal>
      ) : null}
      {dialog?.kind === 'reject' ? <ReasonDialog title={`Reject ${dialog.user.name}`} intro="They will not be able to sign in." confirmLabel="Reject" danger onCancel={() => setDialog(null)} onConfirm={async (reason) => { await aapi.rejectUser(dialog.user.id, reason); setDialog(null); setNotice(`${dialog.user.name} rejected.`); await load(); }} /> : null}
      {dialog?.kind === 'deactivate' ? <ReasonDialog title={`Deactivate ${dialog.user.name}`} intro="They are signed out and cannot sign in until you reactivate them. Their data is kept." confirmLabel="Deactivate" danger onCancel={() => setDialog(null)} onConfirm={async (reason) => { await aapi.deactivateUser(dialog.user.id, reason); setDialog(null); setNotice(`${dialog.user.name} deactivated.`); await load(); }} /> : null}
      {dialog?.kind === 'reset2fa' ? <ReasonDialog title={`Reset two-factor for ${dialog.user.name}`} intro="For a lost or replaced phone. They must set up their authenticator app again at the next sign-in. Confirm who is asking before you do this." confirmLabel="Reset two-factor" danger onCancel={() => setDialog(null)} onConfirm={async (reason) => { await aapi.resetTwoFactor(dialog.user.id, reason); setDialog(null); setNotice(`Two-factor reset for ${dialog.user.name}.`); await load(); }} /> : null}
      {dialog?.kind === 'department' ? <DepartmentDialog user={dialog.user} departments={departments} onCancel={() => setDialog(null)} onSaved={() => { setDialog(null); setNotice('Department saved.'); void load(); }} /> : null}
    </Layout>
  );
}

function NewUserDialog({ departments, onCancel, onCreated }: { departments: Department[]; onCancel: () => void; onCreated: (u: PublicUser, password: string) => void }) {
  const [d, setD] = useState<NewUserDraft>({ name: '', loginId: '', role: 'TEACHER', departmentId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needsDept = d.role !== 'SUPER_ADMIN';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validateNewUser(d);
    setErrors(found);
    setError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const r = await aapi.createUser(newUserBody(d));
      onCreated(r.user, r.temporaryPassword);
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length > 0) setErrors(fe);
      setError(messageOf(err));
      setBusy(false);
    }
  }
  return (
    <Modal title="New staff account" onClose={() => !busy && onCancel()}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <Field id="nu-name" label="Full name"><input id="nu-name" value={d.name} maxLength={120} onChange={(e) => setD({ ...d, name: e.target.value })} />{errors.name ? <p className="field-error">{errors.name}</p> : null}</Field>
        <Field id="nu-login" label="Login ID" hint="Usually the college email address. Capitals are ignored."><input id="nu-login" value={d.loginId} maxLength={100} autoCapitalize="none" onChange={(e) => setD({ ...d, loginId: e.target.value })} />{errors.loginId ? <p className="field-error">{errors.loginId}</p> : null}</Field>
        <Field id="nu-role" label="Role">
          <select id="nu-role" value={d.role} onChange={(e) => setD({ ...d, role: e.target.value as StaffRole })}>
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_TEXT[r]}</option>)}
          </select>
        </Field>
        {needsDept ? (
          <Field id="nu-dept" label="Department">
            <select id="nu-dept" value={d.departmentId} onChange={(e) => setD({ ...d, departmentId: e.target.value })}>
              <option value="">Choose...</option>
              {departments.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}
            </select>
            {errors.departmentId ? <p className="field-error">{errors.departmentId}</p> : null}
          </Field>
        ) : <p className="hint">Administrators can see and change everything. Give this role to as few people as possible; they must use two-factor sign-in.</p>}
        {d.role === 'HOD' || d.role === 'SUPER_ADMIN' ? <p className="hint">This role must set up two-factor sign-in at the first login.</p> : null}
        {error ? <Alert>{error}</Alert> : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create account'}</button>
        </div>
      </form>
    </Modal>
  );
}

function DepartmentDialog({ user, departments, onCancel, onSaved }: { user: PublicUser; departments: Department[]; onCancel: () => void; onSaved: () => void }) {
  const [dept, setDept] = useState(user.departmentId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await aapi.setStaffDepartment(user.id, dept || null);
      onSaved();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <Modal title={`Department of ${user.name}`} onClose={() => !busy && onCancel()}>
      <Field id="sd-dept" label="Department" hint="A teacher can only be assigned to classes and subjects of their own department.">
        <select id="sd-dept" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">None</option>
          {departments.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}
        </select>
      </Field>
      {error ? <Alert>{error}</Alert> : null}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  );
}
