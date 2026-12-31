// Data health (31 December 2026, his brief): everything wrong or missing in Keel, how bad it is, and putting it right here.
// The checks and the score are src/lib/dataHealth.ts: a count is the length of the list under it, never worked out twice.
// Keel suggests and a person presses: nothing on this page changes a record by itself.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, Icon, PageHeader, PageSkeleton } from '../../components/ui';
import { HEALTH_GROUPS, HEALTH_LEVELS } from '../../lib/dataHealth';
import type { HealthCheck, HealthGroup, HealthItem, KeelFact } from '../../lib/dataHealth';
import { grouped } from '../../lib/format';
import { Fix, ItemName } from './Fix';
import { small } from './styles';
import { Top } from './Top';
import { useHealth } from './useHealth';
import type { HealthData } from './useHealth';
import { Workload } from './Workload';

const PAGE = 10;
const keyOf = (i: HealthItem) => `${i.entity}:${i.id}:${i.also?.[0] ?? ''}`;

export function DataHealthPage() {
  const { loading, checks, score, facts, data } = useHealth();
  const [params, setParams] = useSearchParams();
  const group = HEALTH_GROUPS.find((g) => g === params.get('group')) ?? null;
  const open = params.get('check');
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
  if (!loading && !order) setOrder(new Map([...checks].sort((a, b) => (score.cost.get(b.key) ?? 0) - (score.cost.get(a.key) ?? 0)).map((k, i) => [k.key, i])));

  if (loading) return <PageSkeleton />;
  const at = (k: HealthCheck) => order?.get(k.key) ?? 0;
  const shown = checks.filter((k) => !group || k.group === group).sort((a, b) => at(a) - at(b));
  const fine = shown.filter((k) => !k.items.length);
  return (
    <div className="keel-flat mx-auto flex max-w-[1100px] flex-col gap-6 p-4 pb-24 sm:p-6">
      <PageHeader icon="check" title="Data health" help="dataHealth" />
      <Top score={score} checks={checks} group={group} onGroup={(g) => set({ group: g, check: null, one: null })} onCheck={(key) => { set({ check: key, group: null, one: null }); setShow(key); }} />
      {group && (
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-[var(--ink)]">Showing {group} only.
          <Button type="button" className={small} onClick={() => set({ group: null })}>Show everything</Button></p>
      )}
      {HEALTH_LEVELS.map((l) => {
        const mine = shown.filter((k) => k.level === l.key && k.items.length);
        const n = mine.reduce((s, k) => s + k.items.length, 0);
        return mine.length > 0 && (
          <section key={l.key} className="flex flex-col gap-2">
            <h2 className="m-0 flex flex-wrap items-baseline gap-x-2 px-1 text-[17px] font-semibold text-[var(--ink)]">{l.label}
              <span className="text-[14px] font-normal tabular-nums text-[var(--ink-muted)]">{grouped(n)}. {l.words}</span></h2>
            <Card>
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {mine.map((k) => <Check key={k.key} check={k} h={data} open={open === k.key} one={open === k.key && params.get('one') === '1'} onOpen={() => set({ check: open === k.key ? null : k.key, one: null })} onOne={(v) => set({ one: v ? '1' : null })} />)}
              </ul>
            </Card>
          </section>
        );
      })}
      {!shown.some((k) => k.items.length) && <p className="m-0 px-1 text-[15px] text-[var(--ink)]">Nothing to fix{group ? ` in ${group}` : ''}.</p>}
      {(!group || group === 'Keel itself') && <KeelItself facts={facts} />}
      {fine.length > 0 && <Fine checks={fine} />}
      {!group && <Workload />}
    </div>
  );
}

/** One line: what it is, how many, and opened, who or what it is about with the fix beside each. */
function Check({ check, h, open, one, onOpen, onOne }: { check: HealthCheck; h: HealthData; open: boolean; one: boolean; onOpen: () => void; onOne: (v: boolean) => void }) {
  const n = check.items.length;
  return (
    <li id={`check-${check.key}`} className="scroll-mt-[var(--land)]">
      <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-[60px] w-full items-center gap-4 px-4 py-3 text-left text-[var(--ink)] hover:bg-[var(--surface-2)] sm:px-5">
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{check.label}</span><span className="block text-[13px] text-[var(--ink-muted)]">{check.why}</span></span>
        <strong className="shrink-0 text-[18px] font-semibold tabular-nums">{grouped(n)}</strong>
        <Icon name="chevronDown" size={18} className={`shrink-0 text-[var(--ink-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (one ? <OneByOne check={check} h={h} onClose={() => onOne(false)} /> : <All check={check} h={h} onOne={() => onOne(true)} />)}
    </li>
  );
}

function All({ check, h, onOne }: { check: HealthCheck; h: HealthData; onOne: () => void }) {
  const [limit, setLimit] = useState(PAGE);
  const left = check.items.length - limit;
  return (
    <div className="flex flex-col border-t border-[var(--line)]">
      {(check.items.length > 1 || check.href) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 sm:px-5">
          {check.items.length > 1 && <Button type="button" variant="primary" className={small} onClick={onOne}>Fix these one by one</Button>}
          {check.href && <Link to={check.href} className="text-[13px] font-medium text-[var(--link)] underline-offset-2 hover:underline">See the whole list</Link>}
        </div>
      )}
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {check.items.slice(0, limit).map((i) => (
          <li key={keyOf(i)} className="grid gap-x-6 gap-y-2 px-4 py-3.5 sm:px-5 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)]">
            <Who item={i} h={h} />
            <div className="flex min-w-0 flex-col gap-2"><Fix check={check} item={i} h={h} /></div>
          </li>
        ))}
      </ul>
      {left > 0 && <div className="border-t border-[var(--line)] px-4 py-3 sm:px-5"><Button type="button" className={small} onClick={() => setLimit((v) => v + PAGE)}>Show {Math.min(PAGE, left)} more</Button><span className="pl-3 text-[13px] text-[var(--ink-muted)]">{grouped(left)} not shown yet</span></div>}
    </div>
  );
}

const Who = ({ item, h }: { item: HealthItem; h: HealthData }) => (
  <div className="min-w-0 text-[15px]"><ItemName item={item} h={h} /><span className="block break-words text-[13px] text-[var(--ink-muted)]">{item.detail}</span></div>
);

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
    <div ref={top} className="flex scroll-mt-[var(--land)] flex-col gap-4 border-t border-[var(--line)] px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span role="status" className="flex-1 text-[14px] font-medium tabular-nums text-[var(--ink)]">{done ? `All ${grouped(list.length)} looked at` : `${grouped(at + 1)} of ${grouped(list.length)}`}{fixed > 0 && <span className="font-normal text-[var(--ink-muted)]">, {grouped(fixed)} put right</span>}</span>
        <Button type="button" className={small} onClick={onClose}>Back to the list</Button>
      </div>
      <div aria-hidden className="h-1 w-full rounded bg-[var(--viz-grid)]"><div className="h-full rounded bg-[var(--accent)] transition-[width] duration-200" style={{ width: `${(Math.min(at, list.length) / list.length) * 100}%` }} /></div>
      {was && (
        <div key={at} className="flex flex-col gap-3">
          <Who item={now ?? was} h={h} />
          {now ? <Fix check={check} item={now} h={h} open /> : <p className="m-0 flex items-center gap-2 text-[15px] text-[var(--ink)]"><Icon name="check" size={18} className="text-[var(--accent)]" />Put right</p>}
        </div>
      )}
      {done && <p className="m-0 text-[15px] text-[var(--ink)]">{live.size ? `${grouped(live.size)} still to put right.` : 'Every one is put right.'}</p>}
      <div className="flex gap-2">
        {at > 0 && <Button type="button" onClick={() => go(at - 1)}>Back</Button>}
        {was && <Button type="button" variant={now ? 'secondary' : 'primary'} onClick={() => go(at + 1)}>{now ? 'Skip' : 'Next'}</Button>}
        {done && live.size > 0 && <Button type="button" variant="primary" onClick={onClose}>See what is left</Button>}
      </div>
    </div>
  );
}

/** What Keel runs on, always in view: the rates, the website and the automatic checks. */
function KeelItself({ facts }: { facts: KeelFact[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 px-1 text-[17px] font-semibold text-[var(--ink)]">Keel itself</h2>
      <Card>
        <dl className="m-0 flex flex-col divide-y divide-[var(--line)]">
          {facts.map((f) => (
            <div key={f.key} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-3 sm:px-5">
              <dt className="w-[190px] text-[14px] text-[var(--ink-muted)]">{f.label}</dt>
              <dd className="m-0 min-w-0 flex-1 basis-[220px] text-[15px] text-[var(--ink)]">{f.words}
                {f.wrong && <span className="mt-0.5 flex items-start gap-1.5 text-[14px] font-medium"><Icon name="alert" size={16} className="mt-0.5 shrink-0 text-[var(--gold)]" />{f.wrong}</span>}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </section>
  );
}

function Fine({ checks }: { checks: HealthCheck[] }) {
  const [open, setOpen] = useState(false);
  const by = HEALTH_GROUPS.map((g): [HealthGroup, string[]] => [g, checks.filter((k) => k.group === g).map((k) => k.label.charAt(0).toLowerCase() + k.label.slice(1))]).filter(([, l]) => l.length);
  return (
    <section className="flex flex-col gap-2 px-1 text-[14px] text-[var(--ink-muted)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-[44px] items-center gap-2 self-start text-left hover:text-[var(--ink)]">
        <Icon name="check" size={16} className="text-[var(--accent)]" />{checks.length} {checks.length === 1 ? 'check' : 'checks'} found nothing wrong
        <Icon name="chevronDown" size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <ul className="m-0 flex list-none flex-col gap-1 p-0">{by.map(([g, l]) => <li key={g}><span className="font-medium text-[var(--ink)]">{g}:</span> {l.join(', ')}</li>)}</ul>}
    </section>
  );
}
