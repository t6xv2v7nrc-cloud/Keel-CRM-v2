// The Pipeline as buckets (31 December 2026, his brief): everyone still being housed in exactly one of six (buckets.ts), a
// pen tub each (Tubs.tsx), one opened at a time: under the tubs on a computer, with the screen to itself on a phone. A row
// says who, their tier, how long it has been quiet, why they are here and the one thing to do. Never notes, health or an address: only what `Placed` carries.

import { useEffect, useMemo, useRef, useState } from 'react';
import { nextLink } from '../../lib/nextThing';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, CardHeader, Drawing, Empty, Icon, MAIN_BUTTON, PenRule, Ruled, useShowMore, WORD_LINK } from '../../components/ui';
import { askForInfo, askOneByOne } from '../applicants/AskInfo';
import { useSetIce } from '../../lib/hooks';
import { effectiveTier, isHoused } from '../../lib/search';
import type { PipelineFilters } from '../../lib/search';
import { tierLabel } from '../../lib/tiering';
import { BUCKETS, BUCKET_LABEL, mainButton, sortPlaced, startWith } from '../../lib/buckets';
import type { BucketKey, BucketSort, Placed } from '../../lib/buckets';
import { heatOf } from '../../lib/triage';
import type { Triage } from '../../lib/triage';
import { useSaid } from '../health/styles';
import { gapsOf } from '../../lib/prospects';
import { groupingOf, pickOf } from '../../lib/pipelineCharts';
import type { GroupBy, WarmKey, Week } from '../../lib/pipelineCharts';
import { useFold } from '../../lib/collapse';
import type { Applicant } from '../../lib/types';
import { BubbleMapCard, FiguresSwitch, NumbersCard, WhereTable } from './Pictures';
import { Tubs } from './Tubs';
import { WarmUp } from './WarmUp';
import type { WarmUpProps } from './WarmUp';

export interface BucketsProps {
  /** the clients the search and filters leave, each with their bucket */
  placed: Placed[];
  /** everyone the stage shown holds, before the search and filters, and what they are called */
  total: number;
  totalWords: string;
  searching: boolean;
  open: BucketKey | null;
  onOpen: (b: BucketKey | null) => void;
  triaged: Map<string, Triage>;
  pills: Array<{ label: string; remove: (f: PipelineFilters) => PipelineFilters }>;
  setFilters: (f: (now: PipelineFilters) => PipelineFilters) => void;
  clearAll: () => void;
  elsewhere: number;
  onElsewhere: () => void;
  starredCount: number;
  onStarred: () => void;
  /** the cooled off client being warmed up, and what that needs */
  warm: string | null;
  onWarm: (id: string | null) => void;
  warmWith: Pick<WarmUpProps, 'find' | 'placedOf' | 'lines' | 'tx'>;
  /** the part of a picture whose people are showing (pipelineCharts.ts), kept in the address */
  pick: string | null;
  onPick: (pick: string | null) => void;
  /** what the charts under Numbers need, worked out only while they are open */
  numbers: { weeks: Week[]; warm: Record<WarmKey, string[]> };
  onNumbers: (open: boolean) => void;
  /** who is waiting for a reply, and the search with its filters: under the buckets, which come first */
  awaiting: ReactNode;
  finder: ReactNode;
  /** the last one in Do today has just been dealt with: the boat, on the empty bucket */
  boat: 'drawn' | 'finished' | null;
}

const NOBODY: Record<BucketKey, string> = {
  today: 'Nothing is late or due today.', play: 'Nobody has a viewing, an offer or a home they are going for.', cooled: 'Everyone has been in touch lately, or has a next step booked.',
  missing: 'Everyone else has answered what matching needs.', ready: 'Everyone is in another bucket for now.', ice: 'Nobody is paused.',
};
const people = (n: number) => `${n} ${n === 1 ? 'client' : 'clients'}`;

export function Buckets({ placed, total, totalWords, searching, open, onOpen, triaged, pills, setFilters, clearAll, elsewhere, onElsewhere, starredCount, onStarred, warm, onWarm, warmWith, pick, onPick, numbers, onNumbers, awaiting, finder, boat }: BucketsProps) {
  const [sort, setSort] = useState<BucketSort>('best');
  const heat = (a: Placed['applicant']) => { const t = triaged.get(a.id); return t ? heatOf(t) : null; };
  const held = useMemo(() => {
    const m = new Map<BucketKey, Placed[]>(BUCKETS.map((b) => [b.key, []]));
    for (const p of placed) m.get(p.bucket)!.push(p);
    return m;
  }, [placed]);
  const narrowed = pills.length > 0;
  const [figures, setFigures] = useState(false);
  const [by, setBy] = useState<GroupBy>(() => groupingOf(pick) ?? 'bucket');
  const fold = useFold('pipeline.numbers', false);
  useEffect(() => onNumbers(fold.open), [fold.open, onNumbers]);
  // the people behind the part of a picture that was tapped: under the map, or under Numbers
  const picked = useMemo(() => pickOf(pick, { placed, ...numbers }), [pick, placed, numbers]);
  const under = useRef<HTMLDivElement | null>(null);
  const tapped = useRef(false);
  useEffect(() => {
    if (!tapped.current || !(open || picked)) return;
    tapped.current = false;
    const el = under.current, top = el?.getBoundingClientRect().top ?? 0;
    // on a phone an open bucket has the screen to itself: from the top
    if (open && window.matchMedia('(max-width: 39.98rem)').matches) { window.scrollTo(0, 0); return; }
    if (!el || (top >= 0 && top < window.innerHeight * 0.55)) return; // already in view
    el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [open, picked]);
  const openBucket = (b: BucketKey) => { tapped.current = true; onOpen(open === b ? null : b); };
  const openPick = (k: string) => { tapped.current = true; onPick(pick === k ? null : k); };
  const pickedList = picked && (
    <div ref={under} className="scroll-mt-[var(--land)]">
      <PickedList key={pick} title={picked.title} ids={picked.ids} ask={picked.ask} find={warmWith.find} placedOf={warmWith.placedOf} triaged={triaged} heat={heat} onWarm={onWarm} onClose={() => onPick(null)} />
    </div>
  );

  if (warm) return <WarmUp order={sortPlaced(held.get('cooled')!, sort, heat).map((p) => p.applicant.id)} at={warm} onAt={onWarm} onBack={() => onWarm(null)} {...warmWith} />;

  const first = startWith(held);
  const hidden = open ? 'max-sm:hidden' : ''; // on a phone an open bucket is a page of its own
  const showing = narrowed || starredCount > 0 || elsewhere > 0;
  const shown = showing && (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-[var(--quiet)]" aria-live="polite">
      {narrowed && <span>Showing <strong className="text-[var(--text)]">{placed.length}</strong> of {total} {totalWords}</span>}
      {starredCount > 0 && (
        <button type="button" onClick={onStarred} className="inline-flex min-h-[32px] items-center gap-1.5 font-semibold text-[var(--action)] hover:underline pointer-coarse:min-h-[44px]">
          <Icon name="star" size={14} filled />{starredCount} starred
        </button>
      )}
      {elsewhere > 0 && <button type="button" onClick={onElsewhere} className="min-h-[32px] font-semibold text-[var(--action)] hover:underline pointer-coarse:min-h-[44px]">{elsewhere} more in other stages</button>}
      {pills.map((p) => (
        <button key={p.label} type="button" onClick={() => setFilters(p.remove)} aria-label={`Remove filter ${p.label}`}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded border border-[var(--edge)] bg-[var(--card)] px-2.5 font-medium text-[var(--text)] hover:bg-[var(--soft)] pointer-coarse:min-h-[44px]">
          {p.label}<Icon name="x" size={13} className="text-[var(--action)]" />
        </button>
      ))}
      {narrowed && <button type="button" onClick={clearAll} className="min-h-[32px] font-semibold text-[var(--action)] hover:underline pointer-coarse:min-h-[44px]">Clear all</button>}
    </div>
  );

  return (
    <>
      <div className={`keel-rise flex flex-col gap-5 ${hidden}`}>
        {figures && <WhereTable placed={placed} onOpen={openBucket} />}
        {figures
          ? <div className="flex flex-wrap items-center justify-between gap-4"><Start first={first} open={open} onOpen={openBucket} /><FiguresSwitch figures onFigures={setFigures} /></div>
          : <Tubs held={held} boat={boat} open={open} onOpen={openBucket} start={first && !open ? <Start first={first} open={open} onOpen={openBucket} /> : null}
              foot={<><span className="text-[15px] text-[var(--quiet)]"><strong className="font-semibold text-[var(--text)]">{placed.length}</strong> {narrowed ? `of ${total} ${totalWords}` : totalWords}</span><FiguresSwitch figures={false} onFigures={setFigures} /></>} />}
      </div>

      <div ref={open ? under : undefined} className="scroll-mt-[var(--land)]">
        {open && <BucketList key={open} boat={open === 'today' ? boat : null} bucket={open} list={held.get(open)!} triaged={triaged} narrowed={narrowed} onClose={() => onOpen(null)} onClear={clearAll} sort={sort} onSort={setSort} onWarm={onWarm} />}
      </div>

      <div className={`flex flex-col gap-7 ${hidden}`}>
        {awaiting && <Ruled>{awaiting}</Ruled>}

        <div className="flex flex-col gap-3">
          {finder}
          {shown}
        </div>

        {/* a search is for someone: who it found comes straight under it */}
        {!open && searching && <BucketList key="found" bucket={null} list={placed} triaged={triaged} narrowed={narrowed} onClear={clearAll} sort={sort} onSort={setSort} onWarm={onWarm} />}

        <Ruled>
          <BubbleMapCard placed={placed} by={by} onBy={(k) => { setBy(k); if (groupingOf(pick)) onPick(null); }} figures={figures} onFigures={setFigures}
            onTap={(t) => ('bucket' in t ? openBucket(t.bucket) : openPick(t.pick))} on={groupingOf(pick) === by ? pick!.slice(by.length + 1) : by === 'bucket' ? open : null} />
          {picked?.under === 'map' && pickedList}

          <Card>
            <CardHeader title="Numbers" help="pipelineNumbers" open={fold.open} onToggle={fold.toggle} sub="How long quiet, what is missing, in and out, warm-ups">
              <FiguresSwitch figures={figures} onFigures={setFigures} />
            </CardHeader>
            {fold.open && <NumbersCard placed={placed} {...numbers} figures={figures} onPick={openPick} on={pick}
              onAsk={(gap) => askOneByOne(sortPlaced(placed.filter((p) => gapsOf(p.applicant).includes(gap)), 'best', heat).map((p) => p.applicant.id))} />}
          </Card>
          {picked?.under === 'numbers' && pickedList}
        </Ruled>
      </div>
    </>
  );
}

/** The page's one filled button: it opens the bucket to start with. Not there while a bucket is open, whose first row has it. */
function Start({ first, open, onOpen }: { first: ReturnType<typeof startWith>; open: BucketKey | null; onOpen: (b: BucketKey) => void }) {
  if (!first || open) return null;
  return <button type="button" onClick={() => onOpen(first.bucket)} className={`${MAIN_BUTTON} w-full sm:w-auto`}>{first.words}</button>;
}

/** Tier 1 stands out in black ink; the rest are quiet. The short name: "Tier 4: families" is "Tier 4". */
function Tier({ tier }: { tier: number }) {
  return <span className={`whitespace-nowrap text-[14px] ${tier <= 1 ? 'font-semibold text-[var(--text)]' : 'text-[var(--quiet)]'}`}>{tierLabel(tier).split(':')[0].trim()}</span>;
}

function BucketList({ bucket, list, triaged, narrowed, onClose, onClear, sort: by, onSort: setBy, onWarm, boat = null }: {
  bucket: BucketKey | null; list: Placed[]; triaged: Map<string, Triage>; narrowed: boolean; onClose?: () => void; onClear: () => void;
  sort: BucketSort; onSort: (s: BucketSort) => void; onWarm: (id: string) => void; boat?: BucketsProps['boat'];
}) {
  const sorted = useMemo(() => sortPlaced(list, by, (a) => { const t = triaged.get(a.id); return t ? heatOf(t) : null; }), [list, by, triaged]);
  const { limit, more, ref, showAll } = useShowMore(sorted.length, 10, 20);
  const title = bucket ? BUCKET_LABEL[bucket] : 'Found';
  return (
    <section className="keel-rise flex flex-col" aria-label={title}>
      {/* on a phone the page's own title says which bucket it is (PipelinePage.tsx) */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-2">
        <h2 className={`m-0 min-w-0 flex-1 basis-[180px] text-[22px] font-semibold text-[var(--text)] ${bucket ? 'max-sm:hidden' : ''}`}>{title} <span className="pl-1 text-[15px] font-normal text-[var(--quiet)]">{people(sorted.length)}</span></h2>
        {sorted.length > 1 && (
          <label className="inline-flex items-center gap-1 text-[15px] text-[var(--quiet)]">
            Sort by
            <select value={by} onChange={(e) => setBy(e.target.value as BucketSort)} className="h-10 rounded-md bg-[var(--card)] px-1.5 text-[15px] font-semibold text-[var(--action)] pointer-coarse:h-11">
              <option value="best">Best bets first</option>
              <option value="quiet">Quiet longest</option>
            </select>
          </label>
        )}
        {onClose && <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="-mr-2 grid h-10 w-10 place-items-center rounded text-[var(--action)] hover:bg-[var(--soft)] max-sm:hidden pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="x" size={18} /></button>}
      </div>
      <PenRule />
      {bucket === 'cooled' && sorted.length > 1 && <div className="border-b border-[var(--line)] py-4"><button type="button" className={`${MAIN_BUTTON} w-full sm:w-auto`} onClick={() => onWarm(sorted[0].applicant.id)}>Warm them up, one at a time</button></div>}
      {/* on a phone the open bucket has the screen, so the boat is here; on a computer it is on the tub above */}
      {boat && sorted.length === 0 && <Drawing moment="done" how={boat} className="mx-auto mt-8 w-[200px] sm:hidden" />}
      {sorted.length === 0 ? (
        <Empty title={bucket ? `Nobody in ${BUCKET_LABEL[bucket]}` : 'Nobody found'} action={narrowed ? <Button onClick={onClear}>Clear the search and filters</Button> : undefined}>
          {narrowed ? 'Nobody here matches the search and filters.' : bucket ? NOBODY[bucket] : undefined}
        </Empty>
      ) : (
        <ul className="m-0 list-none p-0">
          {sorted.slice(0, limit).map((p, i) => <ClientRow key={p.applicant.id} p={p} main={i === 0 && !!bucket && bucket !== 'cooled'} next={triaged.get(p.applicant.id)?.next ?? null} showBucket={!bucket} onWarm={onWarm} />)}
          {more && (
            <li ref={ref} className="py-3 text-[14px] text-[var(--quiet)]">
              Showing {limit} of {sorted.length}. <button type="button" onClick={showAll} className="min-h-[32px] font-semibold text-[var(--action)] hover:underline pointer-coarse:min-h-[44px]">Show all {sorted.length}</button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** The people behind part of a picture. Those still being housed have the same card as in a bucket; the rest say how it ended. */
function PickedList({ title, ids, ask, find, placedOf, triaged, heat, onWarm, onClose }: {
  title: string; ids: string[]; ask?: boolean; find: (id: string) => Applicant | null | undefined; placedOf: (id: string) => Placed | null | undefined;
  triaged: Map<string, Triage>; heat: (a: Applicant) => number | null; onWarm: (id: string) => void; onClose: () => void;
}) {
  const here = sortPlaced(ids.map((id) => placedOf(id)).filter((p): p is Placed => !!p), 'best', heat);
  const rest = ids.filter((id) => !placedOf(id)).map((id) => find(id)).filter((a): a is Applicant => !!a).sort((x, y) => x.full_name.localeCompare(y.full_name));
  const { limit, more, ref, showAll } = useShowMore(here.length + rest.length, 10, 20);
  const total = here.length + rest.length;
  return (
    <section className="keel-rise flex flex-col py-4" aria-label={title}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-2">
        <h2 className="m-0 min-w-0 flex-1 basis-[180px] text-[20px] font-semibold text-[var(--text)]">{title} <span className="pl-1 text-[15px] font-normal text-[var(--quiet)]">{people(total)}</span></h2>
        {ask && here.length > 1 && <Button onClick={() => askOneByOne(here.map((p) => p.applicant.id))}>Ask them one at a time</Button>}
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="-mr-2 grid h-10 w-10 place-items-center rounded text-[var(--action)] hover:bg-[var(--soft)] pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="x" size={18} /></button>
      </div>
      <PenRule />
      {total === 0 ? <Empty title="Nobody here now">The search, the filters or a change since have left nobody in it.</Empty> : (
        <ul className="m-0 list-none p-0">
          {here.slice(0, limit).map((p) => <ClientRow key={p.applicant.id} p={p} next={triaged.get(p.applicant.id)?.next ?? null} showBucket onWarm={onWarm} />)}
          {rest.slice(0, Math.max(0, limit - here.length)).map((a) => <PastRow key={a.id} a={a} />)}
          {more && (
            <li ref={ref} className="py-3 text-[14px] text-[var(--quiet)]">
              Showing {limit} of {total}. <button type="button" onClick={showAll} className="min-h-[32px] font-semibold text-[var(--action)] hover:underline pointer-coarse:min-h-[44px]">Show all {total}</button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** Someone no longer being housed, on a list from In and out or How warm-ups went. */
function PastRow({ a }: { a: Applicant }) {
  return (
    <li className={ROW}>
      <Link to={`/applicants/${a.id}`} className={NAME}>{a.full_name}</Link>
      <Tier tier={effectiveTier(a)} />
      <span className="col-span-2 text-[14.5px] text-[var(--quiet)] md:col-span-1">{isHoused(a) ? 'Housed' : 'Closed'}</span>
    </li>
  );
}

// a row: who and their tier, why they are here, how long quiet, the one thing to do. One under the other on a phone
const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 border-b border-[var(--line)] py-3.5 md:grid-cols-[minmax(0,1.1fr)_60px_minmax(0,1.5fr)_minmax(0,1.1fr)_200px] md:items-center md:py-2.5';
const NAME = 'block truncate text-[16px] font-semibold text-[var(--text)] hover:underline pointer-coarse:-my-2 pointer-coarse:py-2.5';

/** One client: who, their tier, how long it has been quiet, why they are here, and the one thing to do. */
function ClientRow({ p, next, main = false, showBucket, onWarm }: {
  p: Placed; next: Triage['next']; /** the first of an open bucket: the page's one filled button */ main?: boolean; showBucket: boolean; onWarm: (id: string) => void;
}) {
  const a = p.applicant;
  const go = useNavigate();
  const ice = useSetIce();
  const said = useSaid();
  const first = a.full_name.trim().split(/\s+/)[0] || 'them';
  const label = mainButton(p, next?.kind ?? null);
  const open = (card: string) => go(`/applicants/${a.id}#${card}`);
  const act = () => {
    if (p.bucket === 'ice') return ice.mutate({ applicant: a, on: false }, said(`${first} is back from ice, with a check in due today`));
    if (p.bucket === 'missing') return askForInfo(a.id);
    if (p.bucket === 'cooled') return onWarm(a.id);
    if (p.bucket === 'ready') return open('suitable');
    if (p.bucket === 'today' && next?.kind === 'ask') return askForInfo(a.id);
    return next ? go(nextLink(a.id, next)) : open('progress');
  };
  // in Cooled off the quiet is the reason, so the second line says the rest of it instead of repeating it
  const why = p.why === p.quiet.words ? 'No next step booked' : p.why;
  return (
    <li className={ROW}>
      <Link to={`/applicants/${a.id}`} className={NAME}>{a.full_name}</Link>
      <Tier tier={effectiveTier(a)} />
      <span className="col-span-2 text-[14.5px] leading-snug text-[var(--text)] md:col-span-1">
        {p.late && <><strong className="keel-late">Late.</strong>{' '}</>}
        {showBucket && p.bucket !== 'missing' ? `${BUCKET_LABEL[p.bucket]}: ${why.charAt(0).toLowerCase()}${why.slice(1)}` : why}
      </span>
      <span className="col-span-2 text-[14px] text-[var(--quiet)] md:col-span-1">{p.quiet.words}</span>
      <span className={`col-span-2 md:col-span-1 md:justify-self-end ${main ? 'mt-2 md:mt-0' : ''}`}>
        <button type="button" disabled={ice.isPending} onClick={act} aria-label={`${label}: ${a.full_name}`}
          className={main ? `${MAIN_BUTTON} w-full md:min-h-[44px] md:w-auto md:px-4 md:text-[15px]` : WORD_LINK}>
          {label}{!main && <Icon name="arrowRight" size={17} className="shrink-0" />}
        </button>
      </span>
    </li>
  );
}
