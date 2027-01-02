// The next step booked with a client (applicants.next_step and next_call_at): due, booked for later, or none. The words for
// what to do next are nextThing.ts.

import type { Applicant } from './types';
import { todayIso } from './days';
import { effectiveTier, isActive, isUrgent } from './search';

export type StepState =
  | { kind: 'due'; date: string; overdue: boolean }   // booked for today or earlier
  | { kind: 'scheduled'; date: string }                // booked for later
  | { kind: 'none' };

/** Where a client's next step stands. On ice, or no longer being housed: none, as it waits for them to come back. */
export function stepState(a: Applicant): StepState {
  if (!isActive(a) || !a.next_call_at) return { kind: 'none' };
  const today = todayIso();
  return a.next_call_at <= today ? { kind: 'due', date: a.next_call_at, overdue: a.next_call_at < today } : { kind: 'scheduled', date: a.next_call_at };
}

export interface StepDue { a: Applicant; date: string }
/** The clients with a next step due: the latest first, then Tier 1, then urgent. */
export const stepsDue = (applicants: Applicant[]): StepDue[] => applicants
  .flatMap((a) => { const s = stepState(a); return s.kind === 'due' ? [{ a, date: s.date }] : []; })
  .sort((x, y) => x.date.localeCompare(y.date) || effectiveTier(x.a) - effectiveTier(y.a) || Number(isUrgent(y.a)) - Number(isUrgent(x.a)));
