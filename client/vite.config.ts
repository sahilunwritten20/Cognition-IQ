import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the client and the API share ONE origin through this proxy: the refresh cookie is SameSite=Strict, so they must.
// In production the same is done by the reverse proxy (see docs/operations/DEPLOY-CLIENT.md).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:4000', '/health': 'http://localhost:4000' } },
  build: { sourcemap: false, target: 'es2022' },
});
