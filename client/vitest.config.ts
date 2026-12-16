import { defineConfig } from 'vitest/config';

// Logic tests run in plain node; screen tests opt in to a simulated browser with `// @vitest-environment jsdom` at the top of the file.
// The screens use the automatic JSX runtime, like the app build.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx}'] },
});
