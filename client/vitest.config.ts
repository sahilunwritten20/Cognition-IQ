import { defineConfig } from 'vitest/config';

// The client's logic (HTTP, clock, local backup, autosave) is plain TypeScript with injected dependencies: it is tested without a browser.
export default defineConfig({
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
