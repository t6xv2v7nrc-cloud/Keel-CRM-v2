// The pictures on the Buckets Pipeline (pipelineCharts.ts): the bar of where everyone is, the bubble map, and the charts
// under Numbers. Drawn by hand on the --viz-* tokens; every number is also in the Figures view, and a tap shows the people.
// The dots never move by themselves: the same people always land in the same places.

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '../../components/ui';
import { BUCKETS, tierSplit } from '../../lib/buckets';
import type { BucketKey, Placed } from '../../lib/buckets';
import { FLOWS, GROUPINGS, groupsOf, LABEL_HEIGHT, layBubbles, missingBars, quietBars, tapOf, WARM_KEYS } from '../../lib/pipelineCharts';
import type { Dot, Flow, GroupBy, WarmKey, Week } from '../../lib/pipelineCharts';
import { grouped } from '../../lib/format';
import { effectiveTier } from '../../lib/search';
import { tierLabel, tierNumbers } from '../../lib/tiering';
import { small } from '../health/styles';
import { bucketMark, tierMark } from './tierMark';

const shortTier = (t: number) => tierLabel(t).split(':')[0].trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Shared: the switch and the Figures table ────────────────────────

export function Pills<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full rounded border border-[var(--line-strong)] bg-[var(--surface)] p-0.5">
      {options.map(([v, words]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)}
          className={`rounded px-2.5 py-1 text-[13px] font-medium sm:px-3 pointer-coarse:min-h-[44px] ${value === v ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>{words}</button>
      ))}
    </div>
  );
}
export const FiguresSwitch = ({ figures, onFigures }: { figures: boolean; onFigures: (v: boolean) => void }) =>
  <Pills label="Show as" value={figures ? 'figures' : 'charts'} options={[['charts', 'Charts'], ['figures', 'Figures']]} onPick={(v) => onFigures(v === 'figures')} />;

function Table({ head, rows }: { head: ReactNode[]; rows: Array<{ key: string; name: string; onOpen?: () => void; cells: ReactNode[] }> }) {
  return (
    <table className="w-full border-collapse text-[14px] text-[var(--ink)]">
      <thead><tr className="border-b border-[var(--line)] text-[13px] text-[var(--ink-muted)]">{head.map((h, i) => <th key={i} scope="col" className={`py-2 pl-2 align-bottom font-medium first:pl-0 ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-b border-[var(--line)] last:border-0">
            <th scope="row" className="py-0 text-left font-normal">
              {r.onOpen ? <button type="button" onClick={r.onOpen} className="min-h-[36px] py-1 text-left text-[var(--link)] hover:underline pointer-coarse:min-h-[44px]">{r.name}</button> : <span className="block py-2">{r.name}</span>}
            </th>
            {r.cells.map((c, i) => <td key={i} className="py-1 pl-2 text-right tabular-nums">{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
const dash = (n: number) => (n ? grouped(n) : <span className="text-[var(--ink-muted)]">0</span>);

// ── Where everyone is ───────────────────────────────────────────────

/** One bar across the page, split by bucket. The tiles under it carry the same marks, so they are its key. */
export function WhereBar({ placed, open, onOpen, figures }: { placed: Placed[]; open: BucketKey | null; onOpen: (b: BucketKey) => void; figures: boolean }) {
  const parts = BUCKETS.map((b) => ({ ...b, list: placed.filter((p) => p.bucket === b.key) }));
  if (figures) {
    const tiers = tierNumbers();
    return (
      <Table head={['', 'Clients', 'Late', ...tiers.map((t) => <span key={t} title={tierLabel(t)}><span className="hidden sm:inline">{shortTier(t)}</span><span className="sm:hidden">T{t}</span></span>)]}
        rows={parts.map((b) => {
          const split = new Map(tierSplit(b.list).map((t) => [t.tier, t.n]));
          return { key: b.key, name: b.label, onOpen: () => onOpen(b.key), cells: [<strong key="n" className="font-semibold">{grouped(b.list.length)}</strong>, dash(b.list.filter((p) => p.late).length), ...tiers.map((t) => dash(split.get(t) ?? 0))] };
        })} />
    );
  }
  if (!placed.length) return null;
  return (
    <div role="group" aria-label="Where everyone is" className="flex h-9 w-full gap-[2px] pointer-coarse:h-11">
      {parts.filter((b) => b.list.length).map((b) => {
        const share = b.list.length / placed.length, words = `${b.label}: ${grouped(b.list.length)} of ${grouped(placed.length)}`;
        return (
          <button key={b.key} type="button" onClick={() => onOpen(b.key)} aria-label={words} aria-pressed={open === b.key} title={words}
            className="relative flex min-w-[6px] items-center justify-center overflow-hidden rounded text-[13px] font-semibold tabular-nums outline-offset-2 hover:brightness-110"
            style={{ flex: `${b.list.length} 1 0`, background: bucketMark(b.key).fill, color: bucketMark(b.key).ink, border: bucketMark(b.key).edge ? '1px solid var(--viz-axis)' : undefined }}>
            {share >= 0.09 && grouped(b.list.length)}
          </button>
        );
      })}
    </div>
  );
}

// ── The bubble map ──────────────────────────────────────────────────

const touch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export function BubbleMapCard({ placed, by, onBy, figures, onFigures, onTap, on }: {
  placed: Placed[]; by: GroupBy; onBy: (by: GroupBy) => void; figures: boolean; onFigures: (v: boolean) => void;
  onTap: (t: ReturnType<typeof tapOf>) => void; /** the group whose people are showing */ on: string | null;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setWidth(Math.floor(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const groups = useMemo(() => groupsOf(placed, by), [placed, by]);
  const map = useMemo(() => (width > 0 && !figures ? layBubbles(groups, width, width < 480 ? 460 : 330) : null), [groups, width, figures]);
  const [tip, setTip] = useState<Dot | null>(null);
  const [near] = useState(touch);
  const go = useNavigate();
  const open = (key: string) => onTap(tapOf(by, key));
  const label = GROUPINGS.find((g) => g.key === by)!.label;
  const dotAt = (e: { target: EventTarget }): Dot | null => {
    const id = (e.target as Element).getAttribute('data-id');
    if (!id || !map) return null;
    for (const b of map.bubbles) { const d = b.dots.find((x) => x.p.applicant.id === id); if (d) return d; }
    return null;
  };
  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-[220px]">
          <h2 className="m-0 text-[17px] font-semibold text-[var(--ink)]">Everyone, by {by === 'lha' ? 'LHA area' : label.toLowerCase()}</h2>
          <p className="m-0 text-[13px] text-[var(--ink-muted)]">{near ? 'One dot is one client. Tap a group to see who is in it' : 'One dot is one client. Click one to open them, or a name to see the group'}</p>
        </div>
        <Pills label="Group by" value={by} options={GROUPINGS.map((g) => [g.key, g.label] as const)} onPick={onBy} />
        <FiguresSwitch figures={figures} onFigures={onFigures} />
      </div>
      {figures && (
        <Table head={[label, 'Clients', 'Late', 'From an officer']} rows={groups.map((g) => ({ key: g.key, name: g.label, onOpen: () => open(g.key), cells: [<strong key="n" className="font-semibold">{grouped(g.people.length)}</strong>, dash(g.late), dash(g.officer)] }))} />
      )}
      <div ref={box} className={figures ? 'h-0 overflow-hidden' : 'relative'} style={figures ? undefined : { minHeight: placed.length ? 120 : 0 }}>
        {map && (
          <>
            <svg aria-hidden width={map.width} height={map.height} viewBox={`0 0 ${map.width} ${map.height}`} className={`block max-w-full ${near ? 'pointer-events-none' : ''}`}
              onPointerOver={(e) => setTip(dotAt(e))} onPointerLeave={() => setTip(null)}
              onClick={(e) => {
                const d = dotAt(e);
                if (d) { go(`/applicants/${d.p.applicant.id}`); return; }
                const at = e.currentTarget.getBoundingClientRect(), x = e.clientX - at.left, y = e.clientY - at.top;
                const b = map.bubbles.find((m) => x >= m.left && x < m.left + m.width && y >= m.top && y <= m.foot);
                if (b) open(b.group.key);
              }}>
              {map.bubbles.map((b) => (
                <g key={b.group.key}>
                  {b.dots.map((d) => {
                    const t = effectiveTier(d.p.applicant);
                    return (
                      <g key={d.p.applicant.id}>
                        {d.ring !== null && <circle cx={d.x} cy={d.y} r={d.ring} fill="none" stroke="var(--gold)" strokeWidth={1.75 * (d.r / (d.r > 5 ? 7 : 4.5) || 1)} />}
                        <circle data-id={d.p.applicant.id} cx={d.x} cy={d.y} r={d.r} fill={tierMark(t)} stroke={tierMark(t) === 'var(--viz-none)' ? 'var(--viz-edge)' : 'none'} strokeWidth={0.75} className={near ? '' : 'cursor-pointer'} />
                      </g>
                    );
                  })}
                </g>
              ))}
              {tip && <circle cx={tip.x} cy={tip.y} r={(tip.ring ?? tip.r) + 2.5} fill="none" stroke="var(--ink)" strokeWidth={1.5} pointerEvents="none" />}
            </svg>
            {/* each name is the button for its group; on a phone it reaches up over the dots, which are too small to tap */}
            {map.bubbles.map((b) => (
              <button key={b.group.key} type="button" onClick={() => open(b.group.key)} aria-pressed={on === b.group.key}
                aria-label={`${b.group.label}: ${grouped(b.group.people.length)} ${b.group.people.length === 1 ? 'client' : 'clients'}${b.group.late ? `, ${b.group.late} late` : ''}`}
                className="absolute flex flex-col items-center justify-end rounded px-0.5 text-center text-[13px] leading-tight text-[var(--ink)] hover:underline"
                style={{ left: b.left, width: b.width, top: near ? b.top : b.foot, height: (near ? b.foot - b.top : 0) + LABEL_HEIGHT }}>
                <span className={`flex w-full flex-col items-center justify-start overflow-hidden pt-1 ${on === b.group.key ? 'text-[var(--accent-ink)]' : ''}`} style={{ height: LABEL_HEIGHT }}>
                  <span className="line-clamp-2 max-w-full"><strong className="font-semibold tabular-nums">{grouped(b.group.people.length)}</strong> {b.group.label}</span>
                </span>
              </button>
            ))}
            {tip && <DotTip dot={tip} width={map.width} />}
          </>
        )}
      </div>
      {!figures && placed.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[13px] text-[var(--ink-muted)]" aria-label="Key">
          {tierSplit(placed).map(({ tier }) => <Key key={tier} words={shortTier(tier)}><circle cx={7} cy={7} r={4.5} fill={tierMark(tier)} stroke={tierMark(tier) === 'var(--viz-none)' ? 'var(--viz-edge)' : 'none'} strokeWidth={0.75} /></Key>)}
          <Key words="Ring: something is late"><circle cx={7} cy={7} r={5.5} fill="none" stroke="var(--gold)" strokeWidth={2} /></Key>
          <Key words="Bigger: a housing officer referred them"><circle cx={7} cy={7} r={6.5} fill="none" stroke="var(--ink-muted)" strokeWidth={1.25} /></Key>
        </ul>
      )}
      {placed.length === 0 && <p className="m-0 text-[14px] text-[var(--ink-muted)]">Nobody matches the search and filters.</p>}
    </Card>
  );
}

const Key = ({ words, children }: { words: string; children: ReactNode }) =>
  <li className="inline-flex items-center gap-1.5"><svg aria-hidden width={14} height={14} viewBox="0 0 14 14">{children}</svg>{words}</li>;

/** First name, tier and days, and nothing else. */
function DotTip({ dot, width }: { dot: Dot; width: number }) {
  const a = dot.p.applicant, under = dot.y < 60;
  return (
    <div aria-hidden className="pointer-events-none absolute z-10 w-max max-w-[220px] -translate-x-1/2 rounded border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-[13px] text-[var(--ink)] shadow-[var(--shadow-pop)]"
      style={{ left: Math.min(Math.max(dot.x, 112), Math.max(112, width - 112)), top: under ? dot.y + 14 : dot.y - 14, transform: `translate(-50%, ${under ? '0' : '-100%'})` }}>
      <strong className="block font-semibold">{a.full_name.trim().split(/\s+/)[0] || 'No name'}</strong>
      <span className="text-[var(--ink-muted)]">{[shortTier(effectiveTier(a)), dot.p.quiet.words, dot.p.late ? 'something is late' : null].filter(Boolean).join(' · ')}</span>
    </div>
  );
}

// ── Numbers ─────────────────────────────────────────────────────────

export interface NumbersProps { placed: Placed[]; weeks: Week[]; warm: Record<WarmKey, string[]>; figures: boolean; onPick: (pick: string) => void; on: string | null; onAsk: (gap: string) => void }

export function NumbersCard({ placed, weeks, warm, figures, onPick, on, onAsk }: NumbersProps) {
  const quiet = useMemo(() => quietBars(placed), [placed]);
  const missing = useMemo(() => missingBars(placed), [placed]);
  const most = Math.max(1, ...quiet.map((b) => b.people.length)), mostMissing = missing[0]?.people.length ?? 1, tried = warm.tried.length;
  return (
    <div className="flex flex-col gap-7 p-4 sm:p-5">
      <div className="grid gap-x-10 gap-y-7 lg:grid-cols-2">
        <Section title="How long they have been quiet" sub="Since either of you was last in touch">
          {figures ? <Table head={['', 'Clients']} rows={quiet.map((b) => ({ key: b.key, name: b.label, onOpen: () => onPick(`quiet:${b.key}`), cells: [dash(b.people.length)] }))} />
            : <div className="-mx-2 flex flex-col">{quiet.map((b) => <Row key={b.key} label={b.label} n={b.people.length} share={b.people.length / most} on={on === `quiet:${b.key}`} onClick={() => onPick(`quiet:${b.key}`)} />)}</div>}
          <Quiet>Never contacted means nothing from us is logged. Some of those chats may be on WhatsApp and never written down</Quiet>
        </Section>
        <Section title="What is missing" sub="Answers matching needs">
          {missing.length === 0 ? <Quiet>Nothing is missing from anyone here</Quiet>
            : figures ? <Table head={['', 'Clients', '']} rows={missing.map((b) => ({ key: b.key, name: b.label, onOpen: () => onPick(`gap:${b.key}`), cells: [dash(b.people.length), <AskThem key="ask" gap={b.key} onAsk={onAsk} />] }))} />
              : <div className="-ml-2 flex flex-col">{missing.map((b) => (
                <div key={b.key} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><Row label={b.label} n={b.people.length} share={b.people.length / mostMissing} on={on === `gap:${b.key}`} onClick={() => onPick(`gap:${b.key}`)} /></div>
                  <AskThem gap={b.key} onAsk={onAsk} />
                </div>
              ))}</div>}
        </Section>
      </div>
      <Section title="In and out by week" sub="The last 8 weeks, whatever stage they are at now">
        {figures ? <WeekTable weeks={weeks} onPick={onPick} /> : <WeekColumns weeks={weeks} onPick={onPick} on={on} />}
      </Section>
      <Section title="How warm-ups went" sub="Everyone sent one, whatever happened next">
        {tried === 0 ? <Quiet>No warm-up has been sent yet. Open Cooled off and tap Warm up to start</Quiet>
          : figures ? <Table head={['', 'Clients', 'Of those tried']} rows={WARM_KEYS.map((k) => ({ key: k.key, name: k.label, onOpen: () => onPick(`warm:${k.key}`), cells: [dash(warm[k.key].length), `${Math.round((warm[k.key].length / tried) * 100)}%`] }))} />
            : <div className="-mx-2 flex flex-col lg:max-w-[50%]">{WARM_KEYS.map((k) => <Row key={k.key} label={k.label} n={warm[k.key].length} share={warm[k.key].length / tried} on={on === `warm:${k.key}`} onClick={() => onPick(`warm:${k.key}`)} />)}</div>}
      </Section>
    </div>
  );
}
const AskThem = ({ gap, onAsk }: { gap: string; onAsk: (gap: string) => void }) =>
  <Button className={`${small} shrink-0 pointer-coarse:min-h-[44px]`} aria-label={`Ask them one at a time: ${gap}`} onClick={() => onAsk(gap)}>Ask them</Button>;
const Quiet = ({ children }: { children: ReactNode }) => <p className="m-0 text-[13px] text-[var(--ink-muted)]">{children}</p>;

function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div>
        <h3 className="m-0 text-[15px] font-semibold text-[var(--ink)]">{title}</h3>
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">{sub}</p>
      </div>
      {children}
    </section>
  );
}

/** A bar with its words over it: the whole row is the button, so a thumb cannot miss. */
function Row({ label, n, share, on, onClick }: { label: string; n: number; share: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} disabled={n === 0}
      className={`flex min-h-[46px] w-full flex-col justify-center gap-1.5 rounded px-2 py-1.5 text-left enabled:hover:bg-[var(--surface-2)] ${on ? 'bg-[var(--accent-soft)]' : ''}`}>
      <span className="flex w-full items-baseline gap-2 text-[14px] text-[var(--ink)]"><span className="min-w-0 flex-1 truncate">{label}</span><strong className="font-semibold tabular-nums">{grouped(n)}</strong></span>
      <span aria-hidden className="block h-2 w-full bg-[var(--viz-grid)]"><span className="block h-full bg-[var(--viz-in)]" style={{ width: n ? `${Math.max(1, share * 100)}%` : 0 }} /></span>
    </button>
  );
}

// came in goes up from the line, housed and closed go down from it, so the side says which it is as well as the colour
const FLOW_FILL: Record<Flow, string> = { came: 'var(--viz-in)', housed: 'var(--ink)', closed: 'var(--viz-edge)' };
const STRIPES = 'repeating-linear-gradient(135deg, var(--viz-edge) 0 2px, transparent 2px 6px)';
const UP = 96, DOWN = 72, ONE_GO = 22;

function WeekColumns({ weeks, onPick, on }: { weeks: Week[]; onPick: (pick: string) => void; on: string | null }) {
  const real = (w: Week, f: Flow) => w.who[f].length - w.bulk[f];
  const inMost = Math.max(1, ...weeks.map((w) => real(w, 'came'))), outMost = Math.max(1, ...weeks.map((w) => real(w, 'housed') + real(w, 'closed')));
  // one scale both ways, so a column down can be read against a column up
  const scale = Math.min((UP - 4) / inMost, (DOWN - 4) / outMost);
  const anyBulk = weeks.some((w) => w.bulk.came || w.bulk.closed);
  const words = (w: Week, f: Flow) => `${FLOWS.find((x) => x.key === f)!.label}, ${w.current ? 'this week' : `week of ${w.label}`}: ${w.who[f].length}${w.bulk[f] ? `, ${w.bulk[f]} of them in one go` : ''}`;
  const Part = ({ w, f }: { w: Week; f: Flow }) => {
    const n = real(w, f), pick = `${f}:${w.from}`;
    if (!w.who[f].length) return null;
    return (
      <button type="button" aria-label={words(w, f)} title={words(w, f)} aria-pressed={on === pick} onClick={() => onPick(pick)}
        className={`flex w-full flex-col items-center gap-0.5 rounded px-0.5 py-0.5 text-[12px] leading-none tabular-nums text-[var(--ink)] hover:bg-[var(--surface-2)] pointer-coarse:min-h-[44px] ${f === 'came' ? 'justify-end' : 'flex-col-reverse justify-end'} ${on === pick ? 'bg-[var(--accent-soft)]' : ''}`}>
        <span>{grouped(w.who[f].length)}</span>
        {w.bulk[f] > 0 && <span aria-hidden className="block w-full max-w-[34px] border border-[var(--viz-edge)]" style={{ height: ONE_GO, background: STRIPES }} />}
        {n > 0 && <span aria-hidden className="block w-full max-w-[34px]" style={{ height: Math.max(3, n * scale), background: FLOW_FILL[f] }} />}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[13px] text-[var(--ink-muted)]" aria-label="Key">
        {FLOWS.map((f) => <li key={f.key} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5" style={{ background: FLOW_FILL[f.key] }} />{f.label}{f.key === 'came' ? ' (up)' : ' (down)'}</li>)}
        {anyBulk && <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 border border-[var(--viz-edge)]" style={{ background: STRIPES }} />Striped: many in one go, not a real week</li>}
      </ul>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.map((w) => <div key={`up${w.from}`} className="flex flex-col justify-end px-[1px] sm:px-1" style={{ minHeight: UP + 18 }}><Part w={w} f="came" /></div>)}
        {weeks.map((w) => <div key={`on${w.from}`} className={`border-y border-[var(--viz-axis)] py-1 text-center text-[12px] leading-tight ${w.current ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`}>
          {w.current && <span className="hidden sm:inline">This week</span>}
          <span className={w.current ? 'sm:hidden' : ''}>{w.label.split(' ').map((x) => <span key={x} className="block sm:inline">{x} </span>)}</span>
        </div>)}
        {weeks.map((w) => <div key={`down${w.from}`} className="flex flex-col px-[1px] sm:px-1" style={{ minHeight: 24 }}><Part w={w} f="housed" /><Part w={w} f="closed" /></div>)}
      </div>
      {anyBulk && <Quiet>{bulkWords(weeks)}</Quiet>}
    </div>
  );
}

/** "Week of 30 Nov: 120 closed in one go" */
function bulkWords(weeks: Week[]): string {
  return weeks.flatMap((w) => (['came', 'closed'] as const).filter((f) => w.bulk[f]).map((f) => `${cap(w.current ? 'this week' : `week of ${w.label}`)}: ${grouped(w.bulk[f])} ${f === 'came' ? 'came in' : 'closed'} in one go`)).join('. ');
}

function WeekTable({ weeks, onPick }: { weeks: Week[]; onPick: (pick: string) => void }) {
  const cell = (w: Week, f: Flow) => (w.who[f].length
    ? <button key={f} type="button" onClick={() => onPick(`${f}:${w.from}`)} className="min-h-[36px] min-w-[36px] text-right text-[var(--link)] hover:underline pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]">{grouped(w.who[f].length)}</button> : dash(0));
  return (
    <>
      <Table head={['Week of', ...FLOWS.map((f) => f.label)]} rows={[...weeks].reverse().map((w) => ({ key: w.from, name: w.current ? `${w.label} (this week)` : w.label, cells: FLOWS.map((f) => cell(w, f.key)) }))} />
      {weeks.some((w) => w.bulk.came || w.bulk.closed) && <Quiet>{bulkWords(weeks)}</Quiet>}
    </>
  );
}
