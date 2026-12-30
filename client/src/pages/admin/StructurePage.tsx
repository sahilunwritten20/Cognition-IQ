import { useEffect, useState, type ReactNode } from 'react';
import { aapi, type StructureKind } from '../../app/adminApi';
import { messageOf } from '../../app/errors';
import { normalizeCode, suggestAcademicYear, validateCodeAndName, validateDivisionName, validateYear } from '../../core/adminForms';
import type { AcademicYear, ClassItem, Department, Division, Subject } from '../../core/adminTypes';
import type { Paged } from '../../core/teacherTypes';
import { FormDialog, type FieldDef } from '../../components/FormDialog';
import { Layout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { Pager } from '../../components/Pager';
import { ToneBadge } from '../../components/badges';
import { Alert, Spinner } from '../../components/ui';

const TABS: Array<{ kind: StructureKind; label: string }> = [
  { kind: 'departments', label: 'Departments' },
  { kind: 'years', label: 'Academic years' },
  { kind: 'classes', label: 'Classes' },
  { kind: 'divisions', label: 'Divisions' },
  { kind: 'subjects', label: 'Subjects' },
];
const day = (iso: string) => iso.slice(0, 10);
const opt = <T extends { id: string }>(items: T[], label: (x: T) => string) => items.map((x) => ({ value: x.id, label: label(x) }));

interface Lookups { departments: Department[]; years: AcademicYear[]; classes: ClassItem[] }

export function StructurePage() {
  const [tab, setTab] = useState<StructureKind>('departments');
  const [showArchived, setShowArchived] = useState(false);
  const [version, setVersion] = useState(0);
  const [lookups, setLookups] = useState<Lookups>({ departments: [], years: [], classes: [] });
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([aapi.departments(), aapi.years(), aapi.classes()]).then(([d, y, c]) => !cancelled && setLookups({ departments: d.items, years: y.items, classes: c.items })).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [version]);

  const changed = (message: string) => {
    setNotice(message);
    setVersion((v) => v + 1);
  };

  return (
    <Layout title="College structure">
      <h1>College structure</h1>
      <p className="muted">Set these up in order: department, academic year, classes, divisions, subjects. Nothing is ever deleted: archiving hides an item from new choices and keeps its history.</p>
      <div className="tabs" role="tablist" aria-label="Kinds of structure">
        {TABS.map((t) => (
          <button key={t.kind} type="button" role="tab" id={`tab-${t.kind}`} aria-selected={tab === t.kind} aria-controls="tabpanel" className={tab === t.kind ? 'tab tab-active' : 'tab'} onClick={() => { setTab(t.kind); setNotice(null); }}>
            {t.label}
          </button>
        ))}
      </div>
      <div id="tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="tabpanel">
        <label className="check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          <span>Show archived items</span>
        </label>
        {notice ? <Alert kind="ok">{notice}</Alert> : null}
        {tab === 'departments' ? <DepartmentsTab showArchived={showArchived} version={version} onChanged={changed} /> : null}
        {tab === 'years' ? <YearsTab showArchived={showArchived} version={version} onChanged={changed} /> : null}
        {tab === 'classes' ? <ClassesTab showArchived={showArchived} version={version} lookups={lookups} onChanged={changed} /> : null}
        {tab === 'divisions' ? <DivisionsTab showArchived={showArchived} version={version} lookups={lookups} onChanged={changed} /> : null}
        {tab === 'subjects' ? <SubjectsTab showArchived={showArchived} version={version} lookups={lookups} onChanged={changed} /> : null}
      </div>
    </Layout>
  );
}

// ------------------------------------------------------------------------------------------------------------------ shared pieces
interface TabProps { showArchived: boolean; version: number; onChanged: (message: string) => void }

function useStructureList<T>(loader: (p: Record<string, string | number | boolean | undefined>) => Promise<Paged<T>>, params: Record<string, string | undefined>, showArchived: boolean, version: number) {
  const [data, setData] = useState<Paged<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const key = JSON.stringify(params);
  useEffect(() => setPage(1), [key, showArchived]);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    loader({ ...params, includeArchived: showArchived, page, pageSize: 100 })
      .then((r) => !cancelled && setData(r))
      .catch((e: unknown) => !cancelled && setError(messageOf(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, showArchived, page, version]);
  return { data, error, page, setPage };
}

function ListShell<T extends { id: string; archived: boolean }>({ state, head, row, empty, onAdd, addLabel, filters }: {
  state: { data: Paged<T> | null; error: string | null; page: number; setPage: (p: number) => void };
  head: string[];
  row: (item: T) => ReactNode;
  empty: string;
  onAdd: () => void;
  addLabel: string;
  filters?: ReactNode;
}) {
  return (
    <>
      <div className="page-head">
        <div className="filters">{filters}</div>
        <button type="button" className="btn btn-primary" onClick={onAdd}>{addLabel}</button>
      </div>
      {state.error ? <Alert>{state.error}</Alert> : null}
      {!state.data && !state.error ? <Spinner /> : null}
      {state.data && state.data.items.length === 0 ? <p className="muted">{empty}</p> : null}
      {state.data && state.data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{state.data.items.map((i) => <tr key={i.id} className={i.archived ? 'row-muted' : ''}>{row(i)}</tr>)}</tbody>
          </table>
        </div>
      ) : null}
      {state.data ? <Pager page={state.data.page} pageSize={state.data.pageSize} total={state.data.total} onPage={state.setPage} /> : null}
    </>
  );
}

function ArchiveButton({ kind, id, name, onChanged }: { kind: StructureKind; id: string; name: string; onChanged: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      await aapi.archive(kind, id);
      setOpen(false);
      onChanged(`${name} archived.`);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="btn btn-quiet" onClick={() => setOpen(true)}>Archive</button>
      {open ? (
        <Modal title={`Archive ${name}?`} onClose={() => !busy && setOpen(false)}>
          <p>It will no longer be offered when creating new things. Everything already linked to it, and its history, stays as it is.</p>
          {error ? <Alert>{error}</Alert> : null}
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={() => void go()} disabled={busy}>{busy ? 'Archiving...' : 'Archive'}</button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
const ArchivedBadge = ({ archived }: { archived: boolean }) => (archived ? <ToneBadge tone="idle">Archived</ToneBadge> : null);

const nameField: FieldDef = { key: 'name', label: 'Name', maxLength: 120 };
const codeField: FieldDef = { key: 'code', label: 'Code', hint: 'Short and unique, for example CS. Capitals are added for you.', maxLength: 20 };

// ------------------------------------------------------------------------------------------------------------------ the five kinds
function DepartmentsTab({ showArchived, version, onChanged }: TabProps) {
  const state = useStructureList(aapi.departments, {}, showArchived, version);
  const [dialog, setDialog] = useState<{ edit: Department | null } | null>(null);
  return (
    <>
      <ListShell state={state} head={['Code', 'Name', 'Status']} empty="No departments yet. Add the first one." addLabel="Add a department" onAdd={() => setDialog({ edit: null })}
        row={(d) => (<>
          <td>{d.code}</td><td>{d.name}</td><td><ArchivedBadge archived={d.archived} /></td>
          <td className="actions-cell">{!d.archived ? <><button type="button" className="btn btn-quiet" onClick={() => setDialog({ edit: d })}>Rename</button><ArchiveButton kind="departments" id={d.id} name={d.name} onChanged={onChanged} /></> : null}</td>
        </>)} />
      {dialog ? (
        <FormDialog title={dialog.edit ? `Rename ${dialog.edit.name}` : 'Add a department'} fields={dialog.edit ? [nameField] : [codeField, nameField]} initial={{ code: '', name: dialog.edit?.name ?? '' }}
          validate={(v) => validateCodeAndName({ code: v.code, name: v.name ?? '' }, !dialog.edit)} submitLabel="Save" onCancel={() => setDialog(null)}
          onSubmit={async (v) => {
            if (dialog.edit) await aapi.update('departments', dialog.edit.id, { name: (v.name ?? '').trim() });
            else await aapi.create('departments', { code: normalizeCode(v.code ?? ''), name: (v.name ?? '').trim() });
            setDialog(null);
            onChanged('Saved.');
          }} />
      ) : null}
    </>
  );
}

function YearsTab({ showArchived, version, onChanged }: TabProps) {
  const state = useStructureList(aapi.years, {}, showArchived, version);
  const [dialog, setDialog] = useState<{ edit: AcademicYear | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const suggestion = suggestAcademicYear(new Date());
  return (
    <>
      {error ? <Alert>{error}</Alert> : null}
      <ListShell state={state} head={['Year', 'Starts', 'Ends', 'Status']} empty="No academic years yet. Add the current one." addLabel="Add an academic year" onAdd={() => setDialog({ edit: null })}
        row={(y) => (<>
          <td>{y.label}</td><td>{day(y.startDate)}</td><td>{day(y.endDate)}</td>
          <td>{y.isCurrent ? <ToneBadge tone="ok">Current year</ToneBadge> : <ArchivedBadge archived={y.archived} />}</td>
          <td className="actions-cell">{!y.archived ? <>
            {!y.isCurrent ? <button type="button" className="btn btn-quiet" onClick={() => void (async () => { setError(null); try { await aapi.setCurrentYear(y.id); onChanged(`${y.label} is now the current year.`); } catch (e) { setError(messageOf(e)); } })()}>Make current</button> : null}
            <button type="button" className="btn btn-quiet" onClick={() => setDialog({ edit: y })}>Change dates</button>
            {!y.isCurrent ? <ArchiveButton kind="years" id={y.id} name={y.label} onChanged={onChanged} /> : null}
          </> : null}</td>
        </>)} />
      {dialog ? (
        <FormDialog title={dialog.edit ? `Dates of ${dialog.edit.label}` : 'Add an academic year'} intro={dialog.edit ? undefined : 'The Indian academic year runs from June to May. The suggestion below follows today\'s date.'}
          fields={[...(dialog.edit ? [] : [{ key: 'label', label: 'Label', hint: 'For example 2026-27', maxLength: 20 }]), { key: 'startDate', label: 'Starts', type: 'date' as const }, { key: 'endDate', label: 'Ends', type: 'date' as const }]}
          initial={dialog.edit ? { startDate: day(dialog.edit.startDate), endDate: day(dialog.edit.endDate) } : { label: suggestion.label, startDate: suggestion.startDate, endDate: suggestion.endDate }}
          validate={(v) => validateYear({ label: v.label ?? '', startDate: v.startDate ?? '', endDate: v.endDate ?? '' }, !dialog.edit)} submitLabel="Save" onCancel={() => setDialog(null)}
          onSubmit={async (v) => {
            if (dialog.edit) await aapi.update('years', dialog.edit.id, { startDate: v.startDate, endDate: v.endDate });
            else await aapi.create('years', { label: (v.label ?? '').trim(), startDate: v.startDate, endDate: v.endDate });
            setDialog(null);
            onChanged('Saved.');
          }} />
      ) : null}
    </>
  );
}

function ClassesTab({ showArchived, version, lookups, onChanged }: TabProps & { lookups: Lookups }) {
  const [deptFilter, setDeptFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const state = useStructureList(aapi.classes, { departmentId: deptFilter || undefined, academicYearId: yearFilter || undefined }, showArchived, version);
  const [dialog, setDialog] = useState<{ edit: ClassItem | null } | null>(null);
  const dept = (id: string) => lookups.departments.find((d) => d.id === id)?.code ?? '?';
  const year = (id: string) => lookups.years.find((y) => y.id === id)?.label ?? '?';
  return (
    <>
      <ListShell state={state} head={['Code', 'Name', 'Department', 'Year', 'Status']} empty="No classes yet." addLabel="Add a class" onAdd={() => setDialog({ edit: null })}
        filters={<>
          <label>Department<select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}><option value="">All</option>{lookups.departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
          <label>Year<select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}><option value="">All</option>{lookups.years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></label>
        </>}
        row={(c) => (<>
          <td>{c.code}</td><td>{c.name}</td><td>{dept(c.departmentId)}</td><td>{year(c.academicYearId)}</td><td><ArchivedBadge archived={c.archived} /></td>
          <td className="actions-cell">{!c.archived ? <><button type="button" className="btn btn-quiet" onClick={() => setDialog({ edit: c })}>Rename</button><ArchiveButton kind="classes" id={c.id} name={c.name} onChanged={onChanged} /></> : null}</td>
        </>)} />
      {dialog ? (
        <FormDialog title={dialog.edit ? `Rename ${dialog.edit.name}` : 'Add a class'}
          fields={dialog.edit ? [nameField] : [
            { key: 'departmentId', label: 'Department', type: 'select', options: opt(lookups.departments.filter((d) => !d.archived), (d) => `${d.code} - ${d.name}`) },
            { key: 'academicYearId', label: 'Academic year', type: 'select', options: opt(lookups.years.filter((y) => !y.archived), (y) => y.label) },
            codeField, { ...nameField, hint: 'For example First Year BSc Computer Science' }]}
          initial={{ departmentId: deptFilter, academicYearId: lookups.years.find((y) => y.isCurrent)?.id ?? '', code: '', name: dialog.edit?.name ?? '' }}
          validate={(v) => ({ ...validateCodeAndName({ code: v.code, name: v.name ?? '' }, !dialog.edit), ...(dialog.edit ? {} : { ...(v.departmentId ? {} : { departmentId: 'Choose the department.' }), ...(v.academicYearId ? {} : { academicYearId: 'Choose the academic year.' }) }) })}
          submitLabel="Save" onCancel={() => setDialog(null)}
          onSubmit={async (v) => {
            if (dialog.edit) await aapi.update('classes', dialog.edit.id, { name: (v.name ?? '').trim() });
            else await aapi.create('classes', { departmentId: v.departmentId, academicYearId: v.academicYearId, code: normalizeCode(v.code ?? ''), name: (v.name ?? '').trim() });
            setDialog(null);
            onChanged('Saved.');
          }} />
      ) : null}
    </>
  );
}

function DivisionsTab({ showArchived, version, lookups, onChanged }: TabProps & { lookups: Lookups }) {
  const [classFilter, setClassFilter] = useState('');
  const state = useStructureList(aapi.divisions, { classId: classFilter || undefined }, showArchived, version);
  const [dialog, setDialog] = useState<{ edit: Division | null } | null>(null);
  const cls = (id: string) => lookups.classes.find((c) => c.id === id);
  return (
    <>
      <ListShell state={state} head={['Division', 'Class', 'Status']} empty="No divisions yet. Every class needs at least one (for example A)." addLabel="Add a division" onAdd={() => setDialog({ edit: null })}
        filters={<label>Class<select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}><option value="">All</option>{lookups.classes.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>}
        row={(d) => (<>
          <td>{d.name}</td><td>{cls(d.classId)?.code ?? '?'}</td><td><ArchivedBadge archived={d.archived} /></td>
          <td className="actions-cell">{!d.archived ? <><button type="button" className="btn btn-quiet" onClick={() => setDialog({ edit: d })}>Rename</button><ArchiveButton kind="divisions" id={d.id} name={`division ${d.name}`} onChanged={onChanged} /></> : null}</td>
        </>)} />
      {dialog ? (
        <FormDialog title={dialog.edit ? `Rename division ${dialog.edit.name}` : 'Add a division'}
          fields={dialog.edit ? [{ key: 'name', label: 'Division name', maxLength: 20 }] : [{ key: 'classId', label: 'Class', type: 'select', options: opt(lookups.classes.filter((c) => !c.archived), (c) => `${c.code} - ${c.name}`) }, { key: 'name', label: 'Division name', hint: 'For example A', maxLength: 20 }]}
          initial={{ classId: classFilter, name: dialog.edit?.name ?? '' }}
          validate={(v) => ({ ...validateDivisionName(v.name ?? ''), ...(dialog.edit || v.classId ? {} : { classId: 'Choose the class.' }) })}
          submitLabel="Save" onCancel={() => setDialog(null)}
          onSubmit={async (v) => {
            if (dialog.edit) await aapi.update('divisions', dialog.edit.id, { name: (v.name ?? '').trim() });
            else await aapi.create('divisions', { classId: v.classId, name: (v.name ?? '').trim() });
            setDialog(null);
            onChanged('Saved.');
          }} />
      ) : null}
    </>
  );
}

function SubjectsTab({ showArchived, version, lookups, onChanged }: TabProps & { lookups: Lookups }) {
  const [deptFilter, setDeptFilter] = useState('');
  const state = useStructureList(aapi.subjects, { departmentId: deptFilter || undefined }, showArchived, version);
  const [dialog, setDialog] = useState<{ edit: Subject | null } | null>(null);
  const dept = (id: string) => lookups.departments.find((d) => d.id === id)?.code ?? '?';
  return (
    <>
      <ListShell state={state} head={['Code', 'Name', 'Department', 'Status']} empty="No subjects yet." addLabel="Add a subject" onAdd={() => setDialog({ edit: null })}
        filters={<label>Department<select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}><option value="">All</option>{lookups.departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>}
        row={(s) => (<>
          <td>{s.code}</td><td>{s.name}</td><td>{dept(s.departmentId)}</td><td><ArchivedBadge archived={s.archived} /></td>
          <td className="actions-cell">{!s.archived ? <><button type="button" className="btn btn-quiet" onClick={() => setDialog({ edit: s })}>Rename</button><ArchiveButton kind="subjects" id={s.id} name={s.name} onChanged={onChanged} /></> : null}</td>
        </>)} />
      {dialog ? (
        <FormDialog title={dialog.edit ? `Rename ${dialog.edit.name}` : 'Add a subject'}
          fields={dialog.edit ? [nameField] : [{ key: 'departmentId', label: 'Department', type: 'select', options: opt(lookups.departments.filter((d) => !d.archived), (d) => `${d.code} - ${d.name}`) }, codeField, nameField]}
          initial={{ departmentId: deptFilter, code: '', name: dialog.edit?.name ?? '' }}
          validate={(v) => ({ ...validateCodeAndName({ code: v.code, name: v.name ?? '' }, !dialog.edit), ...(dialog.edit || v.departmentId ? {} : { departmentId: 'Choose the department.' }) })}
          submitLabel="Save" onCancel={() => setDialog(null)}
          onSubmit={async (v) => {
            if (dialog.edit) await aapi.update('subjects', dialog.edit.id, { name: (v.name ?? '').trim() });
            else await aapi.create('subjects', { departmentId: v.departmentId, code: normalizeCode(v.code ?? ''), name: (v.name ?? '').trim() });
            setDialog(null);
            onChanged('Saved.');
          }} />
      ) : null}
    </>
  );
}
