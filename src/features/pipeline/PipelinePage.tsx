import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { gapsOf } from '../../lib/prospects';
import { useApplicants, useCalls, useContactLines, useDeals, useKeptEmails, useLastContacts, useLostLines, useMerges, useNotDuplicates, useOfficers, usePatchMySettings, usePeople, useSettings } from '../../lib/hooks';
import { Button, Card, CountBadge, Help, Icon, Menu, PageHeader, PageSkeleton, PenRing, Ruled, Tabs, useLandOn, WORD_LINK } from '../../components/ui';
import { HousingOfficersBox } from './Officers';
import { DuplicatesBox } from './Duplicates';
import { EmailsToFixBox } from './EmailsToFix';
import { emailsToFix } from '../../lib/emailsToFix';
import { colourKey, colourName } from '../../lib/clientColours';
import { AwaitingReply } from './AwaitingReply';
import { iceToReview, lostCounts, lostReasons, LOST_GROUPS } from '../../lib/stageRules';
import { OutreachPaste } from './Outreach';
import { hasOutreach } from '../../lib/outreach';
import { duplicateGroups } from '../../lib/duplicates';
import { callState, lastCallMap, todayIso } from '../../lib/calls';
import type { ApplicantStage } from '../../types/extraction';
import type { Applicant, Deal } from '../../lib/types';
import { coldDays, DEAL_STEPS, isLive, stuckDays } from '../../lib/progress';
import { HOUSEHOLD_LABEL, tierLabel, tierNumbers, URGENCY_LABEL, WORK_STATUS_LABEL } from '../../lib/tiering';
import {
  applyFilters, BENEFITS, councilOf, DEFAULT_FILTERS, filtersFromParams, filtersToParams, hasOfficer, inStage, missingAge, isActive, parseQuery, searchText, stillToHouse,
} from '../../lib/search';
import type { BenefitKey, PipelineFilters, SortKey, StageFilter } from '../../lib/search';
import { clientCounts, countWords } from '../../lib/counts';
import { BUCKET_LABEL, BUCKETS, bucketsOf, isBucket } from '../../lib/buckets';
import type { BucketKey, Placed } from '../../lib/buckets';
import { realContacts, triesOf } from '../../lib/warmUp';
import { bucketsCanShow, viewOf, visitView, withView } from '../../lib/pipelineView';
import { inAndOut, isPick, pickNeedsLost, warmResults } from '../../lib/pipelineCharts';
import type { PipelineView } from '../../lib/pipelineView';
import { useTriageInputs } from '../triage/useTriage';
import { triageOf } from '../../lib/triage';
import type { Triage } from '../../lib/triage';
import { Classic } from './Classic';
import { Buckets } from './Buckets';
import { Tub } from './Tubs';
import { useAllDone } from './useAllDone';
import { HOUSED_STAGES, SORT_OPTIONS, STAGE_LABEL } from './words';

const stageWords = (s: StageFilter) => (s === 'active' ? 'Active' : s === 'iced' ? 'On ice' : s === 'housed' ? 'Housed' : s === 'all' ? 'All stages' : STAGE_LABEL[s]);

const PROGRESS_LABEL: Record<PipelineFilters['progress'], string> = {
  any: 'Any', stuck: 'Stuck', cold: 'Gone cold', viewing: 'Viewing booked', offer: 'Offer made or accepted', nothing: 'No properties sent yet',
};

const CALLS_LABEL: Record<PipelineFilters['calls'], string> = {
  any: 'Any', due: 'Next step due', never: 'Never contacted', scheduled: 'Next step booked',
};

/** The boxes behind Tools. */
const BOXES = ['duplicates', 'emails', 'officers', 'outreach'] as const;
type ToolBox = (typeof BOXES)[number];
const boxFrom = (p: URLSearchParams): ToolBox | null => BOXES.find((b) => p.get(b) === '1') ?? null;

const pickFrom = (p: URLSearchParams): string | null => { const k = p.get('pick'); return isPick(k) ? k : null; };
const bucketFrom = (p: URLSearchParams): BucketKey | null => { const b = p.get('bucket'); return isBucket(b) ? b : null; };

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

/** The Pipeline: one search, one set of filters, seen as buckets (Buckets.tsx) or as the list (Classic.tsx). Filters live in the URL so a
 *  search like "UC clients wanting North Finchley" survives refresh and can be
 *  bookmarked. Stage changes from the row dropdown log an activity. */
export function PipelinePage() {
  const { data: applicants = [], isLoading } = useApplicants();
  const { calls } = useCalls();
  const last = useMemo(() => lastCallMap(calls), [calls]);
  const contacts = useLastContacts(); // notes, calls and WhatsApp sends
  const { deals, ready: progressReady } = useDeals();
  const lines = useContactLines();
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
  const { settings, isLoading: settingsLoading } = useSettings();
  const saveMine = usePatchMySettings();
  // this person's stars: pinned to the top
  const starred = useMemo(() => new Set(settings.starredClients), [settings.starredClients]);


  // ── Filters + sort ──
  // React state is the source of truth (so rapid changes never overwrite each
  // other); it is mirrored into the URL so a search survives refresh and can
  // be bookmarked, and a URL change from outside (back button, a dashboard
  // link) is adopted.
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<PipelineFilters>(() => filtersFromParams(params));
  const [sort, setSort] = useState(() => sortFromParams(params));
  // the view this address asked for, or the one tapped; null is the person's own setting
  const [visit, setVisit] = useState<PipelineView | null>(() => visitView(params));
  const [bucket, setBucket] = useState<BucketKey | null>(() => bucketFrom(params));
  // Warm up: the cooled off client open, one at a time (?bucket=cooled&warm=)
  const [warm, setWarm] = useState<string | null>(() => params.get('warm'));
  // part of a picture tapped, showing its people (?pick=council:Islington); never beside an open bucket
  const [pick, setPick] = useState<string | null>(() => pickFrom(params));
  const [numbersOpen, setNumbersOpen] = useState(false);
  const mine: PipelineView = settings.pipelineView === 'classic' ? 'classic' : 'buckets';
  const view = viewOf(filters, visit, mine);
  // the bucket that is open; the On ice stage is the same people as its bucket
  const openBucket = bucket ?? (filters.stage === 'iced' && !pick ? 'ice' : null);
  const warming = view === 'buckets' && !!warm; // one client to look at, and nothing else to choose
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
  // the router makes a new setParams each time the address changes: kept here, so that going Back does not write the old one again
  const go = useRef(setParams);
  useEffect(() => { go.current = setParams; }, [setParams]);

  useEffect(() => {
    const s = params.toString();
    if (s === written.current) return;
    written.current = s;
    setFilters(filtersFromParams(params));
    setSort(sortFromParams(params));
    setBox(boxFrom(params));
    setVisit(visitView(params));
    setBucket(bucketFrom(params));
    setWarm(params.get('warm'));
    setPick(pickFrom(params));
  }, [params]);

  useEffect(() => {
    if (settingsLoading) return; // which view the address needs to name depends on the person's setting
    const next = sortToParams(sort, filtersToParams(filters));
    // the box a link can open stays in the address while open: the page draws afresh once when the LHA rates come in
    if (box) next.set(box, '1');
    if (bucket && view === 'buckets') next.set('bucket', bucket);
    if (pick && !bucket && view === 'buckets') next.set('pick', pick);
    if (warm && view === 'buckets') { next.set('bucket', 'cooled'); next.set('warm', warm); }
    const s = withView(next, visit, mine).toString();
    if (s === written.current) return;
    const was = new URLSearchParams(written.current);
    written.current = s;
    // opening a bucket is a step: Back closes it, as it has the screen to itself on a phone
    go.current(next, { replace: !(bucket && view === 'buckets' && !was.get('bucket') && !was.get('warm')) });
  }, [filters, sort, box, bucket, pick, warm, visit, view, mine, settingsLoading]);

  const update = (patch: Partial<PipelineFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const clearAll = () => setFilters(DEFAULT_FILTERS);
  /** Buckets or Classic: kept for this person, and the search stays. Lost, housed and everyone are not in any bucket, so
   *  going to Buckets from them starts at everyone still being housed. */
  const show = (v: PipelineView) => {
    setVisit(v);
    setWarm(null);
    if (v === 'buckets' && !bucketsCanShow(filters)) update({ stage: 'active', lost: 'any' });
    if (v !== mine) saveMine.mutate(() => ({ pipelineView: v }));
  };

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
  // the charts under Numbers, in Buckets, want that too: only while they are open, or a link opens the people behind one
  const counting = view === 'buckets' && (numbersOpen || pickNeedsLost(pick));
  const lostLines = useLostLines(filters.stage === 'lost' || counting);
  const lostWhy = useMemo(() => (filters.stage === 'lost' || counting ? lostReasons(applicants, lostLines) : new Map<string, never>() as ReturnType<typeof lostReasons>), [applicants, lostLines, filters.stage, counting]);
  const iceReview = useMemo(() => new Set(iceToReview(applicants, settings.iceReviewDays).map((a) => a.id)), [applicants, settings.iceReviewDays]);
  const everyone = view === 'buckets' && filters.stage === 'active';
  // the search and every filter; `stage: false` leaves the stage out, for the charts about people who came and went
  const narrow = useMemo(() => {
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
    // the buckets hold everyone still being housed, on ice too
    return (stage: boolean) => {
      const list = !stage ? applyFilters(applicants, { ...filters, stage: 'all' }, textOf)
        : everyone ? applyFilters(applicants, { ...filters, stage: 'all' }, textOf).filter(stillToHouse) : applyFilters(applicants, filters, textOf);
      return list.filter(byCalls).filter(byOwner).filter(byProgress).filter(byStar).filter(byLost).filter(byIce).filter(byMissing);
    };
  }, [applicants, filters, textOf, last, contacts, people.meId, progressOf, starred, lostWhy, iceReview, everyone, deals]);
  const scoped = useMemo(() => narrow(true), [narrow]);
  // this person's colours, a filter of their own
  const colours = settings.clientColours;
  const inColour = useMemo(() => (l: Applicant[]) => (filters.colour === 'any' ? l : l.filter((a) => colourKey(colours[a.id]) === filters.colour)), [filters.colour, colours]);
  const shown = useMemo(() => inColour(scoped), [inColour, scoped]);
  // everyone still being housed, each in one bucket; worked out once, whatever the search
  const tries = useMemo(() => triesOf(lines.rows), [lines.rows]);
  const spoken = useMemo(() => realContacts(lines.rows, lines.calls), [lines.rows, lines.calls]);
  const buckets = useMemo(() => (view === 'buckets' ? bucketsOf(applicants, { deals, contactAt: (id) => spoken.get(id)?.at ?? null, tries, quietDays: settings.quietDays }) : null), [view, applicants, deals, spoken, tries, settings.quietDays]);
  const boat = useAllDone(buckets, applicants, deals);
  const placed = useMemo(() => (buckets ? shown.map((a) => buckets.of.get(a.id)).filter((p): p is Placed => !!p) : []), [buckets, shown]);
  const numbers = useMemo(() => {
    const who = counting ? inColour(narrow(false)) : [];
    return { weeks: counting ? inAndOut(who, applicants, deals, lostWhy) : [], warm: warmResults(who, tries, lostWhy) };
  }, [counting, inColour, narrow, applicants, deals, lostWhy, tries]);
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
  const scopeCount = everyone ? counts.active + counts.iced : countOf(filters.stage);
  const scopeLabel = everyone ? 'clients still being housed' : filters.stage === 'active' ? 'active clients' : filters.stage === 'iced' ? 'clients on ice' : filters.stage === 'housed' ? 'housed clients'
    : filters.stage === 'all' ? 'clients' : `at ${STAGE_LABEL[filters.stage].toLowerCase()}`;
  // a search that only looks at one stage says how many more it would find among everyone
  const elsewhere = useMemo(() => {
    if (!terms.length || filters.stage === 'all') return 0;
    return applyFilters(applicants, { ...DEFAULT_FILTERS, q: filters.q, stage: 'all' }, textOf).filter((a) => (everyone ? !stillToHouse(a) : !inStage(a, filters.stage))).length;
  }, [applicants, terms, filters.q, filters.stage, textOf, everyone]);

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
  if (filters.missing !== 'any') pills.push({ label: 'Something missing', remove: (f) => ({ ...f, missing: 'any' }) });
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

  useLandOn('client-list', params.get('missing') === '1' || params.get('owner') === 'none', !isLoading);
  useLandOn('pipeline-box', box === 'duplicates' || box === 'emails', !isLoading);
  if (isLoading || settingsLoading) return <PageSkeleton />;

  // who is waiting for a reply, one line until it is opened
  const awaiting = <AwaitingReply applicants={applicants} contacts={contacts} />;
  // the search, the stages with how many are at each, and every other filter behind one Filters button
  const finder = (
    <div id="client-list" className="flex scroll-mt-[var(--land)] flex-col gap-3">
        {view === 'buckets' && <h2 className="m-0 text-[20px] font-semibold text-[var(--text)] sm:sr-only">Find someone</h2>}
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-[200px]">
            <span className="sr-only">Search</span>
            <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-[13px] text-[var(--quiet)]" />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder="Name, phone or area"
              className="min-h-[44px] w-full rounded-lg border border-[var(--edge)] bg-[var(--card)] pl-10 pr-3 text-[16px] text-[var(--text)] outline-none transition-colors focus:border-[var(--action)]"
            />
          </label>
          <Button aria-expanded={showMore} onClick={() => setMoreOpen((v) => !v)} className={showMore ? 'border-[var(--text)]' : ''}>
            <Icon name="sliders" size={16} />Filters
            <CountBadge badge={{ count: panelInUse, what: panelInUse === 1 ? 'filter on' : 'filters on' }} />
          </Button>
        </div>

        {/* in Buckets on a phone the stages wait with the other filters, so the buckets themselves are in view */}
        <Tabs label="Stage" value={filters.stage} onPick={(key) => update({ stage: key })} className={view === 'buckets' && !showMore ? 'max-sm:hidden' : ''}
          options={stageChips.map((key) => ({ key, label: key === 'all' ? 'All' : stageWords(key), count: countOf(key), on: filters.stage === key || (key === 'housed' && inHoused) }))} />
        {housedChips.length > 1 && (
          <div role="group" aria-label="Housed" className="keel-rise flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--quiet)]">
            Housed is made up of
            {housedChips.map((key) => {
              const on = filters.stage === key;
              return (
                <button key={key} type="button" aria-pressed={on} onClick={() => update({ stage: on ? 'housed' : key })}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded border px-2.5 text-[13px] font-medium"
                  style={{ borderColor: on ? 'var(--text)' : 'var(--line)', background: on ? 'var(--picked)' : 'var(--card)', color: on ? 'var(--text)' : 'var(--text)' }}>
                  {STAGE_LABEL[key]}<span className="text-[12px] font-semibold text-[var(--quiet)]">{countOf(key)}</span>
                </button>
              );
            })}
          </div>
        )}

        {filters.stage === 'lost' && lostWhy.size > 0 && (
          <div role="group" aria-label="Why they were lost" className="keel-rise flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--quiet)]">
            Why <Help topic="lostReasons" />
            {lostCounts(lostWhy.values()).map((g) => (
              <SmallChip key={g.key} on={filters.lost === g.key} n={g.n} onClick={() => update({ lost: filters.lost === g.key ? 'any' : g.key })}>{g.label}</SmallChip>
            ))}
          </div>
        )}
        {filters.stage === 'iced' && (iceReview.size > 0 || filters.ice === 'review') && (
          <div className="keel-rise flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--quiet)]">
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
                <span className="text-[13px] font-medium text-[var(--quiet)]">Receives</span>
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
                          borderColor: on ? 'var(--text)' : 'var(--edge)',
                          background: on ? 'var(--picked)' : 'var(--card)',
                          color: on ? 'var(--text)' : 'var(--quiet)',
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
  );
  // on a phone an open bucket is a page of its own: its name, how many, and the way back
  const shownBucket = view === 'buckets' && !warming ? openBucket : null;
  const inIt = shownBucket ? placed.filter((p) => p.bucket === shownBucket) : [];
  const lateInIt = inIt.filter((p) => p.late).length;
  const instead = shownBucket ? {
    title: BUCKET_LABEL[shownBucket],
    above: <button type="button" onClick={() => { if (bucket) setBucket(null); else update({ stage: 'active' }); }} className={`${WORD_LINK} -ml-1`}><Icon name="chevronLeft" size={18} strokeWidth={2.1} />All buckets</button>,
    sub: (
      <span className="flex items-center gap-4">
        <Tub bucket={shownBucket} n={inIt.length} most={Math.max(...BUCKETS.map((b) => placed.filter((p) => p.bucket === b.key).length))} className="h-[62px] !w-[120px] shrink-0" />
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[16px]"><strong className="font-semibold text-[var(--text)]">{inIt.length} {inIt.length === 1 ? 'client' : 'clients'}</strong>{lateInIt > 0 && <PenRing className="font-semibold">{lateInIt} late</PenRing>}</span>
      </span>
    ),
  } : undefined;

  return (
    <div className="keel-wide flex flex-col gap-5">
      <PageHeader title="Pipeline" instead={instead} help={view === 'buckets' ? 'buckets' : 'pipeline'} tip={view === 'buckets' ? 'buckets' : 'pipeline'} sub={<>{countWords(counts)} <span className="ml-0.5 inline-flex align-middle"><Help topic="counts" /></span></>}>
        <Tabs label="See the Pipeline as" value={view} options={[{ key: 'buckets', label: 'Buckets' }, { key: 'classic', label: 'Classic' }]} onPick={show} className="mr-auto sm:mr-3" />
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

      {box && <div id="pipeline-box" className="-mb-4 scroll-mt-[var(--land)]" />}
      {box === 'duplicates' && <DuplicatesBox groups={dupes} applicants={applicants} onClose={() => setBox(null)} />}
      {box === 'emails' && <EmailsToFixBox list={badEmails} onClose={() => setBox(null)} />}
      {box === 'officers' && <HousingOfficersBox applicants={applicants} onClose={() => setBox(null)} />}
      {box === 'outreach' && <OutreachPaste applicants={applicants} onClose={() => setBox(null)} />}

      {view === 'classic' ? (
        <>
          {finder}
          <Ruled>{awaiting}</Ruled>
        <Classic applicants={applicants} scoped={scoped} shown={shown} terms={terms} filters={filters} update={update} setFilters={setFilters} clearAll={clearAll} pills={pills}
          scopeCount={scopeCount} scopeLabel={scopeLabel} elsewhere={elsewhere} starred={starred} starredCount={starredCount} sort={sort} setSort={setSort}
          contacts={contacts} last={last} triaged={triaged} tx={tx} progressOf={progressOf} lostWhy={lostWhy} />
        </>
      ) : (
        <Buckets boat={boat} awaiting={awaiting} finder={finder} placed={placed} total={scopeCount} totalWords={everyone ? 'still being housed' : scopeLabel} searching={terms.length > 0} open={openBucket} onOpen={(b) => { setBucket(b); setPick(null); }}
          pick={bucket ? null : pick} onPick={(k) => { setPick(k); setBucket(null); }} numbers={numbers} onNumbers={setNumbersOpen} triaged={triaged}
          pills={pills} setFilters={setFilters} clearAll={clearAll} elsewhere={elsewhere} onElsewhere={() => update({ stage: 'all' })}
          starredCount={filters.starred ? 0 : starredCount} onStarred={() => update({ starred: true })}
          warm={warm} onWarm={(id) => { setWarm(id); setBucket('cooled'); }} warmWith={{ find: (id) => applicants.find((a) => a.id === id), placedOf: (id) => buckets?.of.get(id), lines, tx }} />
      )}
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: Array<[string, string]>;
}) {
  const changed = value !== options[0][0];
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] font-medium text-[var(--quiet)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[40px] w-full min-w-0 rounded-md border bg-[var(--card)] px-2 text-[15px] text-[var(--text)]"
        style={{ borderColor: changed ? 'var(--text)' : 'var(--edge)', boxShadow: changed ? '0 0 0 3px var(--soft)' : undefined }}
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function SmallChip({ on, n, onClick, children }: { on: boolean; n: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="inline-flex min-h-[32px] items-center gap-1.5 rounded border px-2.5 text-[13px] font-medium"
      style={{ borderColor: on ? 'var(--text)' : 'var(--line)', background: on ? 'var(--picked)' : 'var(--card)', color: on ? 'var(--text)' : 'var(--text)' }}>
      {children}<span className="text-[12px] font-semibold text-[var(--quiet)]">{n}</span>
    </button>
  );
}
