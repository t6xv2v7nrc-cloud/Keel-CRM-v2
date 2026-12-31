import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { gapsOf } from '../../lib/prospects';
import { useApplicants, useCalls, useDeals, useKeptEmails, useLastContacts, useLostLines, useMerges, useNotDuplicates, useOfficers, usePeople, useProviders, useRequests, useSettings } from '../../lib/hooks';
import { CHANNEL_LABEL } from '../../lib/contacts';
import { NeedsBadge } from '../applicants/AskInfo';
import type { LastContact } from '../../lib/contacts';
import { Button, Card, Help, IceBadge, Icon, Menu, NewBadge, PageHeader, PageSkeleton, UrgentChip, useLandOn, useShowMore } from '../../components/ui';
import { HousingOfficersBox } from './Officers';
import { DuplicatesBox } from './Duplicates';
import { EmailsToFixBox } from './EmailsToFix';
import { emailsToFix } from '../../lib/emailsToFix';
import { StarButton } from './Star';
import { ColourAvatar, ColourLegend, ShadeSelect } from './Colour';
import { colourHex, colourKey, colourName, coloursInUse, shadingOf, washCss, washOf } from '../../lib/clientColours';
import { AwaitingReply } from './AwaitingReply';
import { useStageChange } from '../applicants/StageAsk';
import { iceToReview, lostCounts, lostReasons, LOST_GROUPS, stageAgeWords } from '../../lib/stageRules';
import { OutreachChip, OutreachPaste } from './Outreach';
import { hasOutreach, outreachOf } from '../../lib/outreach';
import { activeSettings } from '../../lib/settings';
import { duplicateGroups } from '../../lib/duplicates';
import { callState, dayLabel, dayWord, lastCallMap, todayIso } from '../../lib/calls';
import { readNotes } from '../../lib/readNotes';
import type { CallState } from '../../lib/calls';
import { APPLICANT_STAGES } from '../../types/extraction';
import type { ApplicantStage } from '../../types/extraction';
import type { Applicant, Deal, ProviderRequest } from '../../lib/types';
import { RequestChip } from '../requests/RequestSheet';
import { coldDays, DEAL_STEPS, isLive, stuckDays } from '../../lib/progress';
import { DealChip, StuckChip } from '../progress/Progress';
import { clockTime, money, shortDate, timeAgo } from '../../lib/format';
import { HOUSEHOLD_LABEL, tierLabel, tierNumbers, URGENCY_LABEL, WORK_STATUS_LABEL } from '../../lib/tiering';
import {
  applyFilters, areaOf, BENEFITS, benefitsOf, councilOf, DEFAULT_FILTERS, effectiveTier, filtersFromParams,
  filtersToParams, hasOfficer, householdOf, inStage, missingAge, isActive, isFresh, isIced, isUrgent, officerName, officerOrg, parseQuery, previewText, receivedAt, receivedWords, referralAgeDays, searchText,
  sortApplicants, starredFirst,
} from '../../lib/search';
import type { BenefitKey, PipelineFilters, SortKey, StageFilter } from '../../lib/search';
import { clientCounts, countWords } from '../../lib/counts';
import { Tip } from '../guide/Guide';
import { PriorityChip } from '../triage/Triage';
import { ProgressBar } from '../triage/ProgressBar';
import { useTriageInputs } from '../triage/useTriage';
import { progressLineOf } from '../../lib/progressLine';
import { heatOf, triageOf } from '../../lib/triage';
import type { Triage } from '../../lib/triage';

const STAGE_LABEL: Record<ApplicantStage, string> = {
  lead: 'Lead', referred: 'Referred', viewing: 'Viewing', offer: 'Offer',
  placed: 'Placed', fee_invoiced: 'Fee invoiced', fee_paid: 'Fee paid', lost: 'Lost',
};

// Fee stages are no longer used; clients left at one still show it in their row.
const PICKABLE_STAGES: ApplicantStage[] = APPLICANT_STAGES.filter((s) => s !== 'fee_invoiced' && s !== 'fee_paid');

/** Placed, and the two fee stages from before Finances: together they are Housed. */
const HOUSED_STAGES: ApplicantStage[] = ['placed', 'fee_invoiced', 'fee_paid'];

const stageWords = (s: StageFilter) => (s === 'active' ? 'Active' : s === 'iced' ? 'On ice' : s === 'housed' ? 'Housed' : s === 'all' ? 'All stages' : STAGE_LABEL[s]);

const SORT_OPTIONS: Array<[SortKey, string]> = [
  ['tier', 'Tier'], ['triage', 'Hottest first'], ['name', 'Name'], ['officer', 'Housing officer first'], ['household', 'Client type'], ['benefits', 'Benefits'],
  ['area', 'Area'], ['budget', 'Budget'], ['stage', 'Stage'], ['received', 'Recently received'], ['contacted', 'Recently contacted'], ['updated', 'Recently updated'], ['instage', 'Longest at their stage'],
];

const PROGRESS_LABEL: Record<PipelineFilters['progress'], string> = {
  any: 'Any', stuck: 'Stuck', cold: 'Gone cold', viewing: 'Viewing booked', offer: 'Offer made or accepted', nothing: 'No properties sent yet',
};

const CALLS_LABEL: Record<PipelineFilters['calls'], string> = {
  any: 'Any', due: 'Next step due', never: 'Never contacted', scheduled: 'Next step booked',
};

const TYPE_SHORT: Record<string, string> = { single: 'Single', couple: 'Couple', family: 'Family', other: 'Other' };

/** The boxes behind Tools. */
const BOXES = ['duplicates', 'emails', 'officers', 'outreach'] as const;
type ToolBox = (typeof BOXES)[number];
const boxFrom = (p: URLSearchParams): ToolBox | null => BOXES.find((b) => p.get(b) === '1') ?? null;

const SORT_KEYS: SortKey[] = SORT_OPTIONS.map(([k]) => k);

function sortFromParams(p: URLSearchParams): { key: SortKey; dir: 1 | -1 } {
  const k = p.get('sort') as SortKey | null;
  return { key: k && SORT_KEYS.includes(k) ? k : 'tier', dir: p.get('dir') === 'desc' ? -1 : 1 };
}

function sortToParams(s: { key: SortKey; dir: 1 | -1 }, p: URLSearchParams): URLSearchParams {
  if (s.key !== 'tier') p.set('sort', s.key);
  if (s.dir === -1) p.set('dir', 'desc');
  return p;
}

/** Pipeline table with combined search + filters. Filters live in the URL so a
 *  search like "UC clients wanting North Finchley" survives refresh and can be
 *  bookmarked. Stage changes from the row dropdown log an activity. */
export function PipelinePage() {
  const { data: applicants = [], isLoading } = useApplicants();
  const { calls } = useCalls();
  const last = useMemo(() => lastCallMap(calls), [calls]);
  const contacts = useLastContacts(); // notes, calls and WhatsApp sends
  const { deals, ready: progressReady } = useDeals();
  const { requests } = useRequests();
  const { providers } = useProviders();
  // each client's latest request still waiting on a provider
  const openRequestOf = useMemo(() => {
    const m = new Map<string, ProviderRequest>();
    for (const r of requests) if (r.status === 'sent') for (const id of r.client_ids) if (!m.has(id)) m.set(id, r);
    return m;
  }, [requests]);
  // per client: days stuck (or null), and their furthest live deal
  const progressOf = useMemo(() => {
    const byClient = new Map<string, Deal[]>();
    for (const d of deals) byClient.set(d.applicant_id, [...(byClient.get(d.applicant_id) ?? []), d]);
    const step = (d: Deal) => DEAL_STEPS.findIndex((s) => s.key === d.status);
    return (a: Applicant) => {
      const mine = byClient.get(a.id) ?? [];
      const lead = mine.filter(isLive).sort((x, y) => step(y) - step(x))[0] ?? null;
      return { stuck: progressReady ? stuckDays(a, mine) : null, lead, any: mine.length > 0 };
    };
  }, [deals, progressReady]);
  const people = usePeople();
  // Triage for everyone still being housed: hottest first, and a Hot or Warm chip on their row
  const tx = useTriageInputs();
  const triaged = useMemo(() => {
    const byClient = new Map<string, typeof tx.deals>();
    for (const d of tx.deals) byClient.set(d.applicant_id, [...(byClient.get(d.applicant_id) ?? []), d]);
    const out = new Map<string, Triage>();
    for (const a of applicants) {
      if (!isActive(a)) continue;
      try {
        out.set(a.id, triageOf(a, { ...tx, deals: byClient.get(a.id) ?? [] }));
      } catch (e) {
        console.error(`Keel: could not triage client ${a.id}`, e); // one odd record never stops the list
      }
    }
    return out;
  }, [applicants, tx.properties, tx.deals, tx.opts, tx.ctx, tx.myName]); // eslint-disable-line react-hooks/exhaustive-deps
  // Their progress line, for the rows on screen: housed, paused and lost clients have one too (no matching is done for them)
  const lineOf = useMemo(() => {
    const byClient = new Map<string, typeof tx.deals>();
    for (const d of tx.deals) byClient.set(d.applicant_id, [...(byClient.get(d.applicant_id) ?? []), d]);
    return (a: Applicant) => {
      try {
        return progressLineOf(triaged.get(a.id) ?? triageOf(a, { ...tx, deals: byClient.get(a.id) ?? [] }), { iced: isIced(a), lost: a.stage === 'lost' });
      } catch { return null; }
    };
  }, [triaged, tx.deals]); // eslint-disable-line react-hooks/exhaustive-deps

  // How many form answers a client's own notes could fill in. Read only for the rows on screen, as they are drawn:
  // reading all 500 clients' notes before showing anything is what froze the page on a phone.
  const fromNotes = useMemo(() => {
    const kept = new Map<string, number>();
    return (a: Applicant) => {
      let n = kept.get(a.id);
      if (n === undefined) {
        try {
          const r = readNotes(a);
          n = r.suggestions.filter((s) => s.confidence >= 0.55).length + r.flags.filter((f) => f.fix).length;
        } catch (e) {
          console.error(`Keel: could not read the notes of client ${a.id}`, e);
          n = 0; // one odd record only loses its chip, never the list
        }
        kept.set(a.id, n);
      }
      return n;
    };
  }, [applicants]);
  const stageChange = useStageChange();
  const { settings } = useSettings();
  // this person's stars: pinned to the top
  const starred = useMemo(() => new Set(settings.starredClients), [settings.starredClients]);
  // this person's colours, and how the rows are shaded
  const colours = settings.clientColours;
  const shading = shadingOf(settings.pipelineShading);

  // ── Filters + sort ──
  // React state is the source of truth (so rapid changes never overwrite each
  // other); it is mirrored into the URL so a search survives refresh and can
  // be bookmarked, and a URL change from outside (back button, a dashboard
  // link) is adopted.
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<PipelineFilters>(() => filtersFromParams(params));
  const [sort, setSort] = useState(() => sortFromParams(params));
  const [moreOpen, setMoreOpen] = useState(false);
  // the box open from Tools, or from a link (?duplicates=1, ?emails=1, ?officers=1, ?outreach=1): one at a time
  const [box, setBox] = useState<ToolBox | null>(() => boxFrom(params));
  const { officers: officerList } = useOfficers();
  const keptEmails = useKeptEmails();
  const badEmails = useMemo(() => emailsToFix(applicants, officerList, keptEmails), [applicants, officerList, keptEmails]);
  const notSame = useNotDuplicates();
  const dupes = useMemo(() => (notSame.ready ? duplicateGroups(applicants, notSame.pairs) : []), [applicants, notSame.pairs, notSame.ready]);
  const { merges } = useMerges(people.isOwner); // the last 30 days, which the owner can still undo
  const written = useRef(params.toString());

  useEffect(() => {
    const s = params.toString();
    if (s === written.current) return;
    written.current = s;
    setFilters(filtersFromParams(params));
    setSort(sortFromParams(params));
    setBox(boxFrom(params));
  }, [params]);

  useEffect(() => {
    const next = sortToParams(sort, filtersToParams(filters));
    // the box a link can open stays in the address while open: the page draws afresh once when the LHA rates come in
    if (box) next.set(box, '1');
    const s = next.toString();
    if (s === written.current) return;
    written.current = s;
    setParams(next, { replace: true });
  }, [filters, sort, box, setParams]);

  const { key: sortKey, dir } = sort;
  const update = (patch: Partial<PipelineFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const clearAll = () => setFilters(DEFAULT_FILTERS);
  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  // ── Results ──
  // each client's searchable text, made the first time a search needs it and kept until the list changes
  const textOf = useMemo(() => {
    const kept = new Map<string, string>();
    return (a: Applicant) => {
      let t = kept.get(a.id);
      if (t === undefined) { t = searchText(a); kept.set(a.id, t); }
      return t;
    };
  }, [applicants]);
  const terms = useMemo(() => parseQuery(filters.q), [filters.q]);
  // under Lost, why each was lost (from their timeline); under On ice, who has been there a while with no date
  const lostLines = useLostLines(filters.stage === 'lost');
  const lostWhy = useMemo(() => (filters.stage === 'lost' ? lostReasons(applicants, lostLines) : new Map<string, never>() as ReturnType<typeof lostReasons>), [applicants, lostLines, filters.stage]);
  const iceReview = useMemo(() => new Set(iceToReview(applicants, settings.iceReviewDays).map((a) => a.id)), [applicants, settings.iceReviewDays]);
  const scoped = useMemo(() => {
    const today = todayIso();
    const byCalls = (a: Applicant) => {
      if (filters.calls === 'any') return true;
      const st = callState(a, last.get(a.id));
      if (filters.calls === 'never') return !contacts.has(a.id);
      if (filters.calls === 'scheduled') return st.kind === 'scheduled';
      return st.kind === 'due' || (st.kind === 'first' && st.date <= today);
    };
    const byOwner = (a: Applicant) => filters.owner === 'any' ? true
      : filters.owner === 'none' ? !a.assigned_to
      : a.assigned_to === (filters.owner === 'me' ? people.meId : filters.owner);
    const byProgress = (a: Applicant) => {
      if (filters.progress === 'any') return true;
      const pr = progressOf(a);
      if (filters.progress === 'stuck') return pr.stuck !== null;
      if (filters.progress === 'cold') return coldDays(a, deals) !== null;
      if (filters.progress === 'nothing') return !pr.any;
      if (filters.progress === 'viewing') return pr.lead?.status === 'viewing';
      return pr.lead?.status === 'offered' || pr.lead?.status === 'accepted';
    };
    const byStar = (a: Applicant) => !filters.starred || starred.has(a.id);
    const byLost = (a: Applicant) => filters.stage !== 'lost' || filters.lost === 'any' || lostWhy.get(a.id)?.group === filters.lost;
    const byMissing = (a: Applicant) => filters.missing === 'any' || gapsOf(a).length > 0;
    const byIce = (a: Applicant) => filters.stage !== 'iced' || filters.ice === 'any' || iceReview.has(a.id);
    return applyFilters(applicants, filters, textOf).filter(byCalls).filter(byOwner).filter(byProgress).filter(byStar).filter(byLost).filter(byIce).filter(byMissing);
  }, [applicants, filters, textOf, last, contacts, people.meId, progressOf, starred, lostWhy, iceReview]);
  // the colours in use among them (before the colour filter, so every colour stays tappable)
  const inUse = useMemo(() => coloursInUse(colours, scoped.map((a) => a.id), settings.colourNames), [scoped, colours, settings.colourNames]);
  const rows = useMemo(() => {
    const byColour = (a: Applicant) => filters.colour === 'any' || colourKey(colours[a.id]) === filters.colour;
    return starredFirst(sortApplicants(scoped.filter(byColour),
      sortKey, dir, (a) => contacts.get(a.id)?.at ?? null, (a) => { const t = triaged.get(a.id); return t ? heatOf(t) : null; }), starred);
  }, [scoped, filters.colour, colours, sortKey, dir, contacts, starred, triaged]);
  const starredShown = rows.filter((a) => starred.has(a.id)).length;
  // the first rows straight away, the rest as you scroll: a long list still opens quickly
  const more = useShowMore(rows.length, 40, 60);
  const starredCount = applicants.filter((a) => starred.has(a.id)).length;

  // the figures on the chips: every client in one group, and they add up to All (lib/counts.ts)
  const counts = useMemo(() => clientCounts(applicants), [applicants]);
  const countOf = (stage: StageFilter) => (stage === 'active' || stage === 'iced' || stage === 'housed' || stage === 'all' ? counts[stage] : counts.stage[stage] ?? 0);
  const withOfficer = applicants.filter((a) => isActive(a) && hasOfficer(a)).length;
  const missingAgeCount = applicants.filter((a) => isActive(a) && missingAge(a)).length;
  const councilCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of applicants) { const c = councilOf(a); if (c && isActive(a)) m.set(c, (m.get(c) ?? 0) + 1); }
    return m;
  }, [applicants]);
  const councils = [...councilCount.keys()].sort();
  const scopeCount = countOf(filters.stage);
  const scopeLabel = filters.stage === 'active' ? 'active clients' : filters.stage === 'iced' ? 'clients on ice' : filters.stage === 'housed' ? 'housed clients'
    : filters.stage === 'all' ? 'clients' : `at ${STAGE_LABEL[filters.stage].toLowerCase()}`;
  // a search that only looks at one stage says how many more it would find among everyone
  const elsewhere = useMemo(() => {
    if (!terms.length || filters.stage === 'all') return 0;
    return applyFilters(applicants, { ...DEFAULT_FILTERS, q: filters.q, stage: 'all' }, textOf).filter((a) => !inStage(a, filters.stage)).length;
  }, [applicants, terms, filters.q, filters.stage, textOf]);

  // Removable pills describing the current search. Each removal works on the
  // latest state, so clearing several quickly never brings one back.
  type Pill = { label: string; remove: (f: PipelineFilters) => PipelineFilters };
  const pills: Pill[] = [];
  if (filters.q) pills.push({ label: `Search: ${filters.q}`, remove: (f) => ({ ...f, q: '' }) });
  if (filters.starred) pills.push({ label: 'Starred only', remove: (f) => ({ ...f, starred: false }) });
  if (filters.colour !== 'any') pills.push({ label: `Colour: ${colourName(filters.colour, settings.colourNames)}`, remove: (f) => ({ ...f, colour: 'any' }) });
  if (filters.stage !== 'active') pills.push({ label: stageWords(filters.stage), remove: (f) => ({ ...f, stage: 'active' }) });
  if (filters.tier !== 'any') pills.push({ label: tierLabel(Number(filters.tier)), remove: (f) => ({ ...f, tier: 'any' }) });
  if (filters.household !== 'any') pills.push({ label: filters.household === 'unknown' ? 'Client type not set' : HOUSEHOLD_LABEL[filters.household], remove: (f) => ({ ...f, household: 'any' }) });
  if (filters.work !== 'any') pills.push({ label: WORK_STATUS_LABEL[filters.work], remove: (f) => ({ ...f, work: 'any' }) });
  if (filters.councilReg !== 'any') pills.push({ label: filters.councilReg === 'yes' ? 'Council-registered' : 'Not council-registered', remove: (f) => ({ ...f, councilReg: 'any' }) });
  if (filters.urgency !== 'any') pills.push({ label: filters.urgency === 'urgent' ? 'Urgent' : URGENCY_LABEL[filters.urgency], remove: (f) => ({ ...f, urgency: 'any' }) });
  if (filters.owner !== 'any') pills.push({
    label: filters.owner === 'me' ? 'Assigned to me' : filters.owner === 'none' ? 'Not assigned' : `Assigned to ${people.nameOf(filters.owner) ?? 'someone'}`,
    remove: (f) => ({ ...f, owner: 'any' }),
  });
  if (filters.calls !== 'any') pills.push({ label: CALLS_LABEL[filters.calls], remove: (f) => ({ ...f, calls: 'any' }) });
  if (filters.progress !== 'any') pills.push({ label: PROGRESS_LABEL[filters.progress], remove: (f) => ({ ...f, progress: 'any' }) });
  if (filters.officer !== 'any') pills.push({ label: filters.officer === 'yes' ? 'Has a housing officer' : 'No housing officer', remove: (f) => ({ ...f, officer: 'any' }) });
  if (filters.council !== 'any') pills.push({ label: filters.council === 'none' ? 'Council not given' : `${filters.council} council`, remove: (f) => ({ ...f, council: 'any' }) });
  if (filters.stage === 'lost' && filters.lost !== 'any') pills.push({ label: LOST_GROUPS.find((g) => g.key === filters.lost)!.label, remove: (f) => ({ ...f, lost: 'any' }) });
  if (filters.stage === 'iced' && filters.ice !== 'any') pills.push({ label: 'No return date', remove: (f) => ({ ...f, ice: 'any' }) });
  if (filters.atStage !== 'any') pills.push({ label: `${filters.atStage} days or more at their stage`, remove: (f) => ({ ...f, atStage: 'any' }) });
  if (filters.age === 'missing') pills.push({ label: 'Missing age', remove: (f) => ({ ...f, age: 'any' }) });
  for (const b of filters.benefits) {
    pills.push({ label: BENEFITS.find((x) => x.key === b)?.label ?? b, remove: (f) => ({ ...f, benefits: f.benefits.filter((x) => x !== b) }) });
  }

  // The everyday filters stay in view; the rest open with More filters (already open if one is in use)
  const extraInUse = [filters.household !== 'any', filters.work !== 'any', filters.councilReg !== 'any', filters.urgency !== 'any', filters.benefits.length > 0,
    filters.council !== 'any', filters.age !== 'any', filters.atStage !== 'any']
    .filter(Boolean).length;
  const showMore = moreOpen;
  // how many filters behind the Filters button are in use (the stage has its own chips)
  const panelInUse = extraInUse + [filters.tier !== 'any', filters.owner !== 'any', filters.calls !== 'any', filters.progress !== 'any', filters.officer !== 'any']
    .filter(Boolean).length;
  // the stage as chips: Active and its stages, then On ice, Housed and Lost, then All. Only those with anyone, or picked.
  const inHoused = filters.stage === 'housed' || HOUSED_STAGES.includes(filters.stage as ApplicantStage);
  const stageChips = (['active', 'lead', 'referred', 'viewing', 'offer', 'iced', 'housed', 'lost', 'all'] as StageFilter[])
    .filter((k) => countOf(k) > 0 || filters.stage === k || k === 'active' || k === 'all' || (k === 'housed' && inHoused));
  // under Housed: how it is made up (the two fee stages are from before Finances)
  const housedChips = inHoused ? HOUSED_STAGES.filter((k) => countOf(k) > 0 || filters.stage === k) : [];

  const toggleBenefit = (key: BenefitKey) =>
    setFilters((f) => ({ ...f, benefits: f.benefits.includes(key) ? f.benefits.filter((b) => b !== key) : [...f.benefits, key] }));

  // ── Row actions ──

  useLandOn('client-list', params.get('missing') === '1' || params.get('owner') === 'none', !isLoading);
  useLandOn('pipeline-box', box === 'duplicates' || box === 'emails', !isLoading);
  if (isLoading) return <PageSkeleton />;

  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-4 pb-24 sm:p-6 sm:pb-24">
      <PageHeader icon="list" title="Pipeline" help="pipeline" sub={<>{countWords(counts)} <span className="ml-0.5 inline-flex align-middle"><Help topic="counts" /></span></>}>
        <Menu label="Tools" name="Pipeline" icon="cog" items={[
          { key: 'duplicates', label: 'Duplicates', icon: 'layers', onPick: () => setBox('duplicates'), on: box === 'duplicates',
            badge: { count: dupes.length, what: dupes.length === 1 ? 'person who may be here twice' : 'people who may be here twice' },
            sub: dupes.length ? 'The same person twice: merge them' : merges.length ? 'None found. Undo a recent merge' : 'None found' },
          { key: 'emails', label: 'Emails to fix', icon: 'mail', onPick: () => setBox('emails'), on: box === 'emails',
            badge: { count: badEmails.length, what: badEmails.length === 1 ? 'address that would not arrive' : 'addresses that would not arrive' },
            sub: badEmails.length ? 'Addresses that would not arrive' : 'All look right' },
          { key: 'officers', label: 'Housing officers', icon: 'users', onPick: () => setBox('officers'), on: box === 'officers', sub: 'Who referred your clients, to copy' },
          ...(applicants.some(hasOutreach) ? [{ key: 'outreach', label: 'Paste outreach results', icon: 'chat', onPick: () => setBox('outreach'), on: box === 'outreach', sub: 'Mark who replied on WhatsApp' }] : []),
        ]} />
      </PageHeader>
      <Tip id="pipeline" />

      {box && <div id="pipeline-box" className="-mb-4 scroll-mt-[var(--land)]" />}
      {box === 'duplicates' && <DuplicatesBox groups={dupes} applicants={applicants} onClose={() => setBox(null)} />}
      {box === 'emails' && <EmailsToFixBox list={badEmails} onClose={() => setBox(null)} />}
      {box === 'officers' && <HousingOfficersBox applicants={applicants} onClose={() => setBox(null)} />}
      {box === 'outreach' && <OutreachPaste applicants={applicants} onClose={() => setBox(null)} />}

      <AwaitingReply applicants={applicants} contacts={contacts} />

      {/* Search, the stage as chips, and every other filter behind one Filters button */}
      <div id="client-list" className="flex scroll-mt-[var(--land)] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-[200px]">
            <span className="sr-only">Search</span>
            <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-[13px] text-[var(--ink-muted)]" />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder='Search name, phone, area or notes. Quotes for a phrase: "north finchley"'
              className="min-h-[44px] w-full rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] pl-10 pr-3 text-[15px] text-[var(--ink)] shadow-[var(--shadow-card)] outline-none transition-colors focus:border-[var(--accent)]"
            />
          </label>
          <Button aria-expanded={showMore} onClick={() => setMoreOpen((v) => !v)} className={showMore ? 'border-[var(--accent)]' : ''}>
            <Icon name="sliders" size={16} />Filters
            {panelInUse > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded bg-[var(--accent)] px-1.5 text-[11px] font-bold text-[var(--on-accent)]">{panelInUse}</span>
            )}
          </Button>
        </div>

        <div role="group" aria-label="Stage" className="flex flex-wrap gap-1.5">
          {stageChips.map((key) => {
            const on = filters.stage === key || (key === 'housed' && inHoused);
            return (
              <button key={key} type="button" aria-pressed={on} onClick={() => update({ stage: key })}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded border px-3 text-[14px] font-medium transition-colors"
                style={{
                  borderColor: on ? 'var(--accent)' : 'var(--line)',
                  background: on ? 'var(--accent)' : 'var(--surface)',
                  color: on ? 'var(--on-accent)' : 'var(--ink)',
                }}>
                {key === 'all' ? 'All' : stageWords(key)}
                <span className="text-[12px] font-semibold" style={{ color: on ? 'var(--on-accent)' : 'var(--ink-muted)', opacity: on ? 0.85 : 1 }}>{countOf(key)}</span>
              </button>
            );
          })}
        </div>
        {housedChips.length > 1 && (
          <div role="group" aria-label="Housed" className="keel-rise flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--ink-muted)]">
            Housed is made up of
            {housedChips.map((key) => {
              const on = filters.stage === key;
              return (
                <button key={key} type="button" aria-pressed={on} onClick={() => update({ stage: on ? 'housed' : key })}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded border px-2.5 text-[13px] font-medium"
                  style={{ borderColor: on ? 'var(--accent)' : 'var(--line)', background: on ? 'var(--accent-soft)' : 'var(--surface)', color: on ? 'var(--accent-ink)' : 'var(--ink)' }}>
                  {STAGE_LABEL[key]}<span className="text-[12px] font-semibold text-[var(--ink-muted)]">{countOf(key)}</span>
                </button>
              );
            })}
          </div>
        )}

        {filters.stage === 'lost' && lostWhy.size > 0 && (
          <div role="group" aria-label="Why they were lost" className="keel-rise flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--ink-muted)]">
            Why <Help topic="lostReasons" />
            {lostCounts(lostWhy.values()).map((g) => (
              <SmallChip key={g.key} on={filters.lost === g.key} n={g.n} onClick={() => update({ lost: filters.lost === g.key ? 'any' : g.key })}>{g.label}</SmallChip>
            ))}
          </div>
        )}
        {filters.stage === 'iced' && (iceReview.size > 0 || filters.ice === 'review') && (
          <div className="keel-rise flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--ink-muted)]">
            <SmallChip on={filters.ice === 'review'} n={iceReview.size} onClick={() => update({ ice: filters.ice === 'review' ? 'any' : 'review' })}>No return date for {settings.iceReviewDays} days</SmallChip>
            Set a date on their page, or close them.
          </div>
        )}

        {showMore && (
          <Card className="keel-rise flex flex-col gap-4 p-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              <FilterSelect label="Tier" value={filters.tier} onChange={(v) => update({ tier: v as PipelineFilters['tier'] })}
                options={[['any', 'Any'], ...tierNumbers().map((t): [string, string] => [String(t), tierLabel(t)])]} />
              {people.ready && people.members.length > 0 && (
                <FilterSelect label="Assigned" value={filters.owner} onChange={(v) => update({ owner: v })}
                  options={[['any', 'Anyone'], ['me', 'Me'], ['none', 'Not assigned'],
                    ...people.members.filter((m) => m.id !== people.meId).map((m): [string, string] => [m.id, people.nameOf(m.id) ?? 'Someone'])]} />
              )}
              <FilterSelect label="Next step" value={filters.calls} onChange={(v) => update({ calls: v as PipelineFilters['calls'] })}
                options={Object.entries(CALLS_LABEL) as Array<[string, string]>} />
              {progressReady && (
                <FilterSelect label="Progress" value={filters.progress} onChange={(v) => update({ progress: v as PipelineFilters['progress'] })}
                  options={Object.entries(PROGRESS_LABEL) as Array<[string, string]>} />
              )}
              <FilterSelect label="At their stage for" value={filters.atStage} onChange={(v) => update({ atStage: v as PipelineFilters['atStage'] })}
                options={[['any', 'Any time'], ['7', '7 days or more'], ['14', '14 days or more'], ['30', '30 days or more'], ['60', '60 days or more']]} />
              <FilterSelect label={`Housing officer (${withOfficer})`} value={filters.officer} onChange={(v) => update({ officer: v as PipelineFilters['officer'] })}
                options={[['any', 'Any'], ['yes', 'Has one'], ['no', 'None given']]} />
              <FilterSelect label="Client type" value={filters.household} onChange={(v) => update({ household: v as PipelineFilters['household'] })}
                options={[['any', 'Any'], ['single', 'Single'], ['couple', 'Couple'], ['family', 'Family with children'], ['other', 'Other'], ['unknown', 'Not set']]} />
              <FilterSelect label="Work" value={filters.work} onChange={(v) => update({ work: v as PipelineFilters['work'] })}
                options={[['any', 'Any'], ['not_working', 'Not working'], ['part_time', 'Part time'], ['full_time', 'Full time']]} />
              <FilterSelect label="Council" value={filters.council} onChange={(v) => update({ council: v })}
                options={[['any', 'Any'], ...councils.map((c): [string, string] => [c, `${c} (${councilCount.get(c)})`]), ['none', 'Not given']]} />
              <FilterSelect label="Answers matching needs" value={filters.missing} onChange={(v) => update({ missing: v as PipelineFilters['missing'] })}
                options={[['any', 'Any'], ['1', 'Something missing']]} />
              <FilterSelect label="Age" value={filters.age} onChange={(v) => update({ age: v as PipelineFilters['age'] })}
                options={[['any', 'Any'], ['missing', `Missing age (${missingAgeCount})`]]} />
              <FilterSelect label="Council-registered" value={filters.councilReg} onChange={(v) => update({ councilReg: v as PipelineFilters['councilReg'] })}
                options={[['any', 'Any'], ['yes', 'Yes'], ['no', 'No']]} />
              <FilterSelect label="Urgency" value={filters.urgency} onChange={(v) => update({ urgency: v as PipelineFilters['urgency'] })}
                options={[
                  ['any', 'Any'], ['urgent', 'Urgent (per Settings)'], ['homeless_tonight', 'Homeless tonight'],
                  ['at_risk_56', 'At risk within 56 days'], ['temp_accommodation', 'Temporary accommodation'], ['overcrowding', 'Overcrowded or unsafe'],
                ]} />
              <div className="col-span-2 flex flex-col gap-1">
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">Receives</span>
                <div className="flex flex-wrap gap-1.5">
                  {BENEFITS.map((b) => {
                    const on = filters.benefits.includes(b.key);
                    return (
                      <button
                        key={b.key}
                        onClick={() => toggleBenefit(b.key)}
                        aria-pressed={on}
                        className="min-h-[40px] rounded-md border px-3 text-[13px] font-medium transition-colors"
                        style={{
                          borderColor: on ? 'var(--accent)' : 'var(--line-strong)',
                          background: on ? 'var(--accent)' : 'var(--surface)',
                          color: on ? 'var(--on-accent)' : 'var(--ink-muted)',
                        }}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
              {panelInUse > 0 && <Button variant="ghost" className="min-h-0 px-3 py-1.5 text-[13px]" onClick={clearAll}>Clear all</Button>}
              <Button variant="primary" className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => setMoreOpen(false)}>Done</Button>
            </div>
          </Card>
        )}
      </div>

      {/* Result summary */}
      <div className="flex flex-wrap items-center gap-2 text-[13px]" aria-live="polite">
        <span className="text-[var(--ink-muted)]">
          Showing <strong className="text-[var(--ink)]">{rows.length}</strong> of {scopeCount} {scopeLabel}
        </span>
        {starredCount > 0 && !filters.starred && (
          <button type="button" onClick={() => update({ starred: true })} className="inline-flex items-center gap-1 text-[var(--link)] hover:underline">
            <Icon name="star" size={13} filled className="text-[var(--accent)]" />{starredCount} starred
          </button>
        )}
        {elsewhere > 0 && (
          <button type="button" onClick={() => update({ stage: 'all' })} className="text-[var(--link)] hover:underline">
            {elsewhere} more in other stages
          </button>
        )}
        {pills.map((p) => (
          <button
            key={p.label}
            onClick={() => setFilters(p.remove)}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-[var(--accent-ink)] hover:bg-[var(--surface)]"
            aria-label={`Remove filter ${p.label}`}
          >
            {p.label} <Icon name="x" size={12} />
          </button>
        ))}
        {pills.length > 0 && (
          <button onClick={clearAll} className="text-[var(--link)] hover:underline">Clear all</button>
        )}
        <span className="ml-auto inline-flex flex-wrap items-center gap-x-3 gap-y-2">
        <ShadeSelect />
        <label className="inline-flex items-center gap-1.5 text-[var(--ink-muted)]">
          Sort by
          <select value={sortKey} onChange={(e) => setSort({ key: e.target.value as SortKey, dir: 1 })} aria-label="Sort by"
            className="h-8 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-1.5 text-[13px] text-[var(--ink)]">
            {SORT_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <button type="button" onClick={() => setSort((x) => ({ ...x, dir: x.dir === 1 ? -1 : 1 }))}
            aria-label={dir === 1 ? 'Reverse the order' : 'Back to the usual order'} title={dir === 1 ? 'Reverse the order' : 'Back to the usual order'}
            className="grid h-8 w-8 place-items-center rounded-md border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]">
            {dir === 1 ? '↓' : '↑'}
          </button>
        </label>
        </span>
      </div>

      <ColourLegend colours={inUse} active={filters.colour} onPick={(colour) => update({ colour })} />

      {/* solid, not glass: a long list has to stay easy to read */}
      <Card className="keel-plain overflow-hidden">
        {/* Column names on wide screens; the blocks stack on narrower ones, so there is never any sideways scrolling */}
        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1fr)_150px] gap-x-5 bg-[var(--surface-2)] px-5 py-2 text-[13px] text-[var(--ink-muted)] xl:grid">
          <SortLabel k="name" sortKey={sortKey} dir={dir} onSort={toggleSort}>Client</SortLabel>
          <SortLabel k="area" sortKey={sortKey} dir={dir} onSort={toggleSort}>Looking for</SortLabel>
          <span className="inline-flex items-center gap-1.5">
            <SortLabel k="officer" sortKey={sortKey} dir={dir} onSort={toggleSort}>Housing officer</SortLabel> and next step <Help topic="pipelineCalls" />
          </span>
          <SortLabel k="stage" sortKey={sortKey} dir={dir} onSort={toggleSort}>Stage</SortLabel>
        </div>
        <ul className="m-0 list-none p-0">
          {rows.slice(0, more.limit).map((a, i) => {
            const preview = terms.length ? previewText(a, terms) : '';
            const household = householdOf(a);
            const benefits = benefitsOf(a);
            const pr = progressOf(a);
            const req = openRequestOf.get(a.id);
            const needs = [household ? TYPE_SHORT[household] : null, a.budget_pcm ? `${money(a.budget_pcm)} budget` : null].filter(Boolean).join(' · ');
            // a label above the starred clients, and above everyone else once they end
            const label = starredShown > 0 && starredShown < rows.length && (i === 0 || i === starredShown)
              ? (i === 0 ? `Starred (${starredShown})` : 'Everyone else') : null;
            const outreach = outreachOf(a, activeSettings().outreach.noReplyDays);
            const found = fromNotes(a);
            const chips = pr.stuck !== null || (pr.lead && pr.lead.status !== 'sent') || req || found > 0 || a.assigned_to
              || (outreach && outreach.status !== 'sent' && outreach.status !== 'replied');
            // their colour as a bar down the left; the shading as a soft wash from the left
            const t = triaged.get(a.id);
            const line = lineOf(a);
            const hex = colourHex(colours[a.id]);
            const wash = washCss(washOf(shading, shading === 'age'
              ? { ageDays: referralAgeDays(a), staleDays: settings.staleReferralDays }
              : { priority: t?.priority ?? null, score: t?.score ?? null, late: t?.late }));
            return (
              <Fragment key={a.id}>
                {label && (
                  <li className="flex items-center gap-1.5 border-t border-[var(--line)] bg-[var(--surface-2)] px-5 py-1.5 text-[12px] font-semibold text-[var(--ink-muted)] first:border-t-0 xl:first:border-t">
                    {i === 0 && <Icon name="star" size={12} filled className="text-[var(--accent)]" />}{label}
                  </li>
                )}
              <li style={{ backgroundImage: wash, boxShadow: hex ? `inset 4px 0 0 ${hex}` : undefined }}
                className="grid gap-x-5 gap-y-2.5 border-t border-[var(--line)] px-4 py-3.5 first:border-t-0 hover:bg-[var(--surface-2)] sm:px-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1fr)_150px] xl:first:border-t">
                {/* Who: the star sits at the end on a phone (top right of the card), before the name on a wide screen */}
                <div className="flex min-w-0 items-start gap-3">
                  <StarButton applicant={a} className="order-last -mr-1 -mt-1 xl:order-first xl:-ml-2 xl:mr-0" />
                  <ColourAvatar applicant={a} size={34} accent={effectiveTier(a) === 1} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link to={`/applicants/${a.id}`} className="text-left text-[15px] font-semibold text-[var(--ink)] hover:underline">
                        <Highlight text={a.full_name} terms={terms} />
                      </Link>
                      <NeedsBadge applicant={a} contact={contacts.get(a.id)} />
                      {triaged.get(a.id) && triaged.get(a.id)!.priority !== 'cool' && (
                        <PriorityChip priority={triaged.get(a.id)!.priority} score={triaged.get(a.id)!.score}
                          title={triaged.get(a.id)!.next ? `Do next: ${triaged.get(a.id)!.next!.words}` : undefined} />
                      )}
                      {isFresh(a) && <NewBadge />}
                      {isIced(a) && <IceBadge until={a.iced_until ? shortDate(a.iced_until) : null} />}
                      {isUrgent(a) && <UrgentChip reason={URGENCY_LABEL[a.urgency ?? '']} />}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1" title={`${shortDate(receivedAt(a))}, ${clockTime(receivedAt(a))}`}>
                        <Icon name="inbox" size={13} className="shrink-0" />{receivedWords(a)}
                      </span>
                      {a.phone && <a href={`tel:${a.phone}`} className="tabular-nums hover:text-[var(--link)]">{a.phone}</a>}
                    </div>
                    {chips && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {pr.stuck !== null && <StuckChip days={pr.stuck} />}
                        {pr.lead && pr.lead.status !== 'sent' && <span title={pr.lead.address}><DealChip deal={pr.lead} /></span>}
                        {req && <RequestChip request={req} providers={providers} />}
                        <OutreachChip applicant={a} />
                        {found > 0 && (
                          <Link to={`/applicants/${a.id}#details`} title="Answers Keel found in their notes"
                            className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--accent-ink)] hover:underline">
                            <Icon name="sparkle" size={12} /> {found} found in notes
                          </Link>
                        )}
                        {a.assigned_to && (
                          <span className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-muted)]">
                            <Icon name="user" size={12} />{people.whoOf(a.assigned_to) === 'you' ? 'You' : people.nameOf(a.assigned_to)}
                          </span>
                        )}
                      </div>
                    )}
                    {preview && (
                      <div className="mt-1 truncate text-[13px] text-[var(--ink-muted)]" title={a.notes || a.requirements || ''}>
                        <Highlight text={preview} terms={terms} />
                      </div>
                    )}
                  </div>
                </div>

                {/* How far they have got: under their name on a phone, along the foot of the row on a wider screen */}
                {line && <ProgressBar line={line} className="pl-[46px] md:order-last md:col-span-full md:pl-0 xl:pl-[82px]" />}

                {/* Looking for */}
                <div className="min-w-0 pl-[46px] text-[14px] md:pl-0">
                  <div className="flex flex-wrap items-center gap-1">
                    {needs && <span className="text-[var(--ink)]">{needs}</span>}
                    {benefits.map((b) => (
                      <span key={b.key} className="rounded bg-[var(--chip-bg)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--chip-fg)]">{b.label}</span>
                    ))}
                    {!needs && benefits.length === 0 && <span className="text-[var(--ink-muted)]">Type and benefits not known</span>}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[13px] text-[var(--ink-muted)]" title={areaOf(a) || undefined}>
                    {areaOf(a) || 'Area not given'}
                  </div>
                </div>

                {/* Housing officer and next step */}
                <div className="flex min-w-0 flex-col gap-1 pl-[46px] text-[14px] xl:pl-0">
                  {hasOfficer(a) ? (
                    <div className="min-w-0" title={[a.officer_name, a.officer_email, a.officer_phone].filter(Boolean).join('\n')}>
                      <div className="flex items-center gap-1.5 truncate text-[var(--ink)]">
                        <Icon name="user" size={13} className="shrink-0 text-[var(--ink-muted)]" />
                        <span className="truncate">{officerName(a) ?? a.officer_email ?? a.officer_phone}</span>
                        {officerOrg(a) && <span className="truncate text-[13px] text-[var(--ink-muted)]">{officerOrg(a)}</span>}
                      </div>
                      {councilOf(a) && councilOf(a) !== officerOrg(a) && (
                        <div className="truncate pl-[19px] text-[12px] text-[var(--ink-muted)]">Client's council: {councilOf(a)}</div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[13px] text-[var(--ink-muted)]">No housing officer</div>
                  )}
                  <CallCell state={callState(a, last.get(a.id))} contact={contacts.get(a.id) ?? null} />
                </div>

                {/* Stage */}
                <div className="pl-[46px] md:col-span-2 xl:col-span-1 xl:pl-0">
                  <select
                    value={a.stage}
                    onChange={(e) => stageChange.change(a, e.target.value as ApplicantStage)}
                    aria-label={`Stage for ${a.full_name}`}
                    className="min-h-[36px] w-full max-w-[220px] rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)] xl:max-w-none"
                  >
                    {(PICKABLE_STAGES.includes(a.stage) ? PICKABLE_STAGES : [...PICKABLE_STAGES, a.stage]).map((s) => (
                      <option key={s} value={s}>{STAGE_LABEL[s]}</option>
                    ))}
                  </select>
                  <div className="mt-1 text-[12px] text-[var(--ink-muted)]">
                    {a.stage === 'lost' ? lostWhy.get(a.id)?.words ?? stageAgeWords(a) : stageAgeWords(a)}
                  </div>
                </div>
              </li>
              </Fragment>
            );
          })}
          {more.more && (
            <li ref={more.ref} className="border-t border-[var(--line)] px-5 py-4 text-center text-[13px] text-[var(--ink-muted)]">
              Showing {more.limit} of {rows.length}.{' '}
              <button type="button" onClick={more.showAll} className="font-medium text-[var(--link)] hover:underline">Show all {rows.length}</button>
            </li>
          )}
          {rows.length === 0 && (
            <li className="px-5 py-10 text-center text-[var(--ink-muted)]">
              {filters.starred && starredCount === 0 ? 'No starred clients yet. Tap the star on any client to pin them here.' : 'No clients match this search.'}{' '}
              {pills.length > 0 && <button onClick={clearAll} className="text-[var(--link)] hover:underline">Clear all filters</button>}
            </li>
          )}
        </ul>
      </Card>
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: Array<[string, string]>;
}) {
  const changed = value !== options[0][0];
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] font-medium text-[var(--ink-muted)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[40px] w-full min-w-0 rounded-md border bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]"
        style={{ borderColor: changed ? 'var(--accent)' : 'var(--line-strong)', boxShadow: changed ? '0 0 0 3px var(--accent-soft)' : undefined }}
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function SmallChip({ on, n, onClick, children }: { on: boolean; n: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="inline-flex min-h-[32px] items-center gap-1.5 rounded border px-2.5 text-[13px] font-medium"
      style={{ borderColor: on ? 'var(--accent)' : 'var(--line)', background: on ? 'var(--accent-soft)' : 'var(--surface)', color: on ? 'var(--accent-ink)' : 'var(--ink)' }}>
      {children}<span className="text-[12px] font-semibold text-[var(--ink-muted)]">{n}</span>
    </button>
  );
}

function SortLabel({ k, sortKey, dir, onSort, children }: {
  k: SortKey; sortKey: SortKey; dir: 1 | -1; onSort: (k: SortKey) => void; children: React.ReactNode;
}) {
  const active = k === sortKey;
  return (
    <button type="button" onClick={() => onSort(k)} aria-sort={active ? (dir === 1 ? 'ascending' : 'descending') : 'none'}
      className={`inline-flex items-center gap-1 self-start font-medium hover:text-[var(--ink)] ${active ? 'text-[var(--ink)]' : ''}`}>
      {children}
      {active && <span aria-hidden>{dir === 1 ? '↑' : '↓'}</span>}
    </button>
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Marks the searched words inside a piece of text. */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const words = [...new Set(terms.flatMap((t) => t.split(' ')))].filter((w) => w.length > 1);
  if (words.length === 0) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.map(escapeRe).join('|')})`, 'ig'));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <mark key={i} className="rounded-sm bg-[var(--accent-soft)] px-0.5 text-[var(--ink)]">{p}</mark> : p,
      )}
    </>
  );
}

/** When the next step is due, and the last call if there was one, for a pipeline row. Quiet on purpose: new clients show nothing. */
function CallCell({ state, contact }: { state: CallState; contact: LastContact | null }) {
  const today = todayIso();
  const next = state.kind === 'due' || state.kind === 'scheduled' ? state.date : null;
  const dueNow = state.kind === 'due' || (state.kind === 'first' && state.date <= today);
  return (
    <div className="flex min-w-[130px] flex-col gap-0.5 text-[13px]">
      {next ? (
        <span className={`inline-flex items-center gap-1 ${dueNow ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--ink)]'}`}>
          <Icon name="calendar" size={13} /> {next < today ? `Overdue, ${dayWord(next)}` : dayLabel(next)}
        </span>
      ) : null}
      <span className="truncate text-[var(--ink-muted)]" title={contact ? contact.text : undefined}>
        {contact ? `Last contact ${timeAgo(contact.at)} (${CHANNEL_LABEL[contact.channel]})` : 'Not contacted yet'}
      </span>
    </div>
  );
}
