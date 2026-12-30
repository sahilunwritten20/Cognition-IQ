import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { aapi } from '../../app/adminApi';
import { messageOf } from '../../app/errors';
import { inDepartment, validateAssignment } from '../../core/adminForms';
import type { AdminAssignment, ClassItem, Division, Subject } from '../../core/adminTypes';
import type { Paged } from '../../core/teacherTypes';
import type { PublicUser } from '../../core/types';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { ToneBadge } from '../../components/badges';
import { Alert, Field, Spinner } from '../../components/ui';

export function AssignmentsPage() {
  const [teachers, setTeachers] = useState<PublicUser[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teacherFilter, setTeacherFilter] = useState('');
  const [inactive, setInactive] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<AdminAssignment> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<AdminAssignment | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([aapi.users({ role: 'TEACHER', status: 'active', pageSize: 100 }), aapi.classes(), aapi.subjects()])
      .then(([t, c, s]) => {
        if (cancelled) return;
        setTeachers(t.items);
        setClasses(c.items);
        setSubjects(s.items);
      })
      .catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setData(await aapi.assignments({ teacherId: teacherFilter || undefined, includeInactive: inactive, page, pageSize: 50 }));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [teacherFilter, inactive, page]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  return (
    <Layout title="Teaching assignments">
      <div className="page-head">
        <h1>Teaching assignments</h1>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Assign a teacher</button>
      </div>
      <p className="muted">A teacher can create quizzes only for the class, division and subject they are assigned to. Teachers and subjects must belong to the same department.</p>
      <div className="filters">
        <label>Teacher
          <select value={teacherFilter} onChange={(e) => { setTeacherFilter(e.target.value); setPage(1); }}>
            <option value="">Everyone</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={inactive} onChange={(e) => { setInactive(e.target.checked); setPage(1); }} /><span>Show ended assignments</span></label>
      </div>
      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner /> : null}
      {data && data.items.length === 0 ? <p className="muted">No assignments yet. Assign each teacher to the classes and subjects they teach.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Teaching assignments</caption>
            <thead><tr><th scope="col">Teacher</th><th scope="col">Subject</th><th scope="col">Class</th><th scope="col">Division</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id} className={a.active ? '' : 'row-muted'}>
                  <td>{a.teacher?.name ?? '(missing)'}<div className="muted small">{a.teacher?.loginId}</div></td>
                  <td>{a.subject ? `${a.subject.code} - ${a.subject.name}` : '-'}</td>
                  <td>{a.class?.code ?? '-'}</td>
                  <td>{a.division?.name ?? '-'}</td>
                  <td>{a.active ? <ToneBadge tone="ok">Active</ToneBadge> : <ToneBadge tone="idle">Ended</ToneBadge>}</td>
                  <td className="actions-cell">{a.active ? <button type="button" className="btn btn-quiet" onClick={() => setRevoking(a)}>End assignment</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {data ? <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}

      {adding ? <AssignDialog teachers={teachers} classes={classes} subjects={subjects} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); setNotice('Assignment saved.'); void load(); }} /> : null}
      {revoking ? (
        <RevokeDialog a={revoking} onCancel={() => setRevoking(null)} onDone={() => { setRevoking(null); setNotice('Assignment ended. Quizzes already created stay as they are.'); void load(); }} />
      ) : null}
    </Layout>
  );
}

function AssignDialog({ teachers, classes, subjects, onCancel, onDone }: { teachers: PublicUser[]; classes: ClassItem[]; subjects: Subject[]; onCancel: () => void; onDone: () => void }) {
  const [v, setV] = useState({ teacherId: '', subjectId: '', classId: '', divisionId: '' });
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const teacher = teachers.find((t) => t.id === v.teacherId);
  const dept = teacher?.departmentId ?? '';

  useEffect(() => {
    if (!v.classId) {
      setDivisions([]);
      return;
    }
    let cancelled = false;
    aapi.divisions({ classId: v.classId }).then((r) => !cancelled && setDivisions(r.items)).catch(() => !cancelled && setDivisions([]));
    return () => {
      cancelled = true;
    };
  }, [v.classId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validateAssignment(v);
    setErrors(found);
    setError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await aapi.createAssignment(v);
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }
  const sel = (id: string, label: string, value: string, items: Array<{ value: string; label: string }>, onChange: (x: string) => void, disabled = false) => (
    <Field id={id} label={label}>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose...</option>
        {items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {errors[id] ? <p className="field-error">{errors[id]}</p> : null}
    </Field>
  );
  return (
    <Modal title="Assign a teacher" onClose={() => !busy && onCancel()}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        {sel('teacherId', 'Teacher', v.teacherId, teachers.map((t) => ({ value: t.id, label: t.name })), (x) => setV({ teacherId: x, subjectId: '', classId: '', divisionId: '' }))}
        {teacher && !teacher.departmentId ? <Alert kind="warn">This teacher has no department yet. Set it under People first.</Alert> : null}
        {sel('subjectId', 'Subject', v.subjectId, inDepartment(subjects.filter((s) => !s.archived), dept).map((s) => ({ value: s.id, label: `${s.code} - ${s.name}` })), (x) => setV({ ...v, subjectId: x }), !teacher)}
        {sel('classId', 'Class', v.classId, inDepartment(classes.filter((c) => !c.archived), dept).map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` })), (x) => setV({ ...v, classId: x, divisionId: '' }), !teacher)}
        {sel('divisionId', 'Division', v.divisionId, divisions.filter((d) => !d.archived).map((d) => ({ value: d.id, label: d.name })), (x) => setV({ ...v, divisionId: x }), !v.classId)}
        {error ? <Alert>{error}</Alert> : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Assign'}</button>
        </div>
      </form>
    </Modal>
  );
}

function RevokeDialog({ a, onCancel, onDone }: { a: AdminAssignment; onCancel: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    try {
      await aapi.revokeAssignment(a.id);
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <Modal title="End this assignment?" onClose={() => !busy && onCancel()}>
      <p>{a.teacher?.name} will no longer be able to create quizzes for {a.subject?.name} in {a.class?.code} {a.division?.name}. Quizzes already created keep working.</p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={() => void go()} disabled={busy}>{busy ? 'Working...' : 'End assignment'}</button>
      </div>
    </Modal>
  );
}
