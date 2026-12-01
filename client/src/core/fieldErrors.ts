import { ApiError } from './http';

/** The server's validation details ([{ path, message }]) as { path: message }, first message per field. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || e.code !== 'VALIDATION_ERROR' || !Array.isArray(e.details)) return {};
  const out: Record<string, string> = {};
  for (const d of e.details as Array<{ path?: unknown; message?: unknown }>) {
    const path = typeof d.path === 'string' && d.path !== '' ? d.path : '_';
    if (typeof d.message === 'string' && !(path in out)) out[path] = d.message;
  }
  return out;
}
