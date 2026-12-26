// From referral to moved in (December 2026, REP-1 and BIN-3), for the clients who came in during a period: how many got
// as far as each step, how long it took, and where they came from. Each client counts at every step up to the furthest
// they reached, whatever happened after, so the bars only ever go down. "Where they are now" uses the Pipeline's own four
// groups (counts.ts). Pure.

import type { Applicant, Deal } from './types';
import { clientCounts } from './counts';
import type { ClientCounts } from './counts';
import { wasSent } from './progress';
import { receivedAt } from './search';
import { SOURCES, sourceGroup } from './newClient';

export type FunnelStep = 'came' | 'sent' | 'viewing' | 'offer' | 'moved';
export const FUNNEL_STEPS: ReadonlyArray<{ key: FunnelStep; label: string }> = [
  { key: 'came', label: 'Came in' }, { key: 'sent', label: 'Sent a home' }, { key: 'viewing', label: 'Viewing booked' }, { key: 'offer', label: 'Offer made' }, { key: 'moved', label: 'Moved in' },
];
const DEAL_STEP: Record<Deal['status'], number> = { added: 0, sent: 1, interested: 1, viewing: 2, viewed: 2, offered: 3, accepted: 3, moved_in: 4, fell_through: 1 };
const STAGE_STEP: Partial<Record<Applicant['stage'], number>> = { viewing: 2, offer: 3, placed: 4, fee_invoiced: 4, fee_paid: 4 };

/** How far they got: 0 came in, to 4 moved in. A place that fell through still counts for the viewing or offer it reached. */
export function furthest(a: Applicant, deals: Deal[]): number {
  let n = STAGE_STEP[a.stage] ?? 0;
  for (const d of deals) {
    n = Math.max(n, DEAL_STEP[d.status] ?? 0, d.viewing_at || d.viewing_outcome ? 2 : 0, d.viewing_outcome === 'offered' || d.viewing_outcome === 'signed' ? 3 : 0);
  }
  return n;
}

const middle = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

export interface Funnel {
  steps: Array<{ key: FunnelStep; label: string; n: number; /** of those at the step before */ rate: number | null; /** middle number of days from coming in */ days: number | null }>;
  now: ClientCounts;
  sources: Array<{ key: string; label: string; n: number; moved: number }>;
}
export interface FunnelFilter { from: Date | null; to: Date; source?: string; council?: string; owner?: string }

export function funnelOf(applicants: Applicant[], deals: Deal[], f: FunnelFilter, councilOf: (a: Applicant) => string | null): Funnel {
  const byClient = new Map<string, Deal[]>();
  for (const d of deals) { const l = byClient.get(d.applicant_id); if (l) l.push(d); else byClient.set(d.applicant_id, [d]); }
  const src = (a: Applicant) => sourceGroup(a.source) ?? 'none';
  const inPeriod = applicants.filter((a) => {
    const t = Date.parse(receivedAt(a));
    return (!f.from || t >= f.from.getTime()) && t < f.to.getTime()
      && (!f.council || councilOf(a) === f.council) && (!f.owner || (f.owner === 'none' ? !a.assigned_to : a.assigned_to === f.owner));
  });
  const who = inPeriod.filter((a) => !f.source || src(a) === f.source);
  const reached = who.map((a) => furthest(a, byClient.get(a.id) ?? []));
  // days from coming in: to the first home sent, the first viewing's day, and the day they moved in (an offer has no date of its own)
  const daysTo = (step: number) => middle(who.flatMap((a) => {
    const mine = byClient.get(a.id) ?? [];
    const dates = step === 1 ? mine.filter(wasSent).map((d) => d.created_at) : step === 2 ? mine.map((d) => d.viewing_at) : step === 4 ? mine.filter((d) => d.status === 'moved_in').map((d) => d.move_in_on ?? d.updated_at) : [];
    const t = Math.min(...dates.filter((x): x is string => !!x).map((x) => Date.parse(x)));
    return Number.isFinite(t) ? [Math.max(0, Math.round((t - Date.parse(receivedAt(a))) / 86_400_000))] : [];
  }));
  const steps = FUNNEL_STEPS.map((s, i) => {
    const n = reached.filter((r) => r >= i).length;
    const before = i ? reached.filter((r) => r >= i - 1).length : 0;
    return { ...s, n, rate: i && before ? n / before : null, days: i ? daysTo(i) : null };
  });
  const label = (k: string) => SOURCES.find((s) => s.key === k)?.label ?? (k === 'other' ? 'Something else' : 'Not recorded');
  const groups = new Map<string, { n: number; moved: number }>();
  for (const a of inPeriod) {
    const g = groups.get(src(a)) ?? { n: 0, moved: 0 };
    g.n += 1; if (furthest(a, byClient.get(a.id) ?? []) >= 4) g.moved += 1;
    groups.set(src(a), g);
  }
  return { steps, now: clientCounts(who), sources: [...groups].map(([key, g]) => ({ key, label: label(key), ...g })).sort((a, b) => b.n - a.n) };
}
