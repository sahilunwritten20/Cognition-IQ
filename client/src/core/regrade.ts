export type RegradeChange = { action: 'set_key'; questionId: string; correctOptionId: string } | { action: 'award_all'; questionId: string };
export interface RegradeChoice { action: 'none' | 'set_key' | 'award_all'; correctOptionId: string }
export interface RegradeDraft { reason: string; approvedBy: string; choices: Record<string, RegradeChoice> }

/**
 * Builds the corrections request (Runbook B). The reason is always required; once results are published the NAME of the approver is
 * required too (D-03/D-05). Returns the errors instead of a body when something is missing.
 */
export function buildRegrade(d: RegradeDraft, published: boolean): { body: Record<string, unknown> | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const changes: RegradeChange[] = [];
  for (const [questionId, c] of Object.entries(d.choices)) {
    if (c.action === 'award_all') changes.push({ action: 'award_all', questionId });
    else if (c.action === 'set_key') {
      if (!c.correctOptionId) errors[`change.${questionId}`] = 'Choose the correct option.';
      else changes.push({ action: 'set_key', questionId, correctOptionId: c.correctOptionId });
    }
  }
  if (changes.length === 0 && Object.keys(errors).length === 0) errors._ = 'Choose at least one question to correct.';
  if (changes.length > 20) errors._ = 'At most 20 questions can be corrected at once.';
  if (d.reason.trim().length < 3) errors.reason = 'Give a reason (at least 3 characters).';
  if (published && d.approvedBy.trim().length < 2) errors.approvedBy = 'The results are published: enter the name of the person who approved this correction.';
  if (Object.keys(errors).length > 0) return { body: null, errors };
  return { body: { reason: d.reason.trim(), ...(d.approvedBy.trim() ? { approvedBy: d.approvedBy.trim() } : {}), changes }, errors };
}
