import type { MonitorRow, MonitorStatus } from './teacherTypes';

export type Tone = 'ok' | 'work' | 'warn' | 'bad' | 'idle';

export function rowLabel(r: Pick<MonitorRow, 'status' | 'stalled'>): { text: string; tone: Tone } {
  if (r.stalled) return { text: 'No save for a while', tone: 'warn' };
  const map: Record<MonitorStatus, { text: string; tone: Tone }> = {
    not_started: { text: 'Not started', tone: 'idle' },
    in_progress: { text: 'Working', tone: 'work' },
    submitted: { text: 'Submitted', tone: 'ok' },
    auto_submitted: { text: 'Auto-submitted', tone: 'warn' },
  };
  return map[r.status];
}

/** 125 -> "02:05", 3725 -> "1:02:05", null -> "-". */
export function formatRemaining(seconds: number | null): string {
  if (seconds === null) return '-';
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Time since the last accepted save, by the SERVER's clock (the teacher's computer clock is irrelevant). */
export function savedAgo(lastSavedAt: string | null, serverNowIso: string): string {
  if (!lastSavedAt) return 'no save yet';
  const s = Math.max(0, Math.round((Date.parse(serverNowIso) - Date.parse(lastSavedAt)) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

/** When to ask again: the server's suggestion (never faster than every 5 s), and after failures back off 10, 20, 40, then 60 s. */
export function nextPollMs(pollAfterSeconds: number, failures: number): number {
  if (failures <= 0) return Math.max(5, pollAfterSeconds) * 1000;
  return Math.min(60, 10 * 2 ** (failures - 1)) * 1000;
}

export const canReopen = (r: MonitorRow): boolean => r.attempt !== null && (r.status === 'submitted' || r.status === 'auto_submitted');
export const canExtend = (r: MonitorRow): boolean => r.attempt !== null && r.status === 'in_progress';
