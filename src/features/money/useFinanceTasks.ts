import { useMemo } from 'react';
import { useDeals, usePlacements, useProviders, useReceivables } from '../../lib/hooks';
import { financeTasks } from '../../lib/financesToDo';
import type { FinanceTask } from '../../lib/financesToDo';
import { keelPartOf, placementForReceivable, placementsFrom } from '../../lib/placements';
import type { KeelPart } from '../../lib/placements';
import type { Receivable } from '../../lib/types';

/** Keel's part of each receivable, from its placement's recorded split, and whether the partner invoices the council. */
export function useKeelParts() {
  const { placements } = usePlacements();
  return useMemo(() => ({
    partOf: (r: Receivable): KeelPart => keelPartOf(r, placementForReceivable(r, placements)),
    // the partner invoicing is about the council's incentive; a letting fee is still Keel's own invoice
    partnerInvoices: (r: Receivable) => r.kind === 'incentive' && placementForReceivable(r, placements)?.invoiced_by === 'partner',
  }), [placements]);
}

/** What Finances has to do, for its Do next list and for the count on More: one list, so the two always agree. */
export function useFinanceTasks(): FinanceTask[] {
  const { receivables, loaded } = useReceivables();
  const { deals } = useDeals();
  const { providers } = useProviders();
  const { placements, loaded: placementsLoaded } = usePlacements();
  const { partnerInvoices } = useKeelParts();
  return useMemo(() => (loaded ? financeTasks(receivables, placementsLoaded ? placementsFrom(deals, placements, receivables, providers) : [], partnerInvoices) : []),
    [loaded, placementsLoaded, receivables, deals, placements, providers, partnerInvoices]);
}
