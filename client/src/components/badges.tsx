import type { Tone } from '../core/monitorView';
import type { QuizState } from '../core/teacherTypes';

const STATE: Record<QuizState, { text: string; tone: Tone }> = {
  draft: { text: 'Draft', tone: 'idle' },
  scheduled: { text: 'Scheduled', tone: 'work' },
  live: { text: 'Live now', tone: 'ok' },
  ended: { text: 'Ended', tone: 'idle' },
  paused: { text: 'Paused', tone: 'warn' },
  closed: { text: 'Closed', tone: 'idle' },
};

export function ToneBadge({ tone, children }: { tone: Tone; children: string }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function StateBadge({ state }: { state: QuizState }) {
  const s = STATE[state];
  return <ToneBadge tone={s.tone}>{s.text}</ToneBadge>;
}
