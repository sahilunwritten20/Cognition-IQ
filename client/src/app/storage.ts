import type { StorageLike } from '../core/backup';

/** localStorage when the browser allows it (it can be blocked in private modes or by policy), otherwise null. */
export function safeStorage(): StorageLike | null {
  try {
    const s = window.localStorage;
    const probe = 'ciq:probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
