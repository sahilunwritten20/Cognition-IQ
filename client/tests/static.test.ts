import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards that fail the build if a future change weakens the client's security properties (guide Phase 11, web app review).
const SRC = path.resolve(process.cwd(), 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const files = walk(SRC).map((p) => ({ rel: path.relative(SRC, p).split(path.sep).join('/'), code: stripComments(readFileSync(p, 'utf8')) }));
const filesMatching = (re: RegExp) => files.filter((f) => re.test(f.code)).map((f) => f.rel).sort();

describe('client security guards', () => {
  it('scans the real source tree (so the guards below cannot pass vacuously)', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.map((f) => f.rel)).toContain('pages/ExamPage.tsx');
  });

  it('question and result text is only ever rendered as plain text: no HTML injection, no dynamic code', () => {
    for (const re of [/dangerouslySetInnerHTML/, /\.innerHTML\s*=/, /insertAdjacentHTML/, /\beval\s*\(/, /new Function\s*\(/, /document\.write/]) {
      expect(filesMatching(re), String(re)).toEqual([]);
    }
  });

  it('browser storage is touched only by the storage helper, and tokens never go near it', () => {
    expect(filesMatching(/\b(localStorage|sessionStorage)\b/)).toEqual(['app/storage.ts']);
    expect(filesMatching(/indexedDB|document\.cookie/)).toEqual([]);
    const backup = files.find((f) => f.rel === 'core/backup.ts')?.code ?? '';
    expect(/token/i.test(backup)).toBe(false); // the device copy holds answers and the exam text, never credentials
  });

  it('student-facing code never handles an answer key: only the teacher modules and the released-results review may', () => {
    const allowed = (f: string) => f.startsWith('pages/teacher/') || ['core/types.ts', 'core/teacherTypes.ts', 'core/questionForm.ts', 'core/regrade.ts', 'pages/ResultsPages.tsx'].includes(f);
    expect(filesMatching(/correctOptionId/).filter((f) => !allowed(f))).toEqual([]);
    // ...and in particular never the exam path itself:
    for (const f of ['pages/ExamPage.tsx', 'core/autosave.ts', 'core/backup.ts', 'pages/QuizListPage.tsx', 'pages/QuizStartPage.tsx', 'app/bootstrap.ts']) {
      expect(filesMatching(/correctOptionId|answerKey/).includes(f), f).toBe(false);
    }
  });

  it('administrator screens are loaded separately too', () => {
    const app = files.find((f) => f.rel === 'App.tsx')?.code ?? '';
    expect(/lazy\(\s*\(\)\s*=>\s*import\(['"]\.\/routes\/AdminRoutes['"]/.test(app)).toBe(true);
    expect(/from ['"]\.\/routes\/AdminRoutes['"]/.test(app)).toBe(false);
  });

  it('teacher screens are loaded separately, so students never download them', () => {
    const app = files.find((f) => f.rel === 'App.tsx')?.code ?? '';
    expect(/lazy\(\s*\(\)\s*=>\s*import\(['"]\.\/routes\/TeacherRoutes['"]\)/.test(app)).toBe(true);
    expect(/from ['"]\.\/routes\/TeacherRoutes['"]/.test(app)).toBe(false);
  });

  it('every request goes through the one HTTP client (no stray fetch calls)', () => {
    expect(filesMatching(/\bfetch\s*\(/)).toEqual(['app/api.ts']);
  });
});
