import { http } from './api';
import type { AcademicYear, AdminAssignment, AuditEntry, ClassItem, Department, Division, Enrollment, ImportJob, ImportPreview, ImportRow, Subject } from '../core/adminTypes';
import type { Paged } from '../core/teacherTypes';
import type { PublicUser } from '../core/types';

const enc = encodeURIComponent;
type Params = Record<string, string | number | boolean | undefined>;
const qs = (p: Params = {}): string => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
};
const post = <T>(path: string, body: unknown = {}) => http.request<T>('POST', path, { body });
const patch = <T>(path: string, body: unknown) => http.request<T>('PATCH', path, { body });
const get = <T>(path: string, p?: Params) => http.request<T>('GET', `${path}${qs(p)}`);

export type StructureKind = 'departments' | 'years' | 'classes' | 'divisions' | 'subjects';

/** Administrator endpoints (SUPER_ADMIN only: the server enforces it on every one). */
export const aapi = {
  // ---- people
  users: (p: Params) => get<Paged<PublicUser>>('/admin/users', p),
  createUser: (body: unknown) => post<{ user: PublicUser; temporaryPassword: string }>('/admin/users', body),
  approveUser: (id: string) => post<{ user: PublicUser }>(`/admin/users/${enc(id)}/approve`),
  rejectUser: (id: string, reason?: string) => post<{ user: PublicUser }>(`/admin/users/${enc(id)}/reject`, reason ? { reason } : {}),
  deactivateUser: (id: string, reason?: string) => post<{ user: PublicUser }>(`/admin/users/${enc(id)}/deactivate`, reason ? { reason } : {}),
  activateUser: (id: string) => post<{ user: PublicUser }>(`/admin/users/${enc(id)}/activate`),
  resetTwoFactor: (id: string, reason: string) => post<{ user: PublicUser }>(`/admin/users/${enc(id)}/reset-2fa`, { reason }),
  resetPassword: (id: string) => post<{ user: PublicUser; temporaryPassword: string }>(`/admin/users/${enc(id)}/reset-password`),
  setStaffDepartment: (id: string, departmentId: string | null) => patch<{ user: PublicUser }>(`/academics/staff/${enc(id)}/department`, { departmentId }),

  // ---- college structure
  departments: (p: Params = {}) => get<Paged<Department>>('/academics/departments', { pageSize: 100, ...p }),
  years: (p: Params = {}) => get<Paged<AcademicYear>>('/academics/years', { pageSize: 100, ...p }),
  classes: (p: Params = {}) => get<Paged<ClassItem>>('/academics/classes', { pageSize: 100, ...p }),
  divisions: (p: Params = {}) => get<Paged<Division>>('/academics/divisions', { pageSize: 100, ...p }),
  subjects: (p: Params = {}) => get<Paged<Subject>>('/academics/subjects', { pageSize: 100, ...p }),
  create: <T>(kind: StructureKind, body: unknown) => post<T>(`/academics/${kind}`, body),
  update: <T>(kind: StructureKind, id: string, body: unknown) => patch<T>(`/academics/${kind}/${enc(id)}`, body),
  archive: (kind: StructureKind, id: string) => post<unknown>(`/academics/${kind}/${enc(id)}/archive`),
  setCurrentYear: (id: string) => post<AcademicYear>(`/academics/years/${enc(id)}/set-current`),

  enrollments: (p: Params) => get<Paged<Enrollment>>('/academics/enrollments', p),
  createEnrollment: (body: unknown) => post<Enrollment>('/academics/enrollments', body),
  updateEnrollment: (id: string, body: unknown) => patch<Enrollment>(`/academics/enrollments/${enc(id)}`, body),
  assignments: (p: Params) => get<Paged<AdminAssignment>>('/academics/teaching-assignments', p),
  createAssignment: (body: unknown) => post<AdminAssignment>('/academics/teaching-assignments', body),
  revokeAssignment: (id: string) => post<AdminAssignment>(`/academics/teaching-assignments/${enc(id)}/revoke`),

  // ---- student imports (the CSV is sent as the raw request body)
  importTemplate: () => http.request<string>('GET', '/imports/students/template', { as: 'text' }),
  uploadStudents: (csv: string, p: { academicYearId?: string; fileName?: string }) =>
    http.request<ImportPreview>('POST', `/imports/students${qs(p)}`, { body: csv, contentType: 'text/csv' }),
  imports: (p: Params) => get<Paged<ImportJob>>('/imports', p),
  importJob: (id: string) => get<ImportJob>(`/imports/${enc(id)}`),
  importRows: (id: string, p: Params) => get<Paged<ImportRow>>(`/imports/${enc(id)}/rows`, p),
  confirmImport: (id: string, skipInvalid: boolean) => post<ImportJob>(`/imports/${enc(id)}/confirm`, { skipInvalid }),
  retryImport: (id: string) => post<ImportJob>(`/imports/${enc(id)}/retry`),
  cancelImport: (id: string) => post<ImportJob>(`/imports/${enc(id)}/cancel`),
  exportCredentials: (id: string) => http.request<string>('POST', `/imports/${enc(id)}/credentials/export`, { as: 'text' }),
  reissuePasswords: (body: unknown) => post<ImportPreview>('/imports/credentials/reissue', body),

  // ---- audit log (read-only)
  audit: (p: Params) => get<Paged<AuditEntry>>('/audit', p),
};
