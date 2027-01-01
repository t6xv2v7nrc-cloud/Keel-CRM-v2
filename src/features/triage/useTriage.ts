// What triage rests on, for the screens that show it (src/features/triage/Triage.tsx, the Pipeline), and opening the
// card a triage action is done on. Kept apart from the components so the page refreshes cleanly while editing.

import { useMemo } from 'react';
import { useApplicants, useDeals, useLastContacts, useMatchOptions, usePeople, useProperties, useProspectContext } from '../../lib/hooks';
import { activeSettings } from '../../lib/settings';
import { machineOf, triageOf } from '../../lib/triage';
import type { ActionCard, Triage } from '../../lib/triage';
import { openCard } from '../../lib/collapse';
import { clientFold } from '../../lib/clientLayout';
import type { Applicant } from '../../lib/types';

/** What triage rests on: available properties, every deal, the match options with this person's switches, the chances. */
export function useTriageInputs() {
  const { data: properties = [] } = useProperties();
  const { deals } = useDeals();
  const base = useMatchOptions();
  const ctx = useProspectContext();
  const { myName } = usePeople();
  const contacts = useLastContacts();
  const available = useMemo(() => properties.filter((p) => p.status === 'void' || p.status === 'under_offer'), [properties]);
  const opts = useMemo(() => ({ ...base, showOverLha: activeSettings().showOverLha, showOutsideLondon: activeSettings().showOutsideLondon }), [base]);
  return { properties: available, deals, opts, ctx, myName, contacts };
}

export function useTriage(applicant: Applicant): Triage {
  const x = useTriageInputs();
  const mine = useMemo(() => x.deals.filter((d) => d.applicant_id === applicant.id), [x.deals, applicant.id]);
  return triageOf(applicant, { ...x, deals: mine });
}

/** Open the card an action is done on, and go to it. */
export function goToCard(card: ActionCard) {
  openCard(clientFold(card));
  setTimeout(() => document.getElementById(`card-${card}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}

/** Back to the top of their page, where the next thing to do is. */
export const goToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

/** Everyone still being housed, read at once: how many are late, and who to start with. */
export function useMachine() {
  const { data: applicants = [] } = useApplicants();
  const x = useTriageInputs();
  return useMemo(() => machineOf(applicants, x), [applicants, x.properties, x.deals, x.opts, x.ctx, x.myName]); // eslint-disable-line react-hooks/exhaustive-deps
}
