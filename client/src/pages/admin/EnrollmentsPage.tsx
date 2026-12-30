import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { aapi } from '../../app/adminApi';
import { messageOf } from '../../app/errors';
import { validateEnrollment } from '../../core/adminForms';
import type { ClassItem, Division, Enrollment } from '../../core/adminTypes';
import type { Paged } from '../../core/teacherTypes';
import type { PublicUser } from '../../core/types';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { Alert, Field, Spinner } from '../../components/ui';

export function EnrollmentsPage() {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [classId, setClassId] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<Enrollment> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Enrollment | null>(null);

  useEffect(() => {
    let cancelled = false;
    aapi.classes().then((r) => !cancelled && setClasses(r.items.filter((c) => !c.archived))).catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    setDivisionId('');
    if (!classId) {
      setDivisions([]);
      return;
    }
    let cancelled = false;
    aapi.divisions({ classId }).then((r) => !cancelled && setDivisions(r.items.filter((d) => !d.archived))).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [classId]);

  const load = useCallback(async () => {
    try {
      setData(await aapi.enrollments({ classId: classId || undefined, divisionId: divisionId || undefined, page, pageSize: 50 }));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [classId, divisionId, page]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const cls = (id: string) => classes.find((c) => c.id === id)?.code ?? '?';
  return (
    <Layout title="Enrolments">
      <div className="page-head">
        <h1>Enrolments</h1>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Enrol one student</button>
      </div>
      <p className="muted">Most students are enrolled by a class-list import. Use this page to correct one student: move them to another division, change a roll number, or add a late joiner.</p>
      <div className="filters">
        <label>Class<select value={classId} onChange={(e) => { setClassId(e.target.value); setPage(1); }}><option value="">All classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
        <label>Division<select value={divisionId} disabled={!classId} onChange={(e) => { setDivisionId(e.target.value); setPage(1); }}><option value="">All divisions</option>{divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      </div>
      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner /> : null}
      {data && data.items.length === 0 ? <p className="muted">No students are enrolled here yet.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Enrolments</caption>
            <thead><tr><th scope="col">Roll</th><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Division</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td>{e.rollNo}</td>
                  <td>{e.student?.name ?? '(missing)'}<div className="muted small">{e.student?.loginId}</div></td>
                  <td>{cls(e.classId)}</td>
                  <td>{e.divisionId ? (divisions.find((d) => d.id === e.divisionId)?.name ?? '') : ''}</td>
                  <td className="actions-cell"><button type="button" className="btn btn-quiet" onClick={() => setEditing(e)}>Change</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {data ? <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
      {adding ? <EnrolDialog classes={classes} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); setNotice('Student enrolled.'); void load(); }} /> : null}
      {editing ? <EditEnrolment e={editing} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); setNotice('Saved.'); void load(); }} /> : null}
    </Layout>
  );
}

function EnrolDialog({ classes, onCancel, onDone }: { classes: ClassItem[]; onCancel: () => void; onDone: () => void }) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<PublicUser[] | null>(null);
  const [v, setV] = useState({ studentId: '', classId: '', divisionId: '', rollNo: '' });
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!v.classId) {
      setDivisions([]);
      return;
    }
    let cancelled = false;
    aapi.divisions({ classId: v.classId }).then((r) => !cancelled && setDivisions(r.items.filter((d) => !d.archived))).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [v.classId]);

  async function find() {
    if (search.trim().length === 0) return;
    setError(null);
    try {
      setFound((await aapi.users({ role: 'STUDENT', q: search.trim(), pageSize: 10 })).items);
    } catch (e) {
      setError(messageOf(e));
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs = validateEnrollment(v);
    setErrors(errs);
    setError(null);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try {
      await aapi.createEnrollment({ ...v, rollNo: v.rollNo.trim() });
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }
  const chosen = found?.find((s) => s.id === v.studentId);
  return (
    <Modal title="Enrol one student" onClose={() => !busy && onCancel()}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div className="filters">
          <label className="grow">Find the student (name or login ID)<input value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} /></label>
          <button type="button" className="btn" onClick={() => void find()}>Search</button>
        </div>
        {found ? (
          <Field id="studentId" label="Student">
            <select id="studentId" value={v.studentId} onChange={(e) => setV({ ...v, studentId: e.target.value })}>
              <option value="">{found.length === 0 ? 'No student found' : 'Choose...'}</option>
              {found.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.loginId})</option>)}
            </select>
            {errors.studentId ? <p className="field-error">{errors.studentId}</p> : null}
          </Field>
        ) : errors.studentId ? <p className="field-error">{errors.studentId}</p> : null}
        {chosen ? <p className="hint">Selected: {chosen.name}</p> : null}
        <Field id="classId" label="Class">
          <select id="classId" value={v.classId} onChange={(e) => setV({ ...v, classId: e.target.value, divisionId: '' })}><option value="">Choose...</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</select>
          {errors.classId ? <p className="field-error">{errors.classId}</p> : null}
        </Field>
        <Field id="divisionId" label="Division">
          <select id="divisionId" value={v.divisionId} disabled={!v.classId} onChange={(e) => setV({ ...v, divisionId: e.target.value })}><option value="">Choose...</option>{divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          {errors.divisionId ? <p className="field-error">{errors.divisionId}</p> : null}
        </Field>
        <Field id="rollNo" label="Roll number"><input id="rollNo" value={v.rollNo} maxLength={30} onChange={(e) => setV({ ...v, rollNo: e.target.value })} />{errors.rollNo ? <p className="field-error">{errors.rollNo}</p> : null}</Field>
        {error ? <Alert>{error}</Alert> : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Enrol'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditEnrolment({ e, onCancel, onDone }: { e: Enrollment; onCancel: () => void; onDone: () => void }) {
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [divisionId, setDivisionId] = useState(e.divisionId);
  const [rollNo, setRollNo] = useState(e.rollNo);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    aapi.divisions({ classId: e.classId }).then((r) => !cancelled && setDivisions(r.items.filter((d) => !d.archived))).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [e.classId]);
  const changed = divisionId !== e.divisionId || rollNo.trim() !== e.rollNo;
  async function save() {
    if (rollNo.trim().length < 1 || rollNo.trim().length > 30) {
      setError('The roll number is 1 to 30 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await aapi.updateEnrollment(e.id, { ...(divisionId !== e.divisionId ? { divisionId } : {}), ...(rollNo.trim() !== e.rollNo ? { rollNo: rollNo.trim() } : {}) });
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }
  return (
    <Modal title={`Change ${e.student?.name ?? 'enrolment'}`} onClose={() => !busy && onCancel()}>
      <Field id="ed-div" label="Division">
        <select id="ed-div" value={divisionId} onChange={(x) => setDivisionId(x.target.value)}>{divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      </Field>
      <Field id="ed-roll" label="Roll number"><input id="ed-roll" value={rollNo} maxLength={30} onChange={(x) => setRollNo(x.target.value)} /></Field>
      <p className="hint">Moving a student takes effect at once: quizzes aimed at the old division no longer include them.</p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy || !changed}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  );
}
