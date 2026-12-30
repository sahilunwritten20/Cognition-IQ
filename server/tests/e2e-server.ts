import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { encryptSecret } from '../src/common/crypto';
import { createLogger } from '../src/common/logger';
import { MemoryCounterStore } from '../src/common/rateLimit';
import { createApiModules, type ApiConfig } from '../src/modules';
import { AcademicYear, Department, Division, Enrollment, SchoolClass, Subject, TeachingAssignment, initAcademicIndexes } from '../src/modules/academics/academics.models';
import { AuditLog } from '../src/modules/audit/audit.model';
import { initAttemptIndexes } from '../src/modules/attempts/attempt.model';
import { RefreshSession } from '../src/modules/auth/session.model';
import { initImportIndexes } from '../src/modules/imports/import.models';
import { Question, initQuestionIndexes } from '../src/modules/questions/question.model';
import { initQuizIndexes } from '../src/modules/quizzes/quiz.model';
import { User } from '../src/modules/users/user.model';

/**
 * The real API on port 4000 with an in-memory database and a fixed set of accounts, for the browser tests (e2e/).
 * Real time, real sweeper, real everything except the database and the rate-limit store. Nothing here is used in production.
 *
 *   teacher  e2e.teacher / Teacher-Pass-2026      (one subject, one class, one division, 6 questions)
 *   students e2e.s1 e2e.s2 e2e.s3 / Student-Pass-2026
 *   fresh    e2e.new / Temp-Pass-2026             (must choose a new password at first sign-in)
 *   admin    e2e.admin / Admin-Pass-2026          (two-factor already on: the authenticator secret below)
 *   admin 2  e2e.admin2 / Admin2-Pass-2026        (two-factor NOT yet set up: used to test the enrolment screen)
 */
const E2E_ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'; // keep identical to e2e/tests/support.ts
const PORT = Number(process.env.PORT ?? 4000);
const CLIENT_ORIGIN = 'http://localhost:5173';

async function main() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), RefreshSession.init(), AuditLog.init(), initAcademicIndexes(), initImportIndexes(), initQuestionIndexes(), initQuizIndexes(), initAttemptIndexes()]);

  const cfg: ApiConfig = {
    collegeId: new Types.ObjectId().toString(),
    accessTokenSecret: 'e2e-access-token-secret-0123456789abcdef',
    accessTokenTtl: '15m',
    refreshTokenTtlDays: 7,
    twoFactorEncryptionKey: 'cd'.repeat(32),
    argon2: { memoryKib: 1024, timeCost: 2 }, // cheap hashing: tests only
    cookieSecure: false,
    clientOrigin: CLIENT_ORIGIN,
    importRetentionDays: 30,
    examGraceSeconds: Number(process.env.E2E_GRACE_SECONDS ?? 5),
    displayTimeZone: 'Asia/Kolkata',
    monitorStallSeconds: 90,
    loadTestMode: true, // one browser machine = one IP: do not trip the per-IP limits during the run
  };
  const logger = createLogger('warn');
  const modules = createApiModules(cfg, { logger, store: new MemoryCounterStore() });
  const collegeId = modules.collegeId;

  // ---- structure
  const dept = await Department.create({ collegeId, name: 'Computer Science', code: 'CS' });
  const year = await AcademicYear.create({ collegeId, label: '2026-27', startDate: new Date('2026-06-01'), endDate: new Date('2027-05-31'), isCurrent: true });
  const cls = await SchoolClass.create({ collegeId, departmentId: dept._id, academicYearId: year._id, name: 'First Year BSc CS', code: 'FYCS' });
  const division = await Division.create({ collegeId, classId: cls._id, departmentId: dept._id, academicYearId: year._id, name: 'A' });
  const subject = await Subject.create({ collegeId, departmentId: dept._id, name: 'Data Structures', code: 'DS101' });

  // ---- people
  const hash = (p: string) => modules.passwords.hash(p);
  const teacher = await User.create({ collegeId, name: 'Dr. S. Rao', loginId: 'e2e.teacher', passwordHash: await hash('Teacher-Pass-2026'), role: 'TEACHER', status: 'active', mustChangePassword: false, departmentId: dept._id });
  await TeachingAssignment.create({ collegeId, teacherId: teacher._id, subjectId: subject._id, departmentId: dept._id, academicYearId: year._id, classId: cls._id, divisionId: division._id, active: true });

  const students: Array<[string, string, string, boolean]> = [
    ['e2e.s1', 'Asha Patil', 'Student-Pass-2026', false],
    ['e2e.s2', 'Bhavesh Kulkarni', 'Student-Pass-2026', false],
    ['e2e.s3', 'Chitra Deshmukh', 'Student-Pass-2026', false],
    ['e2e.new', 'Deepak More', 'Temp-Pass-2026', true],
  ];
  for (const [i, [loginId, name, password, mustChange]] of students.entries()) {
    const s = await User.create({ collegeId, name, loginId, passwordHash: await hash(password), role: 'STUDENT', status: 'active', mustChangePassword: mustChange, twoFactor: { enabled: false } });
    await Enrollment.create({ collegeId, studentId: s._id, academicYearId: year._id, departmentId: dept._id, classId: cls._id, divisionId: division._id, rollNo: String(i + 1) });
  }

  await User.create({ collegeId, name: 'College Administrator', loginId: 'e2e.admin', passwordHash: await hash('Admin-Pass-2026'), role: 'SUPER_ADMIN', status: 'active', mustChangePassword: false, twoFactor: { enabled: true, secretEnc: encryptSecret(E2E_ADMIN_TOTP_SECRET, cfg.twoFactorEncryptionKey), lastUsedStep: 0 } });
  await User.create({ collegeId, name: 'Second Administrator', loginId: 'e2e.admin2', passwordHash: await hash('Admin2-Pass-2026'), role: 'SUPER_ADMIN', status: 'active', mustChangePassword: false, twoFactor: { enabled: false } });

  // ---- the teacher's question bank: "Right answer" is always the correct one
  await Question.insertMany(
    Array.from({ length: 6 }, (_, k) => ({
      collegeId, departmentId: dept._id, subjectId: subject._id, type: 'mcq' as const, text: `What is item ${k + 1}?`,
      options: [`Right answer`, `Wrong answer 1`, `Wrong answer 2`, `Wrong answer 3`].map((text, j) => ({ optionId: `e2eq${k + 1}o${j + 1}`, text })),
      correctOptionId: `e2eq${k + 1}o1`, marks: 1, difficulty: 'medium' as const, status: 'active' as const, createdBy: teacher._id, revision: 1,
    })),
  );

  const app = createApp({ logger, clientOrigin: CLIENT_ORIGIN, checks: { mongo: async () => true, redis: async () => true }, mount: modules.mount });
  const server = app.listen(PORT, () => {
    modules.sweeper.start();
    modules.importWorker.start(); // student imports run inside this process
    // eslint-disable-next-line no-console
    console.log(`E2E_READY api on http://localhost:${PORT}`);
  });

  const stop = async () => {
    server.close();
    await modules.sweeper.stop();
    await modules.importWorker.stop();
    await mongoose.disconnect();
    await mongod.stop();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
