// Everything Data health looks at, gathered once for the page: the records, the checks, the score, and look-ups by id for the
// fixes. Counting is src/lib/dataHealth.ts; saving is src/lib/healthHooks.ts.

import { useMemo } from 'react';
import {
  useApplicants, useDeals, useKeptEmails, useLastContacts, useLhaDatabase, useMachineTicks, useNotDuplicates, useOfficers, usePeople,
  usePlacements, useProperties, useProviders, useReceivables,
} from '../../lib/hooks';
import { useDigitLines, useHealthOk } from '../../lib/healthHooks';
import { useInbox } from '../bin/useInbox';
import type { InboxItem } from '../bin/useInbox';
import { useCouncilActivity } from '../councils/useCouncilActivity';
import { contactGaps } from '../../lib/councilActivity';
import type { ContactGap } from '../../lib/councilActivity';
import { healthChecks, healthScore, keelFacts } from '../../lib/dataHealth';
import type { HealthCheck, HealthInput, HealthItem, HealthScore, KeelFact } from '../../lib/dataHealth';
import { duplicateGroups } from '../../lib/duplicates';
import type { DuplicateGroup } from '../../lib/duplicates';
import { emailsToFix } from '../../lib/emailsToFix';
import type { BadEmail } from '../../lib/emailsToFix';
import { placementsFrom } from '../../lib/placements';
import type { Placement, PlacementView } from '../../lib/placements';
import type { OfficerRecord } from '../../lib/councils';
import type { Applicant, Deal, Property, Provider, Receivable } from '../../lib/types';

/** The records behind the checks, for the fixes. */
export interface HealthData {
  clients: ReadonlyMap<string, Applicant>;
  homes: ReadonlyMap<string, Property>;
  officers: ReadonlyMap<string, OfficerRecord>;
  inbox: ReadonlyMap<string, InboxItem>;
  emails: ReadonlyMap<string, BadEmail>;
  /** by the client Keel would keep */
  duplicates: ReadonlyMap<string, DuplicateGroup>;
  gaps: ReadonlyMap<string, ContactGap>;
  deals: Deal[]; properties: Property[]; providers: Provider[]; receivables: Receivable[];
  placements: PlacementView[]; placementRows: Placement[]; placementsLoaded: boolean;
  isOwner: boolean;
}

/** The placement an item is about: its own record, else the client's move-in. */
export const viewFor = (item: HealthItem, h: HealthData): PlacementView | null =>
  h.placements.find((v) => v.deal.applicant_id === item.id && (!item.also?.length || v.placement?.id === item.also[0])) ?? null;

export interface Health {
  loading: boolean;
  /** something the score counts did not load (Keel says so above the page): there is no score to give */
  unread: boolean;
  checks: HealthCheck[]; score: HealthScore; facts: KeelFact[]; data: HealthData;
}

export function useHealth(): Health {
  const applicants = useApplicants();
  const properties = useProperties();
  const { deals, loaded: dealsLoaded, isLoading: dealsLoading } = useDeals();
  const { providers, loaded: providersLoaded, isLoading: providersLoading } = useProviders();
  const { officers, loaded: officersLoaded, loading: officersLoading } = useOfficers();
  const { receivables, loaded: owedLoaded, isLoading: owedLoading } = useReceivables();
  const { placements: rows, loaded: placementsLoaded, isLoading: rowsLoading } = usePlacements();
  const inbox = useInbox();
  const notSame = useNotDuplicates();
  const kept = useKeptEmails();
  const council = useCouncilActivity();
  const last = useLastContacts();
  const ticks = useMachineTicks();
  const lha = useLhaDatabase();
  const digits = useDigitLines();
  const { ok, loading: okLoading } = useHealthOk();
  const { isOwner } = usePeople();
  const loading = applicants.isLoading || properties.isLoading || inbox.isLoading || dealsLoading || providersLoading || owedLoading || rowsLoading || officersLoading || council.loading || lha.loading || notSame.isLoading || okLoading;
  const unread = !loading && !(applicants.data && properties.data && inbox.data && dealsLoaded && providersLoaded && officersLoaded && owedLoaded && placementsLoaded);

  return useMemo((): Health => {
    const people = applicants.data ?? [], homes = properties.data ?? [], items = inbox.data ?? [];
    const placements = placementsFrom(deals, rows, receivables, providers);
    const groups = duplicateGroups(people, notSame.pairs), gaps = contactGaps(council.councils);
    const input: HealthInput = {
      applicants: people, properties: homes, deals, providers, officers, receivables, placements, placementRows: rows, contactGaps: gaps, duplicateGroups: groups,
      keptEmails: kept, inbox: items, contactAt: (id) => last.get(id)?.at ?? null, lastTick: ticks.loaded ? ticks.last?.ran_at ?? null : undefined, notes: digits.lines, ok,
    };
    const checks = loading || unread ? [] : healthChecks(input);
    const byId = <T extends { id: string | number }>(list: T[]) => new Map(list.map((x) => [String(x.id), x]));
    return {
      loading, unread, checks, score: healthScore(checks, input), facts: keelFacts(input),
      data: {
        clients: byId(people), homes: byId(homes), officers: byId(officers), inbox: byId(items), emails: new Map(emailsToFix(people, officers, kept).map((b) => [b.key, b])),
        duplicates: new Map(groups.map((g) => [g.keep.id, g])), gaps: new Map(gaps.map((g) => [g.council.council.name, g])),
        deals, properties: homes, providers, receivables, placements, placementRows: rows, placementsLoaded, isOwner,
      },
    };
  }, [loading, unread, applicants.data, properties.data, inbox.data, deals, providers, officers, receivables, rows, placementsLoaded, notSame.pairs, kept, council.councils, last, ticks.loaded, ticks.last, digits.lines, ok, isOwner]);
}

