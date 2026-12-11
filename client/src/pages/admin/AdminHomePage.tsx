import { useEffect, useState } from 'react';
import { aapi } from '../../app/adminApi';
import { Link } from '../../app/router';
import { STATUS_TEXT, jobTitle } from '../../core/importView';
import type { ImportJob } from '../../core/adminTypes';
import { Layout } from '../../components/Layout';
import { ToneBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';

interface Counts { departments: number; currentYear: boolean; classes: number; divisions: number; subjects: number; teachers: number; assignments: number; students: number; pending: number; latestImport: ImportJob | null }

const total = (r: PromiseSettledResult<{ total: number }>): number => (r.status === 'fulfilled' ? r.value.total : 0);

export function AdminHomePage() {
  const [c, setC] = useState<Counts | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [dep, years, cls, div, sub, tea, asg, stu, pen, imp] = await Promise.allSettled([
        aapi.departments({ pageSize: 1 }), aapi.years({ pageSize: 100 }), aapi.classes({ pageSize: 1 }), aapi.divisions({ pageSize: 1 }), aapi.subjects({ pageSize: 1 }),
        aapi.users({ role: 'TEACHER', status: 'active', pageSize: 1 }), aapi.assignments({ pageSize: 1 }), aapi.users({ role: 'STUDENT', status: 'active', pageSize: 1 }),
        aapi.users({ status: 'pending', pageSize: 1 }), aapi.imports({ pageSize: 1 }),
      ]);
      if (cancelled) return;
      setC({
        departments: total(dep), currentYear: years.status === 'fulfilled' && years.value.items.some((y) => y.isCurrent), classes: total(cls), divisions: total(div), subjects: total(sub),
        teachers: total(tea), assignments: total(asg), students: total(stu), pending: total(pen), latestImport: imp.status === 'fulfilled' ? (imp.value.items[0] ?? null) : null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!c) {
    return (
      <Layout title="Administrator">
        <Spinner label="Loading..." />
      </Layout>
    );
  }
  const steps: Array<{ done: boolean; text: string; to: string; action: string }> = [
    { done: c.departments > 0, text: `Departments (${c.departments})`, to: '/structure', action: 'Add departments' },
    { done: c.currentYear, text: 'A current academic year', to: '/structure', action: 'Set the academic year' },
    { done: c.classes > 0, text: `Classes (${c.classes})`, to: '/structure', action: 'Add classes' },
    { done: c.divisions > 0, text: `Divisions (${c.divisions})`, to: '/structure', action: 'Add divisions' },
    { done: c.subjects > 0, text: `Subjects (${c.subjects})`, to: '/structure', action: 'Add subjects' },
    { done: c.teachers > 0, text: `Teachers (${c.teachers})`, to: '/users', action: 'Create teacher accounts' },
    { done: c.assignments > 0, text: `Teaching assignments (${c.assignments})`, to: '/assignments', action: 'Assign teachers' },
    { done: c.students > 0, text: `Students (${c.students})`, to: '/imports/new', action: 'Import a class list' },
  ];
  const next = steps.find((s) => !s.done);

  return (
    <Layout title="Administrator">
      <h1>Administrator</h1>
      {c.pending > 0 ? <Alert kind="warn">{c.pending} account{c.pending === 1 ? ' is' : 's are'} waiting for your approval. <Link to="/users?status=pending">Review them</Link></Alert> : null}
      <section className="card" aria-labelledby="h-setup">
        <h2 id="h-setup">Setting up the college</h2>
        {next ? <p>Next step: <strong>{next.action}</strong>. <Link to={next.to} className="btn btn-primary">{next.action}</Link></p> : <Alert kind="ok">Everything needed to run quizzes is set up.</Alert>}
        <ol className="setup-list">
          {steps.map((s) => (
            <li key={s.text}>
              <ToneBadge tone={s.done ? 'ok' : 'warn'}>{s.done ? 'Done' : 'To do'}</ToneBadge> <Link to={s.to}>{s.text}</Link>
            </li>
          ))}
        </ol>
      </section>
      <section className="card" aria-labelledby="h-latest">
        <h2 id="h-latest">Latest import</h2>
        {c.latestImport ? (
          <p><Link to={`/imports/${c.latestImport.id}`}>{jobTitle(c.latestImport)}</Link> <ToneBadge tone={STATUS_TEXT[c.latestImport.status].tone}>{STATUS_TEXT[c.latestImport.status].text}</ToneBadge></p>
        ) : <p className="muted">No imports yet.</p>}
        <p><Link to="/imports">All imports</Link> | <Link to="/audit">Audit log</Link></p>
      </section>
      <section className="card" aria-labelledby="h-safety">
        <h2 id="h-safety">Keeping the system safe</h2>
        <ul>
          <li>Give the administrator role to as few people as possible; keep at least two, each with two-factor sign-in, so a lost phone never locks everyone out.</li>
          <li>Temporary passwords are shown or downloaded only once. Hand them out and delete the file.</li>
          <li>Do not change student groups or reissue passwords while an exam is running. Imports wait for exams by themselves.</li>
          <li>Exam-day problems are handled by the teacher in the live monitor; see the exam-day runbook.</li>
        </ul>
      </section>
    </Layout>
  );
}
