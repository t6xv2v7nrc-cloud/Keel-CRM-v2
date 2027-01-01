// Money in: what someone else on the team marked as paid, for the bell and the badge on Finances (pen and flow, 1 January
// 2027). Read from the timeline, which says who did it, and matched to what Finances holds, so one put back to owed is not
// said, and the figure is Keel's part, never the full amount. scripts/test-new-badges.ts checks it.
import type { Activity, Receivable } from './types';
import { paidLine } from './money';

export interface PaidByOther { id: string; at: string; payer: string; /** Keel's part; null when it is not known */ amount: number | null; by: string | null }

/** Anyone who sees clients sees Finances; on homes only, neither (security.ts). Before access levels, everyone did. */
export const seesFinances = (access: string | null | undefined): boolean => access !== 'limited';

const DAY = 86_400_000;
export function paidByOthers(x: {
  lines: Array<Pick<Activity, 'id' | 'entity_id' | 'kind' | 'body' | 'created_at' | 'actor'>>;
  receivables: Receivable[]; meId: string | null; keelPart: (r: Receivable) => number | null; nameOf: (id: string) => string | null; now?: Date;
}): PaidByOther[] {
  const since = new Date((x.now ?? new Date()).getTime() - DAY).toISOString();
  const used = new Set<string>();
  const out: PaidByOther[] = [];
  for (const l of [...x.lines].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (l.kind !== 'money' || l.created_at < since || !l.actor || !x.meId || l.actor === x.meId) continue;
    const r = x.receivables.find((m) => m.applicant_id === l.entity_id && m.status === 'paid' && !used.has(m.id) && paidLine(m) === l.body);
    if (!r) continue;
    used.add(r.id);
    out.push({ id: l.id, at: l.created_at, payer: r.payer, amount: x.keelPart(r), by: x.nameOf(l.actor)?.split(/\s+/)[0] ?? null });
  }
  return out;
}
