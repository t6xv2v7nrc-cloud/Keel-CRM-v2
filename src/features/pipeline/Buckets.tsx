// The Pipeline as buckets (31 December 2026, his brief): everyone still being housed in exactly one of six (buckets.ts), a
// tile each, one opened at a time full width underneath. A card says who, their tier, how long it has been quiet, why they
// are here and the one thing to do. Never notes, health or an address: only what `Placed` carries.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, CardHeader, Empty, Icon, useShowMore } from '../../components/ui';
import { askForInfo, askOneByOne } from '../applicants/AskInfo';
import { useSetIce } from '../../lib/hooks';
import { effectiveTier, isHoused } from '../../lib/search';
import type { PipelineFilters } from '../../lib/search';
import { tierLabel } from '../../lib/tiering';
import { BUCKETS, bucketHint, BUCKET_LABEL, mainButton, sortPlaced, tierSplit } from '../../lib/buckets';
import type { BucketKey, BucketSort, Placed } from '../../lib/buckets';
import { heatOf } from '../../lib/triage';
import type { Triage } from '../../lib/triage';
import { small, useSaid } from '../health/styles';
import { gapsOf } from '../../lib/prospects';
import { groupingOf, pickOf } from '../../lib/pipelineCharts';
import type { GroupBy, WarmKey, Week } from '../../lib/pipelineCharts';
import { useFold } from '../../lib/collapse';
import type { Applicant } from '../../lib/types';
import { bucketMark, tierMark } from './tierMark';
import { BubbleMapCard, FiguresSwitch, NumbersCard, WhereBar } from './Pictures';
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
}

const NOBODY: Record<BucketKey, string> = {
  today: 'Nothing is late or due today.', play: 'Nobody has a viewing, an offer or a home they are going for.', cooled: 'Everyone has been in touch lately, or has a next step booked.',
  missing: 'Everyone else has answered what matching needs.', ready: 'Everyone is in another bucket for now.', ice: 'Nobody is paused.',
};
const people = (n: number) => `${n} ${n === 1 ? 'client' : 'clients'}`;

export function Buckets({ placed, total, totalWords, searching, open, onOpen, triaged, pills, setFilters, clearAll, elsewhere, onElsewhere, starredCount, onStarred, warm, onWarm, warmWith, pick, onPick, numbers, onNumbers }: BucketsProps) {
  const [sort, setSort] = useState<BucketSort>('best');
  const heat = (a: Placed['applicant']) => { const t = triaged.get(a.id); return t ? heatOf(t) : null; };
  const held = useMemo(() => {
    const m = new Map<BucketKey, Placed[]>(BUCKETS.map((b) => [b.key, []]));
    for (const p of placed) m.get(p.bucket)!.push(p);
    return m;
  }, [placed]);
  const narrowed = pills.length > 0;
  const tiers = tierSplit(placed);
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-muted)]" aria-live="polite">
        <span>{narrowed ? <>Showing <strong className="text-[var(--ink)]">{placed.length}</strong> of {total} {totalWords}</> : <><strong className="text-[var(--ink)]">{total}</strong> {totalWords}</>}</span>
        {starredCount > 0 && (
          <button type="button" onClick={onStarred} className="inline-flex min-h-[32px] items-center gap-1 text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]">
            <Icon name="star" size={13} filled className="text-[var(--accent)]" />{starredCount} starred
          </button>
        )}
        {elsewhere > 0 && <button type="button" onClick={onElsewhere} className="min-h-[32px] text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]">{elsewhere} more in other stages</button>}
        {pills.map((p) => (
          <button key={p.label} type="button" onClick={() => setFilters(p.remove)} aria-label={`Remove filter ${p.label}`}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded border border-[var(--accent)] bg-[var(--surface)] px-2.5 text-[var(--accent-ink)] hover:bg-[var(--accent-soft)] pointer-coarse:min-h-[44px]">
            {p.label}<Icon name="x" size={12} />
          </button>
        ))}
        {narrowed && <button type="button" onClick={clearAll} className="min-h-[32px] text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]">Clear all</button>}
        <span className="ml-auto"><FiguresSwitch figures={figures} onFigures={setFigures} /></span>
      </div>

      {/* a search is for someone: who it found comes first, above the buckets */}
      {!open && searching && <BucketList key="found" bucket={null} list={placed} triaged={triaged} narrowed={narrowed} onClear={clearAll} sort={sort} onSort={setSort} onWarm={onWarm} />}

      <WhereBar placed={placed} open={open} onOpen={openBucket} figures={figures} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {BUCKETS.map((b) => (
          <Tile key={b.key} bucket={b.key} list={held.get(b.key)!} on={open === b.key} onClick={() => openBucket(b.key)} />
        ))}
      </div>

      {tiers.length > 0 && (
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--ink-muted)]">
          The thin bars are tiers: {tiers.map(({ tier }) => <TierKey key={tier} tier={tier} />)}
        </p>
      )}

      <div ref={open ? under : undefined} className="scroll-mt-[var(--land)]">
        {open && <BucketList key={open} bucket={open} list={held.get(open)!} triaged={triaged} narrowed={narrowed} onClose={() => onOpen(null)} onClear={clearAll} sort={sort} onSort={setSort} onWarm={onWarm} />}
      </div>

      <BubbleMapCard placed={placed} by={by} onBy={(k) => { setBy(k); if (groupingOf(pick)) onPick(null); }} figures={figures} onFigures={setFigures}
        onTap={(t) => ('bucket' in t ? openBucket(t.bucket) : openPick(t.pick))} on={groupingOf(pick) === by ? pick!.slice(by.length + 1) : by === 'bucket' ? open : null} />
      {picked?.under === 'map' && pickedList}

      <Card>
        <CardHeader icon="trend" title="Numbers" help="pipelineNumbers" open={fold.open} onToggle={fold.toggle} sub={fold.open ? undefined : 'How long quiet, what is missing, in and out, warm-ups'}>
          <FiguresSwitch figures={figures} onFigures={setFigures} />
        </CardHeader>
        {fold.open && <NumbersCard placed={placed} {...numbers} figures={figures} onPick={openPick} on={pick}
          onAsk={(gap) => askOneByOne(sortPlaced(placed.filter((p) => gapsOf(p.applicant).includes(gap)), 'best', heat).map((p) => p.applicant.id))} />}
      </Card>
      {picked?.under === 'numbers' && pickedList}
    </>
  );
}

/** A tier's mark and name; on a card the short one, so "Tier 4: families" is "Tier 4". */
function TierKey({ tier, brief = false }: { tier: number; brief?: boolean }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span aria-hidden className="h-2.5 w-2.5" style={{ background: tierMark(tier) }} />{brief ? tierLabel(tier).split(':')[0].trim() : tierLabel(tier)}</span>;
}

function Tile({ bucket, list, on, onClick }: { bucket: BucketKey; list: Placed[]; on: boolean; onClick: () => void }) {
  const late = bucket === 'today' ? list.filter((p) => p.late).length : 0;
  const split = tierSplit(list);
  return (
    <button type="button" aria-expanded={on} onClick={onClick}
      className="flex min-h-[124px] min-w-0 flex-col items-stretch rounded-lg border bg-[var(--surface)] p-3.5 text-left transition-colors hover:border-[var(--accent)] sm:p-4"
      style={{ borderColor: on ? 'var(--accent)' : 'var(--line)', boxShadow: on ? 'inset 0 0 0 1px var(--accent)' : undefined }}>
      <span className="flex items-center justify-between gap-2 text-[15px] font-semibold text-[var(--ink)]">
        <span className="flex min-w-0 items-center gap-2"><span aria-hidden className="h-3 w-3 shrink-0" style={{ background: bucketMark(bucket).fill }} />{BUCKET_LABEL[bucket]}</span>
        <Icon name="chevronDown" size={16} className={`shrink-0 text-[var(--ink-muted)] transition-transform ${on ? 'rotate-180' : ''}`} />
      </span>
      <span className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <strong className={`text-[32px] font-bold leading-tight tabular-nums ${list.length ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`} style={{ fontFamily: 'var(--font-display)' }}>{list.length}</strong>
        {late > 0 && <LateMark>{late} late</LateMark>}
      </span>
      <span className="mb-auto text-[13px] leading-snug text-[var(--ink-muted)]">{bucketHint(bucket)}</span>
      <span role="img" aria-label={split.length ? split.map((t) => `${tierLabel(t.tier)}: ${t.n}`).join(', ') : 'Nobody'} title={split.map((t) => `${tierLabel(t.tier)}: ${t.n}`).join(', ')}
        className="mt-2.5 flex h-2 w-full gap-[2px] overflow-hidden" style={{ background: split.length ? undefined : 'var(--viz-grid)' }}>
        {split.map((t) => <span key={t.tier} className="h-full" style={{ flex: `${t.n} 1 0`, minWidth: 3, background: tierMark(t.tier) }} />)}
      </span>
    </button>
  );
}

/** Late: a small gold mark and the word, never the colour alone. */
function LateMark({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-[var(--ink)]"><span aria-hidden className="h-2.5 w-2.5 rounded-full border-[3px] border-[var(--gold)]" />{children}</span>;
}

function BucketList({ bucket, list, triaged, narrowed, onClose, onClear, sort: by, onSort: setBy, onWarm }: {
  bucket: BucketKey | null; list: Placed[]; triaged: Map<string, Triage>; narrowed: boolean; onClose?: () => void; onClear: () => void;
  sort: BucketSort; onSort: (s: BucketSort) => void; onWarm: (id: string) => void;
}) {
  const sorted = useMemo(() => sortPlaced(list, by, (a) => { const t = triaged.get(a.id); return t ? heatOf(t) : null; }), [list, by, triaged]);
  const { limit, more, ref, showAll } = useShowMore(sorted.length, 10, 20);
  const title = bucket ? BUCKET_LABEL[bucket] : 'Found';
  return (
    <Card className="keel-rise overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
        <h2 className="m-0 min-w-0 flex-1 basis-[180px] text-[17px] font-semibold text-[var(--ink)]">{title} <span className="pl-1 text-[15px] font-normal text-[var(--ink-muted)]">{people(sorted.length)}</span></h2>
        {bucket === 'cooled' && sorted.length > 1 && <Button variant="primary" className={`${small} pointer-coarse:min-h-[44px]`} onClick={() => onWarm(sorted[0].applicant.id)}>Warm up all</Button>}
        {sorted.length > 1 && (
          <label className="order-last inline-flex items-center gap-2 text-[13px] text-[var(--ink-muted)] sm:order-none">
            Sort by
            <select value={by} onChange={(e) => setBy(e.target.value as BucketSort)} className="h-9 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[14px] text-[var(--ink)] pointer-coarse:h-11">
              <option value="best">Best bets first</option>
              <option value="quiet">Quiet longest</option>
            </select>
          </label>
        )}
        {onClose && <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="-mr-2 grid h-9 w-9 place-items-center rounded text-[var(--ink-muted)] hover:bg-[var(--surface-2)] pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="x" size={16} /></button>}
      </div>
      {sorted.length === 0 ? (
        <Empty icon="users" title={bucket ? `Nobody in ${BUCKET_LABEL[bucket]}` : 'Nobody found'} action={narrowed ? <Button onClick={onClear}>Clear the search and filters</Button> : undefined}>
          {narrowed ? 'Nobody here matches the search and filters.' : bucket ? NOBODY[bucket] : undefined}
        </Empty>
      ) : (
        <ul className="m-0 list-none p-0">
          {sorted.slice(0, limit).map((p) => <ClientCard key={p.applicant.id} p={p} next={triaged.get(p.applicant.id)?.next ?? null} showBucket={!bucket} onWarm={onWarm} />)}
          {more && (
            <li ref={ref} className="border-t border-[var(--line)] px-5 py-3 text-center text-[13px] text-[var(--ink-muted)]">
              Showing {limit} of {sorted.length}. <button type="button" onClick={showAll} className="min-h-[32px] font-medium text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]">Show all {sorted.length}</button>
            </li>
          )}
        </ul>
      )}
    </Card>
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
    <Card className="keel-rise overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
        <h2 className="m-0 min-w-0 flex-1 basis-[180px] text-[17px] font-semibold text-[var(--ink)]">{title} <span className="pl-1 text-[15px] font-normal text-[var(--ink-muted)]">{people(total)}</span></h2>
        {ask && here.length > 1 && <Button variant="primary" className={`${small} pointer-coarse:min-h-[44px]`} onClick={() => askOneByOne(here.map((p) => p.applicant.id))}>Ask them one at a time</Button>}
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="-mr-2 grid h-9 w-9 place-items-center rounded text-[var(--ink-muted)] hover:bg-[var(--surface-2)] pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="x" size={16} /></button>
      </div>
      {total === 0 ? <Empty icon="users" title="Nobody here now">The search, the filters or a change since have left nobody in it.</Empty> : (
        <ul className="m-0 list-none p-0">
          {here.slice(0, limit).map((p) => <ClientCard key={p.applicant.id} p={p} next={triaged.get(p.applicant.id)?.next ?? null} showBucket onWarm={onWarm} />)}
          {rest.slice(0, Math.max(0, limit - here.length)).map((a) => <PastRow key={a.id} a={a} />)}
          {more && (
            <li ref={ref} className="border-t border-[var(--line)] px-5 py-3 text-center text-[13px] text-[var(--ink-muted)]">
              Showing {limit} of {total}. <button type="button" onClick={showAll} className="min-h-[32px] font-medium text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]">Show all {total}</button>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}

/** Someone no longer being housed, on a list from In and out or How warm-ups went. */
function PastRow({ a }: { a: Applicant }) {
  return (
    <li className="flex items-center gap-x-3 border-t border-[var(--line)] px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1.5fr)] md:items-center md:gap-x-5">
        <Link to={`/applicants/${a.id}`} className="block truncate text-[15px] font-semibold text-[var(--ink)] hover:underline pointer-coarse:-my-2 pointer-coarse:py-2.5">{a.full_name}</Link>
        <div className="text-[13px] text-[var(--ink-muted)]"><TierKey brief tier={effectiveTier(a)} /></div>
        <div className="text-[14px] text-[var(--ink)]">{isHoused(a) ? 'Housed' : 'Closed'}</div>
      </div>
    </li>
  );
}

/** One client: who, their tier, how long it has been quiet, why they are here, and the one thing to do. */
function ClientCard({ p, next, showBucket, onWarm }: { p: Placed; next: Triage['next']; showBucket: boolean; onWarm: (id: string) => void }) {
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
    return open(next?.card ?? 'progress');
  };
  // in Cooled off the quiet is the reason, so the second line says the rest of it instead of repeating it
  const why = p.why === p.quiet.words ? 'No next step booked' : p.why;
  return (
    <li className="flex items-center gap-x-3 border-t border-[var(--line)] px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1.5fr)] md:items-center md:gap-x-5">
        <Link to={`/applicants/${a.id}`} className="block truncate text-[15px] font-semibold text-[var(--ink)] hover:underline pointer-coarse:-my-2 pointer-coarse:py-2.5">{a.full_name}</Link>
        <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--ink-muted)]">
          <TierKey brief tier={effectiveTier(a)} />
          <span>{p.quiet.words}</span>
        </div>
        <div className="text-[14px] leading-snug text-[var(--ink)]">
          {p.late && <><LateMark>Late</LateMark>{' · '}</>}
          <span>{showBucket && p.bucket !== 'missing' ? `${BUCKET_LABEL[p.bucket]}: ${why.charAt(0).toLowerCase()}${why.slice(1)}` : why}</span>
        </div>
      </div>
      <Button className={`${small} shrink-0 whitespace-normal pointer-coarse:min-h-[44px] max-w-[132px] md:w-[180px] md:max-w-none`} busy={ice.isPending} onClick={act} aria-label={`${label}: ${a.full_name}`}>{label}</Button>
    </li>
  );
}
