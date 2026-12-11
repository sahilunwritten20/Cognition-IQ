/** Form rules for the administrator screens. They mirror the server's rules (which still decide) to explain problems before a round trip. */
export type StaffRole = 'TEACHER' | 'HOD' | 'SUPER_ADMIN';
export const STAFF_ROLES: StaffRole[] = ['TEACHER', 'HOD', 'SUPER_ADMIN'];
export const ROLE_TEXT: Record<string, string> = { SUPER_ADMIN: 'Administrator', HOD: 'Head of department', TEACHER: 'Teacher', STUDENT: 'Student' };

export interface NewUserDraft { name: string; loginId: string; role: StaffRole; departmentId: string }
export function validateNewUser(d: NewUserDraft): Record<string, string> {
  const e: Record<string, string> = {};
  const name = d.name.trim();
  if (name.length < 2 || name.length > 120) e.name = 'Enter the full name (2 to 120 characters).';
  const login = d.loginId.trim();
  if (login.length < 3 || login.length > 100) e.loginId = 'The login ID needs 3 to 100 characters.';
  else if (/\s/.test(login)) e.loginId = 'A login ID cannot contain spaces.';
  if (!STAFF_ROLES.includes(d.role)) e.role = 'Choose a role.';
  if ((d.role === 'TEACHER' || d.role === 'HOD') && !d.departmentId) e.departmentId = 'Choose the department: a teacher or head of department needs one.';
  return e;
}
export function newUserBody(d: NewUserDraft): Record<string, unknown> {
  return { name: d.name.trim(), loginId: d.loginId.trim().toLowerCase(), role: d.role, ...(d.departmentId && d.role !== 'SUPER_ADMIN' ? { departmentId: d.departmentId } : {}) };
}

const CODE = /^[A-Za-z0-9_-]{2,20}$/;
export function validateCodeAndName(d: { code?: string; name: string }, needsCode: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (needsCode && !CODE.test((d.code ?? '').trim())) e.code = 'The code is 2 to 20 letters, digits, - or _ (for example CS or FYCS).';
  const n = d.name.trim();
  if (n.length < 2 || n.length > 120) e.name = 'The name needs 2 to 120 characters.';
  return e;
}
export const normalizeCode = (s: string): string => s.trim().toUpperCase();

export function validateDivisionName(name: string): Record<string, string> {
  const n = name.trim();
  return n.length < 1 || n.length > 20 ? { name: 'A division name is 1 to 20 characters (for example A).' } : {};
}

const isRealDate = (s: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
};
export function validateYear(d: { label: string; startDate: string; endDate: string }, needsLabel = true): Record<string, string> {
  const e: Record<string, string> = {};
  const l = d.label.trim();
  if (needsLabel && (l.length < 4 || l.length > 20)) e.label = 'The label is 4 to 20 characters (for example 2026-27).';
  if (!isRealDate(d.startDate)) e.startDate = 'Enter a valid start date.';
  if (!isRealDate(d.endDate)) e.endDate = 'Enter a valid end date.';
  if (!e.startDate && !e.endDate && d.endDate <= d.startDate) e.endDate = 'The end date must be after the start date.';
  return e;
}
/** The Indian academic year starts in June: in or after June -> this year to next; before June -> last year to this one. */
export function suggestAcademicYear(now: Date): { label: string; startDate: string; endDate: string } {
  const y = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  return { label: `${y}-${String((y + 1) % 100).padStart(2, '0')}`, startDate: `${y}-06-01`, endDate: `${y + 1}-05-31` };
}

export function validateEnrollment(d: { studentId: string; classId: string; divisionId: string; rollNo: string }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.studentId) e.studentId = 'Choose the student.';
  if (!d.classId) e.classId = 'Choose the class.';
  if (!d.divisionId) e.divisionId = 'Choose the division.';
  const r = d.rollNo.trim();
  if (r.length < 1 || r.length > 30) e.rollNo = 'The roll number is 1 to 30 characters.';
  return e;
}
export function validateAssignment(d: { teacherId: string; subjectId: string; classId: string; divisionId: string }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.teacherId) e.teacherId = 'Choose the teacher.';
  if (!d.subjectId) e.subjectId = 'Choose the subject.';
  if (!d.classId) e.classId = 'Choose the class.';
  if (!d.divisionId) e.divisionId = 'Choose the division.';
  return e;
}

/** Choosing a department narrows the class and subject lists to it. */
export const inDepartment = <T extends { departmentId: string }>(items: T[], departmentId: string): T[] => (departmentId ? items.filter((i) => i.departmentId === departmentId) : items);
