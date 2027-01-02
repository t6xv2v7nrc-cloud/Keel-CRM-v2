// Data health (31 December 2026, his brief): everything wrong or missing in Keel, how bad it is, and putting it right here.
// The checks and the score are src/lib/dataHealth.ts: a count is the length of the list under it, never worked out twice.
// Keel suggests and a person presses: nothing on this page changes a record by itself.
//
// It opens on the one thing that costs the score most, in a box with the page's one filled button (1 January 2027). Going
// through them happens in the box, so nothing jumps; the other checks are rows under it.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, DoFirst, HeadingOnly, Icon, MAIN_BUTTON, PageHeader, PageSkeleton, PenRule, Ruled, WORD_LINK } from '../../components/ui';
import { foundWords, HEALTH_GROUPS, HEALTH_LEVELS } from '../../lib/dataHealth';
import type { HealthCheck, HealthGroup, HealthItem, HealthLevel, KeelFact } from '../../lib/dataHealth';
import { grouped } from '../../lib/format';
import { IS_KEEL_WORKING } from '../../lib/names';
import { Fix, ItemName } from './Fix';
import { groupWords, OneAtATime, small } from './styles';
import { Missing, Score } from './Top';
import { useHealth } from './useHealth';
import type { HealthData } from './useHealth';
import { Workload } from './Workload';

const PAGE = 10, FIRST_ROWS = 5;
const keyOf = (i: HealthItem) => `${i.entity}:${i.id}:${i.also?.[0] ?? ''}`;
const display = { fontFamily: 'var(--font-display)' };
const levelOf = (checks: HealthCheck[], key: string | null) => checks.find((k) => k.key === key)?.level;

export function DataHealthPage() {
  const { loading, unread, checks, score, facts, data } = useHealth();
  const [params, setParams] = useSearchParams();
  const group = HEALTH_GROUPS.find((g) => g === params.get('group')) ?? null;
  const open = params.get('check');
  const one = params.get('one') === '1';
  const set = (patch: Record<string, string | null>) => setParams((p) => { const n = new URLSearchParams(p); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } return n; }, { replace: true });

  // a line opened from a chart, or from a link here, is brought into view
  const [show, setShow] = useState(open);
  useEffect(() => {
    if (!show || loading) return;
    const t = window.setTimeout(() => { document.getElementById(`check-${show}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); setShow(null); }, 60);
    return () => window.clearTimeout(t);
  }, [show, loading]);

  // what costs the score most first, in the order it had on opening the page: a line never moves while you are working on it
  const [order, setOrder] = useState<Map<string, number> | null>(null);
  if (!loading && !unread && !order) setOrder(new Map([...checks].sort((a, b) => (score.cost.get(b.key) ?? 0) - (score.cost.get(a.key) ?? 0)).map((k, i) => [k.key, i])));

  // the levels somebody has opened; Costing you is always open, its first few lines on show
  const [levels, setLevels] = useState<ReadonlySet<HealthLevel | 'all'>>(new Set());
  const flip = (l: HealthLevel | 'all') => setLevels((was) => { const n = new Set(was); if (n.has(l)) n.delete(l); else n.add(l); return n; });
  const openCheck = (key: string) => {
    const l = levelOf(checks, key);
    setLevels((was) => new Set([...was, ...(l ? [l === 'costing' ? 'all' as const : l] : [])]));
    set({ check: key, group: null, one: null }); setShow(key);
  };
  // the check in the box stays there while it is being worked on, to the last one put right
  const [held, setHeld] = useState<string | null>(null);

  if (loading) return <PageSkeleton />;
  if (unread) return <HeadingOnly title="Data health" />; // no score from half the records
  const at = (k: HealthCheck) => order?.get(k.key) ?? 0;
  const shown = checks.filter((k) => !group || k.group === group).sort((a, b) => at(a) - at(b));
  const worst = HEALTH_LEVELS.map((l) => shown.find((k) => k.level === l.key && k.items.length)).find((k) => !!k);
  const first = shown.find((k) => k.key === held) ?? worst;
  const inBox = first && open === first.key ? first.key : null;
  if (held !== inBox) setHeld(inBox);
  const fine = shown.filter((k) => !k.items.length);
  const rows = (l: HealthLevel) => shown.filter((k) => k.level === l && k.key !== first?.key && (k.items.length > 0 || k.key === open));
  const row = (k: HealthCheck) => <Check key={k.key} check={k} h={data} open={open === k.key} one={open === k.key && one} onOpen={() => set({ check: open === k.key ? null : k.key, one: null })} onOne={(v) => set({ one: v ? '1' : null })} />;
  const costing = rows('costing');
  const all = levels.has('all') || !!group || costing.length <= FIRST_ROWS + 1 || costing.slice(FIRST_ROWS).some((k) => k.key === open);
  const toFix = (l: HealthLevel) => shown.reduce((s, k) => s + (k.level === l ? k.items.length : 0), 0);
  return (
    <div className="keel-wide flex flex-col gap-7">
      <PageHeader title="Data health" help="dataHealth" tip="dataHealth"
        sub={<><strong className="font-semibold text-[var(--text)]">{score.score} out of 100</strong>, {score.toFix ? `${grouped(score.toFix)} to fix` : 'nothing to fix'}</>} />
      <div className="keel-health">
        <div className="flex min-w-0 flex-col gap-4 [grid-area:first]">
          {group && (
            <p className="m-0 flex flex-wrap items-center gap-x-4 text-[15px] text-[var(--text)]"><span><strong className="font-semibold">{groupWords(group)}</strong> only</span>
              <button type="button" className={WORD_LINK} onClick={() => set({ group: null })}>Show everything</button></p>
          )}
          {first
            ? <First check={first} h={data} open={!!inBox} one={!!inBox && one} busyElsewhere={!inBox && !!open && one} onOpen={(v, o) => set({ check: v ? first.key : null, one: o ? '1' : null })} />
            : <DoFirst plain title="Nothing to fix">Every check{group ? ' here' : ''} is fine.</DoFirst>}
        </div>

        <div className="flex min-w-0 flex-col gap-8 [grid-area:lists]">
          {costing.length > 0 && (
            <Ruled title={<>Costing you <span className="whitespace-nowrap text-[14.5px] font-normal text-[var(--quiet)]" style={{ fontFamily: 'var(--font-body)' }}>{grouped(toFix('costing'))} to fix</span></>}
              side={<span className="text-[14.5px] text-[var(--quiet)]">{HEALTH_LEVELS[0].words}</span>}>
              {(all ? costing : costing.slice(0, FIRST_ROWS)).map(row)}
              {costing.length > FIRST_ROWS + 1 && !group && (
                <button type="button" aria-expanded={all} className={`${WORD_LINK} self-start`} onClick={() => flip('all')}>{all ? 'Show fewer' : `Show the other ${costing.length - FIRST_ROWS} checks`}<Icon name="chevronDown" size={17} className={all ? 'rotate-180' : ''} /></button>
              )}
            </Ruled>
          )}
          {HEALTH_LEVELS.slice(1).some((l) => rows(l.key).length > 0) && (
            <div>
              <PenRule />
              {HEALTH_LEVELS.slice(1).map((l) => {
                const mine = rows(l.key), isOpen = !!group || levels.has(l.key) || mine.some((k) => k.key === open);
                return mine.length > 0 && (
                  <section key={l.key} className="border-b border-[var(--line)]">
                    <h2 className="m-0" style={{ fontFamily: 'var(--font-body)' }}>
                      <Row n={mine.reduce((s, k) => s + k.items.length, 0)} title={l.label} why={`${mine.length} ${mine.length === 1 ? 'check' : 'checks'}. ${l.words}`} open={isOpen} onClick={() => flip(l.key)} /></h2>
                    {isOpen && <div className="border-t border-[var(--line)] sm:pl-12 [&>:last-child]:border-b-0">{mine.map(row)}</div>}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-8 [grid-area:side]">
          <Score score={score} checks={checks} group={group} onGroup={(g) => set({ group: g, check: null, one: null })} onCheck={openCheck} />
          <Missing checks={checks} onCheck={openCheck} />
        </div>

        <div className="grid min-w-0 gap-x-10 gap-y-8 [grid-area:below] md:grid-cols-2">
          {(!group || group === 'Keel itself') ? <Working facts={facts} fine={fine} /> : <section><Fine checks={fine} /></section>}
          {!group && <Workload />}
        </div>
      </div>
    </div>
  );
}

/** The check that costs the score most, in the box: go through them one by one there, or see them all. */
function First({ check, h, open, one, busyElsewhere, onOpen }: { check: HealthCheck; h: HealthData; open: boolean; one: boolean; busyElsewhere: boolean; onOpen: (open: boolean, one: boolean) => void }) {
  const n = check.items.length;
  const many = n > 1;
  return (
    <div id={`check-${check.key}`} className="scroll-mt-[var(--land)]">
      <DoFirst label="Fix this first" title={foundWords(check)}
        actions={!open && <>
          <button type="button" onClick={() => onOpen(true, many)} className={busyElsewhere ? WORD_LINK : MAIN_BUTTON}>{many ? 'Fix them one by one' : 'Fix it'}</button>
          {many && <button type="button" onClick={() => onOpen(true, false)} className={WORD_LINK}>See all {grouped(n)}<Icon name="chevronRight" size={17} /></button>}
        </>}>
        {!open ? check.why : one
          ? <OneByOne check={check} h={h} onClose={() => onOpen(true, false)} />
          : <><div className="-mt-1 mb-1 flex flex-wrap items-center justify-between gap-x-5"><span>{check.why}</span><button type="button" className={WORD_LINK} onClick={() => onOpen(false, false)}>Close<Icon name="chevronDown" size={17} className="rotate-180" /></button></div>
            <All check={check} h={h} onOne={() => onOpen(true, true)} /></>}
      </DoFirst>
    </div>
  );
}

/** A line that opens: how many, what, and why it matters. The same shape as a card that folds. */
function Row({ n, title, why, open, onClick }: { n: number; title: string; why: string; open: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-expanded={open} onClick={onClick} className="flex min-h-[58px] w-full items-center gap-1.5 py-2.5 text-left text-[var(--text)] hover:bg-[var(--soft)]">
      <strong className="w-[42px] shrink-0 text-[20px] font-bold leading-none tabular-nums" style={display}>{grouped(n)}</strong>
      <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold leading-snug">{title}</span><span className="block text-[14px] font-normal leading-snug text-[var(--quiet)]">{why}</span></span>
      <Icon name="chevronDown" size={19} strokeWidth={2.1} className={`mr-0.5 shrink-0 text-[var(--action)] transition-transform ${open ? 'rotate-180' : '-rotate-90'}`} />
    </button>
  );
}

/** One line: what it is, how many, and opened, who or what it is about with the fix beside each. */
function Check({ check, h, open, one, onOpen, onOne }: { check: HealthCheck; h: HealthData; open: boolean; one: boolean; onOpen: () => void; onOne: (v: boolean) => void }) {
  return (
    <div id={`check-${check.key}`} className="scroll-mt-[var(--land)] border-b border-[var(--line)]">
      <Row n={check.items.length} title={check.label} why={check.why} open={open} onClick={onOpen} />
      {open && <div className="pb-4 sm:pl-12">{one ? <OneByOne check={check} h={h} onClose={() => onOne(false)} /> : <All check={check} h={h} onOne={() => onOne(true)} />}</div>}
    </div>
  );
}

function All({ check, h, onOne }: { check: HealthCheck; h: HealthData; onOne: () => void }) {
  const [limit, setLimit] = useState(PAGE);
  const left = check.items.length - limit;
  if (!check.items.length) return <PutRight>Every one is put right</PutRight>;
  return (
    <div className="flex flex-col text-[15px]">
      {(check.items.length > 1 || check.href) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-1">
          {check.items.length > 1 && <Button type="button" className={small} onClick={onOne}>Fix them one by one</Button>}
          {check.href && <Link to={check.href} className={`${WORD_LINK} text-[14px]`}>See the whole list<Icon name="arrowRight" size={16} /></Link>}
        </div>
      )}
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {check.items.slice(0, limit).map((i) => (
          <li key={keyOf(i)} className="grid gap-x-6 gap-y-2 py-3.5 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)]">
            <Who item={i} h={h} />
            <div className="flex min-w-0 flex-col gap-2"><Fix check={check} item={i} h={h} /></div>
          </li>
        ))}
      </ul>
      {left > 0 && <div className="flex flex-wrap items-center gap-x-3 border-t border-[var(--line)] pt-2"><button type="button" className={`${WORD_LINK} text-[14px]`} onClick={() => setLimit((v) => v + PAGE)}>Show {Math.min(PAGE, left)} more<Icon name="chevronDown" size={16} /></button><span className="text-[14px] text-[var(--quiet)]">{grouped(left)} not shown yet</span></div>}
    </div>
  );
}

const Who = ({ item, h }: { item: HealthItem; h: HealthData }) => (
  <div className="min-w-0 text-[15px]"><ItemName item={item} h={h} /><span className="block break-words text-[14px] text-[var(--quiet)]">{item.detail}</span></div>
);
const PutRight = ({ children }: { children: ReactNode }) => <p className="m-0 flex items-center gap-2 text-[15px] text-[var(--text)]"><Icon name="check" size={18} className="text-[var(--good)]" />{children}</p>;

/** Through the list one at a time. The order is the one it had at the start, so putting one right does not shuffle the rest;
 *  one that is right now says so, and Next moves on. */
function OneByOne({ check, h, onClose }: { check: HealthCheck; h: HealthData; onClose: () => void }) {
  const [list] = useState(() => check.items);
  const [at, setAt] = useState(0);
  const live = useMemo(() => new Map(check.items.map((i) => [keyOf(i), i])), [check.items]);
  const top = useRef<HTMLDivElement>(null);
  const go = (to: number) => { setAt(to); top.current?.scrollIntoView({ block: 'nearest' }); };
  const was = list[at];
  const now = was ? live.get(keyOf(was)) : undefined;
  const fixed = list.filter((i) => !live.has(keyOf(i))).length;
  const done = !was;
  return (
    <div ref={top} className="flex scroll-mt-[var(--land)] flex-col gap-4 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <span role="status" className="text-[15px] font-semibold tabular-nums text-[var(--text)]">{done ? `All ${grouped(list.length)} looked at` : `${grouped(at + 1)} of ${grouped(list.length)}`}{fixed > 0 && <span className="font-normal text-[var(--quiet)]">, {grouped(fixed)} put right</span>}</span>
        <button type="button" className={`${WORD_LINK} text-[14px]`} onClick={onClose}>Back to the list</button>
      </div>
      <div aria-hidden className="h-2 w-full border border-[var(--chart-edge)]"><div className="h-full bg-[var(--chart)] transition-[width] duration-200" style={{ width: `${(Math.min(at, list.length) / list.length) * 100}%` }} /></div>
      {was && (
        <div key={at} className="flex flex-col gap-3">
          <Who item={now ?? was} h={h} />
          {now ? <OneAtATime.Provider value><Fix check={check} item={now} h={h} open /></OneAtATime.Provider> : <PutRight>Put right</PutRight>}
        </div>
      )}
      {done && (live.size ? <p className="m-0 text-[15px] text-[var(--text)]">{grouped(live.size)} still to put right.</p> : <PutRight>Every one is put right</PutRight>)}
      <div className="flex gap-2">
        {at > 0 && <Button type="button" onClick={() => go(at - 1)}>Back</Button>}
        {was && <Button type="button" variant={now ? 'secondary' : 'primary'} onClick={() => go(at + 1)}>{now ? 'Skip' : 'Next'}</Button>}
        {done && live.size > 0 && <Button type="button" variant="primary" onClick={onClose}>See what is left</Button>}
      </div>
    </div>
  );
}

const TO_FIX: Partial<Record<KeelFact['key'], { to: string; words: string }>> = { lha: { to: '/settings?tab=team#lha', words: 'Load the rates' } };

/** What Keel runs on, always in view: the rates, the website and the automatic checks, then the checks that found nothing. */
function Working({ facts, fine }: { facts: KeelFact[]; fine: HealthCheck[] }) {
  return (
    <section className="min-w-0">
      <h2 className="m-0 pb-1 text-[20px] font-semibold leading-tight text-[var(--text)]">{IS_KEEL_WORKING}</h2>
      <dl className="m-0">
        {facts.map((f) => {
          const fix = f.wrong ? TO_FIX[f.key] : undefined;
          return (
            <div key={f.key} className="border-b border-[var(--line)] py-3">
              <dt className="text-[16px] font-semibold text-[var(--text)]">{f.label}</dt>
              <dd className="m-0 text-[14.5px] leading-snug text-[var(--quiet)]">{f.words}
                {f.wrong && <span className="mt-1 flex items-start gap-1.5 font-semibold text-[var(--text)]"><Icon name="alert" size={16} className="mt-0.5 shrink-0 text-[var(--late)]" />{f.wrong}</span>}
                {fix && <Link to={fix.to} className={WORD_LINK}>{fix.words}<Icon name="arrowRight" size={17} /></Link>}</dd>
            </div>
          );
        })}
      </dl>
      <Fine checks={fine} />
    </section>
  );
}

function Fine({ checks }: { checks: HealthCheck[] }) {
  const [open, setOpen] = useState(false);
  if (!checks.length) return null;
  const by = HEALTH_GROUPS.map((g): [HealthGroup, string[]] => [g, checks.filter((k) => k.group === g).map((k) => k.label.charAt(0).toLowerCase() + k.label.slice(1))]).filter(([, l]) => l.length);
  return (
    <div className="border-b border-[var(--line)] text-[14.5px] text-[var(--quiet)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-[58px] w-full items-center gap-2 py-2.5 text-left hover:bg-[var(--soft)]">
        <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold leading-snug text-[var(--text)]">Everything else</span>
          <span><span className="font-semibold text-[var(--good)]">All fine.</span> {checks.length} {checks.length === 1 ? 'check' : 'checks'} found nothing wrong</span></span>
        <Icon name="chevronDown" size={19} strokeWidth={2.1} className={`mr-0.5 shrink-0 text-[var(--action)] transition-transform ${open ? 'rotate-180' : '-rotate-90'}`} />
      </button>
      {open && <ul className="m-0 flex list-none flex-col gap-1 p-0 pb-4">{by.map(([g, l]) => <li key={g}><span className="font-semibold text-[var(--text)]">{groupWords(g)}:</span> {l.join(', ')}</li>)}</ul>}
    </div>
  );
}
