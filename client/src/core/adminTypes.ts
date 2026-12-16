// Shapes of the administrator API responses (explicit DTOs on the server).
import type { PersonRef } from './teacherTypes';

export interface Archivable { archived: boolean; archivedAt: string | null }
export interface Department extends Archivable { id: string; code: string; name: string }
export interface AcademicYear extends Archivable { id: string; label: string; startDate: string; endDate: string; isCurrent: boolean }
export interface ClassItem extends Archivable { id: string; code: string; name: string; departmentId: string; academicYearId: string }
export interface Division extends Archivable { id: string; name: string; classId: string; departmentId: string; academicYearId: string }
export interface Subject extends Archivable { id: string; code: string; name: string; departmentId: string }
export interface Enrollment { id: string; student: PersonRef | null; rollNo: string; academicYearId: string; departmentId: string; classId: string; divisionId: string }
export interface AdminAssignment {
  id: string;
  teacher: PersonRef | null;
  subject: { id: string; code: string; name: string } | null;
  class: { id: string; code: string; name: string } | null;
  division: { id: string; name: string } | null;
  academicYearId: string;
  departmentId: string;
  active: boolean;
  endedAt: string | null;
}

export type ImportStatus = 'validated' | 'queued' | 'running' | 'completed' | 'completed_with_errors' | 'failed' | 'cancelled';
export type RowStatus = 'ready' | 'invalid' | 'done' | 'failed';
export interface ImportRow {
  line: number;
  loginId: string;
  name: string;
  rollNo: string;
  departmentCode: string;
  classCode: string;
  divisionName: string;
  action: string | null;
  status: RowStatus;
  errors: string[];
  message: string | null;
}
export interface ImportJob {
  id: string;
  type: 'students' | 'credential_reissue';
  status: ImportStatus;
  academicYearId: string | null;
  reason: string | null;
  selector: { kind: 'import' | 'class' | 'division' | 'logins'; ref: string | null } | null;
  purgeAt: string | null;
  fileName: string | null;
  counts: { total: number; ready: number; invalid: number; done: number; failed: number };
  attempts: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  credentialsExpiresAt: string | null;
  credentialsExported: boolean;
  credentialsPurged: boolean;
  /** Only on the single-job response. */
  credentialsAvailable?: boolean;
}
export interface ImportPreview { job: ImportJob; problems: ImportRow[]; sample: ImportRow[] }

export interface AuditEntry {
  id: string;
  at: string;
  action: string;
  actor: { id: string; name: string | null; loginId: string | null; role: string | null } | null;
  targetType: string | null;
  targetId: string | null;
  summary: Record<string, unknown> | null;
  requestId: string | null;
  ip: string | null;
}
