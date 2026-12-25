// Data health (December 2026, DATA-1): one page of what is missing or wrong in Keel's records. Every count is worked out by
// the same function as the list it opens, so the number and the list are always the same. Pure.

import type { Applicant, Deal, Property, Provider } from './types';
import type { OfficerRecord } from './councils';
import type { PlacementView } from './placements';
import { placementToDo } from './placements';
import { splitsToRecord } from './financesToDo';
import type { ContactGap } from './councilActivity';
import { emailsToFix } from './emailsToFix';
import { gapsOf } from './prospects';
import { isActive } from './search';
import { homesToFix, PROPERTY_FIXES } from './propertyHealth';
import { money } from './format';

export interface HealthRow { key: string; group: 'Clients' | 'Homes' | 'Money' | 'Councils'; label: string; why: string; count: number; href: string }

export interface HealthInput {
  applicants: Applicant[]; deals: Deal[]; properties: Property[]; providers: Provider[]; officers: OfficerRecord[];
  placements: PlacementView[]; duplicates: number; binWaiting: number; contactGaps: ContactGap[]; keptEmails?: ReadonlySet<string>; today?: string;
}

/** Active clients missing an answer matching needs: the Pipeline's "Missing answers" filter. */
export const missingAnswers = (applicants: Applicant[]) => applicants.filter((a) => isActive(a) && gapsOf(a).length > 0);

export function healthRows(x: HealthInput): HealthRow[] {
  const splits = splitsToRecord(x.placements);
  const none = x.contactGaps.filter((g) => g.why === 'none').length;
  const rows: HealthRow[] = [
    { key: 'bin', group: 'Clients', label: 'Waiting in the Bin', why: 'New messages nobody has confirmed or discarded', count: x.binWaiting, href: '/bin' },
    { key: 'gaps', group: 'Clients', label: 'Missing answers matching needs', why: 'Their matches are a best guess until these are filled in', count: missingAnswers(x.applicants).length, href: '/pipeline?missing=1' },
    { key: 'duplicates', group: 'Clients', label: 'Possible duplicates', why: 'The same person twice: merge them, or say they are not the same', count: x.duplicates, href: '/pipeline?duplicates=1' },
    { key: 'emails', group: 'Clients', label: 'Emails to fix', why: 'Addresses that would not arrive', count: emailsToFix(x.applicants, x.officers, x.keptEmails).length, href: '/pipeline?emails=1' },
    { key: 'unassigned', group: 'Clients', label: 'Not assigned to anyone', why: 'Nobody has them as theirs', count: x.applicants.filter((a) => isActive(a) && !a.assigned_to).length, href: '/pipeline?owner=none' },
    ...PROPERTY_FIXES.map((f): HealthRow => ({ key: `home_${f.key}`, group: 'Homes', label: f.label, why: f.why, count: homesToFix(f.key, x.properties, x).length, href: `/properties?fix=${f.key}` })),
    { key: 'splits', group: 'Money', label: 'Splits to record', why: `Who gets what of ${money(splits.amount)} in incentives`, count: splits.views.length, href: '/finances?view=placements&splits=1' },
    { key: 'signups', group: 'Money', label: 'Sign-ups to finish', why: 'The partner, how Keel is paid or who invoices is missing', count: x.placements.filter((v) => placementToDo(v).length > 0).length, href: '/finances?view=placements&flagged=signup' },
    { key: 'no_contact', group: 'Councils', label: 'Homes there, no contact yet', why: 'Nobody from the council is on the officer list', count: none, href: '/councils?show=contacts' },
    { key: 'not_allowed', group: 'Councils', label: 'Homes there, nobody you may email', why: 'Officers are listed, but none has opted in or sent a client', count: x.contactGaps.length - none, href: '/councils?show=contacts' },
  ];
  return rows;
}
