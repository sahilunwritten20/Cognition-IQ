import { ApiError } from '../core/http';

<<<<<<< HEAD
/** A problem the person can fix themselves (a bad number typed into a dialog); its message is shown as written. */
export class UserError extends Error {}

/** A message a person can act on. Never shows codes, stack traces or anything technical. */
export function messageOf(e: unknown): string {
  if (e instanceof UserError) return e.message;
=======
/** A message a student can act on. Never shows codes, stack traces or anything technical. */
export function messageOf(e: unknown): string {
>>>>>>> 996e42f (fronetned)
  if (e instanceof ApiError) {
    if (e.isNetwork) return 'Cannot reach the server. Check your connection and try again.';
    if (e.status === 429) return 'Too many attempts. Please wait a minute and try again.';
    if (e.status >= 500) return 'The server had a problem. Please try again in a moment.';
    return e.message;
  }
  return 'Something went wrong. Please try again.';
}
