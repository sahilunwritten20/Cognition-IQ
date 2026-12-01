
import { ApiError } from '../core/http';

/** A problem the person can fix themselves; its message is shown as written. */
export class UserError extends Error {}

/** Returns a message a person can act on, without exposing technical details. */
export function messageOf(e: unknown): string {
  if (e instanceof UserError) {
    return e.message;
  }

  if (e instanceof ApiError) {
    if (e.isNetwork) {
      return 'Cannot reach the server. Check your connection and try again.';
    }

    if (e.status === 429) {
      return 'Too many attempts. Please wait a minute and try again.';
    }

    if (e.status >= 500) {
      return 'The server had a problem. Please try again in a moment.';
    }

    return e.message;
  }

  return 'Something went wrong. Please try again.';
}
