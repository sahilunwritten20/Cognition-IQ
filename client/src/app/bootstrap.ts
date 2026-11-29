import type { LiveAttempt } from '../core/types';

// The start response already holds the whole exam: hand it to the exam screen instead of asking the server again.
const cache = new Map<string, LiveAttempt>();
export const putBootstrap = (a: LiveAttempt): void => void cache.set(a.attempt.id, a);
export function takeBootstrap(attemptId: string): LiveAttempt | null {
  const v = cache.get(attemptId) ?? null;
  cache.delete(attemptId);
  return v;
}
