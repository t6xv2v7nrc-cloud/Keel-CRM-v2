// Words and lists both ways of seeing the Pipeline use.

import { APPLICANT_STAGES } from '../../types/extraction';
import type { ApplicantStage } from '../../types/extraction';
import type { SortKey } from '../../lib/search';

export const STAGE_LABEL: Record<ApplicantStage, string> = {
  lead: 'Lead', referred: 'Referred', viewing: 'Viewing', offer: 'Offer',
  placed: 'Placed', fee_invoiced: 'Fee invoiced', fee_paid: 'Fee paid', lost: 'Lost',
};

// Fee stages are no longer used; clients left at one still show it in their row.
export const PICKABLE_STAGES: ApplicantStage[] = APPLICANT_STAGES.filter((s) => s !== 'fee_invoiced' && s !== 'fee_paid');

/** Placed, and the two fee stages from before Finances: together they are Housed. */
export const HOUSED_STAGES: ApplicantStage[] = ['placed', 'fee_invoiced', 'fee_paid'];

export const SORT_OPTIONS: Array<[SortKey, string]> = [
  ['tier', 'Tier'], ['triage', 'Hottest first'], ['name', 'Name'], ['officer', 'Housing officer first'], ['household', 'Client type'], ['benefits', 'Benefits'],
  ['area', 'Area'], ['budget', 'Budget'], ['stage', 'Stage'], ['received', 'Recently received'], ['contacted', 'Recently contacted'], ['updated', 'Recently updated'], ['instage', 'Longest at their stage'],
];
