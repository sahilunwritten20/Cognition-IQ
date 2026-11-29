import { ApiError } from '../core/http';

/** A message a student can act on. Never shows codes, stack traces or anything technical. */
export function messageOf(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.isNetwork) return 'Cannot reach the server. Check your connection and try again.';
    if (e.status === 429) return 'Too many attempts. Please wait a minute and try again.';
    if (e.status >= 500) return 'The server had a problem. Please try again in a moment.';
    return e.message;
  }
  return 'Something went wrong. Please try again.';
}
