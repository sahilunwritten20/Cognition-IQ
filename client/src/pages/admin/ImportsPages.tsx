import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { aapi } from '../../app/adminApi';
import { saveTextFile } from '../../app/download';
import { messageOf } from '../../app/errors';
import { Link, navigate } from '../../app/router';
import type { AcademicYear, ClassItem, Division, ImportJob, ImportPreview, ImportRow, RowStatus } from '../../core/adminTypes';
import { formatDateTime } from '../../core/format';
import { STATUS_TEXT, buildReissue, canCancel, canConfirm, canRetry, credentialsState, isActive, jobTitle, needsSkipInvalid, precheckCsv, type ReissueDraft } from '../../core/importView';
import type { Paged } from '../../core/teacherTypes';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { ToneBadge } from '../../components/badges';
import { Alert, Field, Spinner } from '../../components/ui';

const ROW_TONE: Record<RowStatus, 'ok' | 'warn' | 'bad' | 'idle'> = { ready: 'idle', invalid: 'bad', done: 'ok', failed: 'bad' };
const ROW_TEXT: Record<RowStatus, string> = { ready: 'Ready', invalid: 'Problem', done: 'Done', failed: 'Failed' };

// ------------------------------------------------------------------------------------------------------------------ the list
export function ImportsListPage() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<ImportJob> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    aapi.imports({ page, pageSize: 25 }).then((r) => !cancelled && setData(r)).catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
  }, [page]);
  return (
    <Layout title="Imports">
      <div className="page-head">
        <h1>Imports</h1>
        <div className="form-actions">
          <Link to="/imports/reissue" className="btn">Reissue passwords</Link>
          <Link to="/imports/new" className="btn btn-primary">New student import</Link>
        </div>
      </div>
      <p className="muted">Import a class list to create student accounts and enrol them. Each student gets a temporary password that you download once and hand out; students must choose their own at the first sign-in.</p>
      {error ? <Alert>{error}</Alert> : null}
      {!data && !error ? <Spinner /> : null}
      {data && data.items.length === 0 ? <p className="muted">No imports yet.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Imports</caption>
            <thead><tr><th scope="col">Job</th><th scope="col">Status</th><th scope="col">Students</th><th scope="col">Started</th></tr></thead>
            <tbody>
              {data.items.map((j) => {
                const s = STATUS_TEXT[j.status];
                return (
                  <tr key={j.id}>
                    <td><Link to={`/imports/${j.id}`}>{jobTitle(j)}</Link></td>
                    <td><ToneBadge tone={s.tone}>{s.text}</ToneBadge></td>
                    <td>{j.counts.done} of {j.counts.total}{j.counts.failed > 0 ? `, ${j.counts.failed} failed` : ''}{j.counts.invalid > 0 ? `, ${j.counts.invalid} with problems` : ''}</td>
                    <td>{formatDateTime(j.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {data ? <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
    </Layout>
  );
}

// ------------------------------------------------------------------------------------------------------------------ upload and check
export function ImportNewPage() {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [yearId, setYearId] = useState('');
  const [file, setFile] = useState<{ name: string; text: string; bytes: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [rows, setRows] = useState(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [skip, setSkip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    aapi.years().then((r) => {
      if (cancelled) return;
      const open = r.items.filter((y) => !y.archived);
      setYears(open);
      setYearId(open.find((y) => y.isCurrent)?.id ?? '');
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setPreview(null);
    setError(null);
    if (!f) {
      setFile(null);
      return;
    }
    const text = await f.text();
    const c = precheckCsv(text, f.size);
    setFile({ name: f.name, text, bytes: f.size });
    setProblems(c.problems);
    setRows(c.rows);
  }
  async function downloadTemplate() {
    try {
      saveTextFile('student-import-template.csv', await aapi.importTemplate());
    } catch (e) {
      setError(messageOf(e));
    }
  }
  async function check(e: FormEvent) {
    e.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPreview(await aapi.uploadStudents(file.text, { academicYearId: yearId || undefined, fileName: file.name }));
      setSkip(false);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await aapi.confirmImport(preview.job.id, skip);
      navigate(`/imports/${preview.job.id}`);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }
  async function discard() {
    if (!preview) return;
    setBusy(true);
    try {
      await aapi.cancelImport(preview.job.id);
      setPreview(null);
      setFile(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  const j = preview?.job;

  return (
    <Layout title="New student import">
      <p><Link to="/imports">Back to imports</Link></p>
      <h1>New student import</h1>
      {!preview ? (
        <form className="card form-grid" onSubmit={(e) => void check(e)} noValidate>
          <h2>1. Prepare the file</h2>
          <p>Use the template: one student per line with <code>loginId, name, rollNo, departmentCode, classCode, divisionName</code>. The department, class and division must already exist (College structure). Save from Excel as <strong>CSV UTF-8</strong> so Marathi and Hindi names are kept.</p>
          <div><button type="button" className="btn" onClick={() => void downloadTemplate()}>Download the template</button></div>
          <h2>2. Choose the academic year and the file</h2>
          <Field id="year" label="Academic year" hint="Students are enrolled in classes of this year.">
            <select id="year" value={yearId} onChange={(e) => setYearId(e.target.value)}>
              <option value="">The current year</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.label}{y.isCurrent ? ' (current)' : ''}</option>)}
            </select>
          </Field>
          <Field id="csv" label="The class list (CSV file)"><input id="csv" type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e)} /></Field>
          {file && problems.length === 0 ? <Alert kind="ok">{file.name}: {rows} student{rows === 1 ? '' : 's'} found. Press "Check the file" to see what will happen. Nothing is created yet.</Alert> : null}
          {file && problems.length > 0 ? <Alert><strong>Fix the file first:</strong><ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul></Alert> : null}
          {error ? <Alert>{error}</Alert> : null}
          <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={!file || problems.length > 0 || busy}>{busy ? 'Checking...' : 'Check the file'}</button></div>
        </form>
      ) : j ? (
        <>
          <section className="card" aria-labelledby="h-check">
            <h2 id="h-check">3. Check the result: nothing has been created yet</h2>
            <div className="stats" aria-label="Summary">
              <div className="stat"><span className="stat-n">{j.counts.total}</span><span>Students in the file</span></div>
              <div className="stat"><span className="stat-n">{j.counts.ready}</span><span>Ready to import</span></div>
              <div className={j.counts.invalid > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{j.counts.invalid}</span><span>With problems</span></div>
            </div>
            {preview.problems.length > 0 ? (
              <>
                <h3>Problems</h3>
                <div className="table-wrap"><table className="table"><caption className="sr-only">Rows with problems</caption>
                  <thead><tr><th scope="col">Line</th><th scope="col">Login ID</th><th scope="col">Problem</th></tr></thead>
                  <tbody>{preview.problems.map((r) => <tr key={r.line}><td>{r.line}</td><td>{r.loginId}</td><td>{r.errors.join('; ')}</td></tr>)}</tbody></table></div>
                {j.counts.invalid > preview.problems.length ? <p className="hint">Showing the first {preview.problems.length} of {j.counts.invalid}. Fix the file and check it again to see the rest.</p> : null}
              </>
            ) : null}
            {preview.sample.length > 0 ? (
              <>
                <h3>A sample of what will happen</h3>
                <div className="table-wrap"><table className="table"><caption className="sr-only">Sample rows</caption>
                  <thead><tr><th scope="col">Line</th><th scope="col">Login ID</th><th scope="col">Name</th><th scope="col">Roll</th><th scope="col">Class</th><th scope="col">Division</th><th scope="col">Action</th></tr></thead>
                  <tbody>{preview.sample.map((r) => <tr key={r.line}><td>{r.line}</td><td>{r.loginId}</td><td>{r.name}</td><td>{r.rollNo}</td><td>{r.classCode}</td><td>{r.divisionName}</td><td>{r.action ?? ''}</td></tr>)}</tbody></table></div>
              </>
            ) : null}
            {needsSkipInvalid(j) ? (
              <label className="check"><input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /><span>Import the {j.counts.ready} good rows and skip the {j.counts.invalid} with problems (I will import those again after fixing them).</span></label>
            ) : null}
            {error ? <Alert>{error}</Alert> : null}
            <div className="form-actions">
              <button type="button" className="btn btn-primary" disabled={busy || !canConfirm(j) || (needsSkipInvalid(j) && !skip)} onClick={() => void confirm()}>{busy ? 'Working...' : `Create ${j.counts.ready} accounts`}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => void discard()}>Discard and start again</button>
            </div>
            {needsSkipInvalid(j) && !skip ? <p className="hint">To continue, either skip the rows with problems (tick the box above) or discard this check, fix the file, and upload it again.</p> : null}
          </section>
        </>
      ) : null}
    </Layout>
  );
}

// ------------------------------------------------------------------------------------------------------------------ one job
export function ImportJobPage({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<ImportJob | null>(null);
  const [rows, setRows] = useState<Paged<ImportRow> | null>(null);
  const [rowStatus, setRowStatus] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState(false);
  const [confirmExport, setConfirmExport] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadJob = useCallback(async (): Promise<ImportJob | null> => {
    try {
      const j = await aapi.importJob(jobId);
      setJob(j);
      setError(null);
      return j;
    } catch (e) {
      setError(messageOf(e));
      return null;
    }
  }, [jobId]);
  const loadRows = useCallback(async () => {
    try {
      setRows(await aapi.importRows(jobId, { status: rowStatus, page, pageSize: 50 }));
    } catch (e) {
      setError(messageOf(e));
    }
  }, [jobId, rowStatus, page]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const tick = async () => {
      const j = await loadJob();
      if (cancelled) return;
      if (j && isActive(j)) timer = window.setTimeout(() => void tick(), 3000); // still running: look again in a few seconds
      if (j) void loadRows();
    };
    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadJob, loadRows]);

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await fn();
      setNotice(done);
      await loadJob();
      await loadRows();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    if (!job) return;
    setBusy(true);
    setExportError(null);
    try {
      saveTextFile(`passwords-${job.id}.csv`, await aapi.exportCredentials(job.id));
      setConfirmExport(false);
      setNotice('The passwords were saved to your downloads. Hand them out, then delete the file.');
      await loadJob();
    } catch (e) {
      setExportError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (!job) {
    return (
      <Layout title="Import">
        {error ? <Alert>{error}</Alert> : <Spinner />}
        <Link to="/imports">Back to imports</Link>
      </Layout>
    );
  }
  const s = STATUS_TEXT[job.status];
  const creds = credentialsState(job, Date.now());

  return (
    <Layout title={jobTitle(job)}>
      <p><Link to="/imports">Back to imports</Link></p>
      <div className="page-head">
        <h1>{jobTitle(job)}</h1>
        <ToneBadge tone={s.tone}>{s.text}</ToneBadge>
      </div>
      {job.reason ? <p className="muted">Reason: {job.reason}</p> : null}
      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {isActive(job) ? <Alert kind="info">This is working in the background. This page updates by itself. If an exam is running, imports wait until it is over.</Alert> : null}

      <div className="stats" aria-label="Progress">
        <div className="stat"><span className="stat-n">{job.counts.total}</span><span>In the job</span></div>
        <div className="stat"><span className="stat-n">{job.counts.done}</span><span>Done</span></div>
        <div className={job.counts.failed > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{job.counts.failed}</span><span>Failed</span></div>
        <div className={job.counts.invalid > 0 ? 'stat stat-warn' : 'stat'}><span className="stat-n">{job.counts.invalid}</span><span>With problems</span></div>
        <div className="stat"><span className="stat-n">{job.counts.ready}</span><span>Waiting</span></div>
      </div>

      <div className="form-actions">
        {job.status === 'validated' ? (
          <>
            {needsSkipInvalid(job) ? <label className="check"><input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /><span>Skip the {job.counts.invalid} rows with problems</span></label> : null}
            <button type="button" className="btn btn-primary" disabled={busy || !canConfirm(job) || (needsSkipInvalid(job) && !skip)} onClick={() => void act(() => aapi.confirmImport(job.id, skip), 'Confirmed. The job is running.')}>Confirm: create the accounts</button>
          </>
        ) : null}
        {canRetry(job) ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act(() => aapi.retryImport(job.id), 'Trying the failed rows again.')}>Retry the failed rows</button> : null}
        {canCancel(job) ? <button type="button" className="btn" disabled={busy} onClick={() => void act(() => aapi.cancelImport(job.id), 'Cancelled.')}>Cancel the job</button> : null}
      </div>

      <section className="card" aria-labelledby="h-creds">
        <h2 id="h-creds">Temporary passwords</h2>
        <p>{creds.text}</p>
        {creds.kind === 'available' ? (
          <button type="button" className="btn btn-primary" onClick={() => { setExportError(null); setConfirmExport(true); }}>Download the passwords (once)</button>
        ) : null}
        {creds.kind === 'exported' || creds.kind === 'expired' || creds.kind === 'purged' ? <Link to="/imports/reissue" className="btn">Reissue passwords</Link> : null}
      </section>

      <div className="filters">
        <label>Show rows
          <select value={rowStatus} onChange={(e) => { setRowStatus(e.target.value); setPage(1); }}>
            <option value="">All</option><option value="done">Done</option><option value="failed">Failed</option><option value="invalid">With problems</option><option value="ready">Waiting</option>
          </select>
        </label>
      </div>
      {rows && rows.items.length === 0 ? <p className="muted">No rows in this view.</p> : null}
      {rows && rows.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Rows of the job</caption>
            <thead><tr><th scope="col">Line</th><th scope="col">Login ID</th><th scope="col">Name</th><th scope="col">Roll</th><th scope="col">Class</th><th scope="col">Division</th><th scope="col">Result</th></tr></thead>
            <tbody>
              {rows.items.map((r) => (
                <tr key={r.line}>
                  <td>{r.line}</td><td>{r.loginId}</td><td>{r.name}</td><td>{r.rollNo}</td><td>{r.classCode}</td><td>{r.divisionName}</td>
                  <td><ToneBadge tone={ROW_TONE[r.status]}>{ROW_TEXT[r.status]}</ToneBadge>{r.errors.length > 0 || r.message ? <div className="small">{[...r.errors, r.message ?? ''].filter(Boolean).join('; ')}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {rows ? <Pager page={rows.page} pageSize={rows.pageSize} total={rows.total} onPage={setPage} /> : null}

      {confirmExport ? (
        <Modal title="Download the temporary passwords" onClose={() => !busy && setConfirmExport(false)}>
          <p><strong>You can do this only once.</strong> The passwords are removed from the system as soon as the file is created.</p>
          <ul>
            <li>Save the file somewhere private, not in a shared folder or email.</li>
            <li>Hand each student their own password; delete the file afterwards.</li>
            <li>If the file is lost, use "Reissue passwords": the old ones stop working.</li>
          </ul>
          {exportError ? <Alert>{exportError}</Alert> : null}
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => setConfirmExport(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => void download()} disabled={busy}>{busy ? 'Preparing...' : 'Download now'}</button>
          </div>
        </Modal>
      ) : null}
    </Layout>
  );
}

// ------------------------------------------------------------------------------------------------------------------ reissue passwords
export function ImportReissuePage() {
  const [d, setD] = useState<ReissueDraft>({ scope: 'class', importJobId: '', classId: '', divisionId: '', loginsText: '', reason: '' });
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([aapi.classes(), aapi.imports({ pageSize: 50 })]).then(([c, j]) => {
      if (cancelled) return;
      setClasses(c.items.filter((x) => !x.archived));
      setJobs(j.items.filter((x) => x.type === 'students' && (x.status === 'completed' || x.status === 'completed_with_errors')));
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (d.scope !== 'division' || !d.classId) {
      setDivisions([]);
      return;
    }
    let cancelled = false;
    aapi.divisions({ classId: d.classId }).then((r) => !cancelled && setDivisions(r.items.filter((x) => !x.archived))).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [d.scope, d.classId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const built = buildReissue(d);
    setErrors(built.errors);
    setError(null);
    if (!built.body) return;
    setBusy(true);
    try {
      const r = await aapi.reissuePasswords(built.body);
      navigate(`/imports/${r.job.id}`);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }
  const scopes: Array<[ReissueDraft['scope'], string]> = [['class', 'A whole class'], ['division', 'One division'], ['import', 'Everyone from an earlier import'], ['logins', 'Specific students (login IDs)']];
  return (
    <Layout title="Reissue passwords">
      <p><Link to="/imports">Back to imports</Link></p>
      <h1>Reissue passwords</h1>
      <Alert kind="warn">The students' <strong>current passwords stop working</strong> and each gets a new temporary one, which they must replace at the next sign-in. Do not do this while their exam is running.</Alert>
      <form className="card form-grid" onSubmit={(e) => void submit(e)} noValidate>
        <fieldset className="check-list">
          <legend>For whom</legend>
          {scopes.map(([v, label]) => <label key={v} className="check"><input type="radio" name="scope" checked={d.scope === v} onChange={() => setD({ ...d, scope: v })} /><span>{label}</span></label>)}
        </fieldset>
        {d.scope === 'class' || d.scope === 'division' ? (
          <Field id="rc-class" label="Class">
            <select id="rc-class" value={d.classId} onChange={(e) => setD({ ...d, classId: e.target.value, divisionId: '' })}><option value="">Choose...</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</select>
            {errors.classId ? <p className="field-error">{errors.classId}</p> : null}
          </Field>
        ) : null}
        {d.scope === 'division' ? (
          <Field id="rc-div" label="Division">
            <select id="rc-div" value={d.divisionId} disabled={!d.classId} onChange={(e) => setD({ ...d, divisionId: e.target.value })}><option value="">Choose...</option>{divisions.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            {errors.divisionId ? <p className="field-error">{errors.divisionId}</p> : null}
          </Field>
        ) : null}
        {d.scope === 'import' ? (
          <Field id="rc-import" label="Earlier import">
            <select id="rc-import" value={d.importJobId} onChange={(e) => setD({ ...d, importJobId: e.target.value })}><option value="">Choose...</option>{jobs.map((j) => <option key={j.id} value={j.id}>{jobTitle(j)} ({formatDateTime(j.createdAt)})</option>)}</select>
            {errors.importJobId ? <p className="field-error">{errors.importJobId}</p> : null}
          </Field>
        ) : null}
        {d.scope === 'logins' ? (
          <Field id="rc-logins" label="Login IDs" hint="One per line, or separated by commas.">
            <textarea id="rc-logins" rows={5} value={d.loginsText} onChange={(e) => setD({ ...d, loginsText: e.target.value })} />
            {errors.loginsText ? <p className="field-error">{errors.loginsText}</p> : null}
          </Field>
        ) : null}
        <Field id="rc-reason" label="Reason (kept in the audit log)">
          <textarea id="rc-reason" rows={2} value={d.reason} maxLength={500} onChange={(e) => setD({ ...d, reason: e.target.value })} />
          {errors.reason ? <p className="field-error">{errors.reason}</p> : null}
        </Field>
        {error ? <Alert>{error}</Alert> : null}
        <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Checking...' : 'Check and continue'}</button></div>
        <p className="hint">The next page shows who is affected. Nothing changes until you confirm it there.</p>
      </form>
    </Layout>
  );
}
