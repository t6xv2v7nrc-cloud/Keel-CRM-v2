// Who has what (December 2026, TEAM-2): each person's active clients, the ones with something overdue, and their tasks due.
// Everyone's figures and "Nobody yet" add up to every active client. Pure.

import type { Applicant, Deal } from './types';
import type { Task } from './tasks';
import { isDue } from './tasks';
import { isActive } from './search';
import { PRESSING, workQueue } from './workQueue';

export interface WorkloadRow { /** null: not assigned */ id: string | null; active: number; overdue: number; tasks: number }

export function workload(members: string[], applicants: Applicant[], deals: Deal[], tasks: Task[], lastContactOf: (id: string) => string | null, now = new Date()): WorkloadRow[] {
  const active = applicants.filter((a) => isActive(a, now));
  const late = workQueue(active, deals, lastContactOf, now).filter((r) => r.reasons.some((x) => PRESSING.includes(x.key))).map((r) => r.applicant);
  // someone who has left the team can still have clients: they keep a row until the clients are given to someone else
  const ids: Array<string | null> = [...new Set([...members, ...active.flatMap((a) => (a.assigned_to ? [a.assigned_to] : []))])];
  const due = tasks.filter((t) => isDue(t));
  const row = (id: string | null): WorkloadRow => ({
    id, active: active.filter((a) => (a.assigned_to ?? null) === id).length, overdue: late.filter((a) => (a.assigned_to ?? null) === id).length, tasks: due.filter((t) => (t.owner_id ?? null) === id).length,
  });
  const none = row(null);
  return [...ids.map(row), ...(none.active || none.tasks ? [none] : [])];
}
