import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Card, CardHeader } from '../../components/ui';
import { money, moneyShort } from '../../lib/format';
import { keelByMonth, moneyStages, owedByPayer, splitSince } from '../../lib/financeCharts';
import type { MonthColumn, MoneyStage, PayerOwed, SplitChart, SplitPart } from '../../lib/financeCharts';
import type { Potential } from '../../lib/money';
import type { Receivable } from '../../lib/types';
import { useKeelParts } from './Money';

// The pictures on Finances. Colours are the --viz-* tokens (tokens.css), each set checked with the dataviz validator
// in light and dark. Every value is also in the Figures view (tables), so nothing hangs on hover or on colour alone.

const SERIES: Record<'cameIn' | 'late' | 'due', { colour: string; label: string }> = {
  cameIn: { colour: 'var(--viz-in)', label: 'Came in' },
  late: { colour: 'var(--viz-late)', label: 'Late' },
  due: { colour: 'var(--viz-due)', label: 'Due, not late yet' },
};
const STAGE_COLOUR = ['var(--viz-step-1)', 'var(--viz-step-2)', 'var(--viz-step-3)', 'var(--viz-step-4)'];

/** "At a glance": Keel's money by month, the road from a viewing to money in, who owes Keel, and who gets what. */
export function FinanceCharts({ receivables, pots }: { receivables: Receivable[]; pots: Potential[] }) {
  const { partOf } = useKeelParts();
  const [figures, setFigures] = useState(false);
  const month = useMemo(() => keelByMonth(receivables, partOf), [receivables, partOf]);
  const stages = useMemo(() => moneyStages(receivables, pots, partOf), [receivables, pots, partOf]);
  const payers = useMemo(() => owedByPayer(receivables), [receivables]);
  const split = useMemo(() => splitSince(receivables, partOf), [receivables, partOf]);
  const cameInYear = stages.find((s) => s.key === 'came_in')?.amount ?? 0;
  return (
    <Card fold="finances.v2.charts">
      <CardHeader icon="trend" title="At a glance" help="financeCharts" sub={`Keel's part · ${money(cameInYear)} in since 6 April`}>
        <div role="group" aria-label="Show as" className="flex rounded-md border border-[var(--line-strong)] bg-[var(--surface-2)] p-0.5">
          {([[false, 'Charts'], [true, 'Figures']] as const).map(([v, label]) => (
            <button key={label} type="button" aria-pressed={figures === v} onClick={() => setFigures(v)}
              className={`rounded px-3 py-1 text-[13px] font-medium ${figures === v ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>{label}</button>
          ))}
        </div>
      </CardHeader>
      <div className="flex flex-col gap-7 p-4 sm:p-5">
        <Section title="Keel's money by month" sub="Paid by the month it came in; owed by the month it falls due">
          {figures ? <MonthTable months={month.months} /> : <MonthColumns months={month.months} />}
          {(month.lateBefore > 0 || month.undated > 0) && (
            <p className="m-0 mt-2 text-[12px] text-[var(--ink-muted)]">
              {[month.lateBefore > 0 ? `${money(month.lateBefore)} late from before ${month.months[0].label}` : null,
                month.undated > 0 ? `${money(month.undated)} owed with no due date yet (after the first month's rent)` : null].filter(Boolean).join(' · ')}
            </p>
          )}
        </Section>
        <div className="grid gap-7 lg:grid-cols-2 lg:gap-8">
          <Section title="From a viewing to money in" sub="Fees at a viewing or offer, if they come good">
            {figures ? <StageTable stages={stages} /> : <StageBars stages={stages} />}
          </Section>
          <Section title="Who owes Keel" sub="Signed up, not paid yet, in full">
            {payers.length === 0 ? <Quiet>Nobody owes Keel anything right now.</Quiet>
              : figures ? <PayerTable payers={payers} /> : <PayerBars payers={payers} />}
          </Section>
        </div>
        <Section title="Who gets what since 6 April" sub="Everything signed up this tax year, paid or not">
          {split.parts.length === 0 ? <Quiet>Nothing signed up since 6 April yet.</Quiet>
            : figures ? <SplitTable split={split} /> : <SplitBar split={split} />}
        </Section>
      </div>
    </Card>
  );
}

function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div>
        <h4 className="m-0 text-[14px] font-semibold text-[var(--ink)]">{title}</h4>
        <p className="m-0 text-[12px] text-[var(--ink-muted)]">{sub}</p>
      </div>
      {children}
    </section>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="m-0 text-[13px] text-[var(--ink-muted)]">{children}</p>;

// ── Hover and focus: one tooltip per chart ──────────────────────────

type TipRow = { colour: string; label: string; value: string };
type TipState = { x: number; y: number; title: string; rows: TipRow[] } | null;

function useTip() {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TipState>(null);
  const show = (el: Element | null, title: string, rows: TipRow[]) => {
    const b = box.current?.getBoundingClientRect();
    const r = el?.getBoundingClientRect();
    if (!b || !r) return;
    setTip({ x: r.left + r.width / 2 - b.left, y: r.top - b.top, title, rows });
  };
  const hide = () => setTip(null);
  const width = box.current?.clientWidth ?? 0;
  const view = tip ? (
    // the same words are on each mark's label for screen readers; hover, tap and keyboard focus all show this
    <div aria-hidden className="pointer-events-none absolute z-10 w-max max-w-[220px] -translate-x-1/2 -translate-y-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 shadow-[var(--shadow-pop)]"
      style={{ left: Math.min(Math.max(tip.x, 100), Math.max(100, width - 100)), top: tip.y - 8 }}>
      <div className="mb-1 text-[12px] text-[var(--ink-muted)]">{tip.title}</div>
      {tip.rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-[13px]">
          <span aria-hidden className="h-[2px] w-3 shrink-0 rounded-full" style={{ background: r.colour }} />
          <strong className="font-semibold tabular-nums text-[var(--ink)]">{r.value}</strong>
          <span className="text-[var(--ink-muted)]">{r.label}</span>
        </div>
      ))}
    </div>
  ) : null;
  return { box, show, hide, view };
}

function Key({ items }: { items: Array<{ colour: string; label: string }> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-muted)]">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.colour }} />{i.label}
        </span>
      ))}
    </div>
  );
}

// ── Keel's money by month ───────────────────────────────────────────

const PLOT = 132;

function MonthColumns({ months }: { months: MonthColumn[] }) {
  const t = useTip();
  const max = Math.max(1, ...months.map((m) => m.cameIn + m.late + m.due));
  const empty = months.every((m) => m.cameIn + m.late + m.due === 0);
  const present = (['cameIn', 'late', 'due'] as const).filter((k) => months.some((m) => m[k] > 0));
  return (
    <div className="flex flex-col gap-2">
      {!empty && <Key items={present.map((k) => SERIES[k])} />}
      <div ref={t.box} className="relative">
        {/* the baseline, under every column */}
        <div aria-hidden className="absolute inset-x-0 h-px bg-[var(--viz-axis)]" style={{ top: 18 + PLOT }} />
        <div className="flex items-stretch justify-between gap-0.5 sm:gap-2">
          {months.map((m) => {
            const total = m.cameIn + m.late + m.due;
            const rows = ([
              m.cameIn ? { ...SERIES.cameIn, value: money(m.cameIn) } : null,
              m.late ? { ...SERIES.late, value: money(m.late) } : null,
              m.due ? { ...SERIES.due, value: money(m.due) } : null,
            ] as Array<TipRow | null>).filter((x): x is TipRow => x !== null);
            const words = `${m.label}${m.current ? ' (this month)' : ''}: ${rows.length ? rows.map((r) => `${r.value} ${r.label.toLowerCase()}`).join(', ') : 'nothing'}`;
            const showTip = (e?: { currentTarget: Element }) => t.show(e?.currentTarget.querySelector('[data-top]') ?? null,
              `${m.label}${m.current ? ', this month' : m.future ? ', to come' : ''}`, rows.length ? rows : [{ colour: 'var(--viz-axis)', label: 'Nothing', value: '£0' }]);
            return (
              <button key={m.month} type="button" aria-label={words}
                onPointerEnter={showTip} onFocus={showTip} onClick={showTip} onPointerLeave={t.hide} onBlur={t.hide}
                className="flex min-w-0 flex-1 flex-col items-center rounded-md outline-offset-2 hover:bg-[var(--surface-2)] focus-visible:bg-[var(--surface-2)]">
                <span className="flex w-full flex-col items-center justify-end" style={{ height: PLOT + 18 }}>
                  {/* the month's total rides on top of its column */}
                  <span data-top className="mb-1 whitespace-nowrap text-[10px] leading-none tabular-nums text-[var(--ink-muted)] sm:text-[11px]">{total ? moneyShort(total) : ''}</span>
                  <span data-bar className="flex w-full max-w-[24px] flex-col gap-[2px]" style={{ height: total ? Math.max(3, (total / max) * PLOT) : 0 }}>
                    {m.due > 0 && <span className="min-h-[2px] first:rounded-t-[4px]" style={{ flexGrow: m.due, background: SERIES.due.colour }} />}
                    {m.late > 0 && <span className="min-h-[2px] first:rounded-t-[4px]" style={{ flexGrow: m.late, background: SERIES.late.colour }} />}
                    {m.cameIn > 0 && <span className="min-h-[2px] first:rounded-t-[4px]" style={{ flexGrow: m.cameIn, background: SERIES.cameIn.colour }} />}
                  </span>
                </span>
                <span className={`mt-1.5 text-[11px] ${m.current ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`}>{m.label}</span>
                <span aria-hidden className={`mt-0.5 h-1 w-1 rounded-full ${m.current ? 'bg-[var(--ink)]' : 'bg-transparent'}`} />
              </button>
            );
          })}
        </div>
        {t.view}
      </div>
      {empty && <Quiet>Nothing paid or due in these months yet.</Quiet>}
    </div>
  );
}

function MonthTable({ months }: { months: MonthColumn[] }) {
  return (
    <FigureTable head={['Month', 'Came in', 'Late', 'Due']}
      rows={months.map((m) => [`${m.label}${m.current ? ' (now)' : ''}`, m.cameIn ? money(m.cameIn) : '·', m.late ? money(m.late) : '·', m.due ? money(m.due) : '·'])} />
  );
}

// ── From a viewing to money in ──────────────────────────────────────

const stageCount = (s: MoneyStage) => {
  const what = s.key === 'viewing' || (s.key === 'offer') ? (s.count === 1 ? 'client' : 'clients') : (s.count === 1 ? 'item' : 'items');
  return `${s.count} ${what}${s.unknown ? `, ${s.unknown} not priced` : ''}`;
};

function StageBars({ stages }: { stages: MoneyStage[] }) {
  const t = useTip();
  const max = Math.max(1, ...stages.map((s) => s.amount));
  return (
    <div ref={t.box} className="relative flex flex-col gap-3">
      {stages.map((s, i) => {
        const show = (e?: { currentTarget: Element }) => t.show(e?.currentTarget.querySelector('[data-bar]') ?? null, s.label,
          [{ colour: STAGE_COLOUR[i], label: stageCount(s), value: money(s.amount) }]);
        return (
          <button key={s.key} type="button" aria-label={`${s.label}: ${money(s.amount)}, ${stageCount(s)}`}
            onPointerEnter={show} onFocus={show} onClick={show} onPointerLeave={t.hide} onBlur={t.hide}
            className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] items-center gap-3 rounded-md py-0.5 text-left outline-offset-2 hover:bg-[var(--surface-2)] focus-visible:bg-[var(--surface-2)]">
            <span className="min-w-0">
              <span className="block truncate text-[13px] text-[var(--ink)]">{s.label}</span>
              <span className="block truncate text-[11px] text-[var(--ink-muted)]">{stageCount(s)}</span>
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <span data-bar className="h-[14px] shrink-0 rounded-r-[4px]" style={{ width: `${s.amount ? Math.max(1.5, (s.amount / max) * 72) : 0}%`, background: STAGE_COLOUR[i] }} />
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[var(--ink)]">{money(s.amount)}</span>
            </span>
          </button>
        );
      })}
      {t.view}
    </div>
  );
}

function StageTable({ stages }: { stages: MoneyStage[] }) {
  return <FigureTable head={['Stage', 'How many', "Keel's part"]} rows={stages.map((s) => [s.label, stageCount(s), money(s.amount)])} />;
}

// ── Who owes Keel ───────────────────────────────────────────────────

function PayerBars({ payers }: { payers: PayerOwed[] }) {
  const t = useTip();
  const max = Math.max(1, ...payers.map((p) => p.total));
  const anyLate = payers.some((p) => p.late > 0);
  const onTimeLabel = 'Not late yet';
  return (
    <div className="flex flex-col gap-3">
      {anyLate && <Key items={[{ colour: SERIES.late.colour, label: 'Late' }, { colour: SERIES.due.colour, label: onTimeLabel }]} />}
      <div ref={t.box} className="relative flex flex-col gap-3">
        {payers.map((p) => {
          const rows = ([
            p.late ? { colour: SERIES.late.colour, label: 'late', value: money(p.late) } : null,
            p.onTime ? { colour: SERIES.due.colour, label: onTimeLabel.toLowerCase(), value: money(p.onTime) } : null,
          ] as Array<TipRow | null>).filter((x): x is TipRow => x !== null);
          const show = (e?: { currentTarget: Element }) => t.show(e?.currentTarget.querySelector('[data-bar]') ?? null, p.payer, rows);
          const width = (p.total / max) * 72;
          return (
            <button key={p.payer} type="button" aria-label={`${p.payer}: ${money(p.total)} owed${p.late ? `, ${money(p.late)} of it late` : ''}`}
              onPointerEnter={show} onFocus={show} onClick={show} onPointerLeave={t.hide} onBlur={t.hide}
              className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] items-center gap-3 rounded-md py-0.5 text-left outline-offset-2 hover:bg-[var(--surface-2)] focus-visible:bg-[var(--surface-2)]">
              <span className="min-w-0">
                <span className="block truncate text-[13px] text-[var(--ink)]" title={p.payer}>{p.payer}</span>
                <span className="block truncate text-[11px] text-[var(--ink-muted)]">{p.count} {p.count === 1 ? 'item' : 'items'}{p.late ? `, ${money(p.late)} late` : ''}</span>
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <span data-bar className="flex h-[14px] shrink-0 gap-[2px]" style={{ width: `${Math.max(1.5, width)}%` }}>
                  {p.late > 0 && <span className="h-full last:rounded-r-[4px]" style={{ flexGrow: p.late, background: SERIES.late.colour }} />}
                  {p.onTime > 0 && <span className="h-full last:rounded-r-[4px]" style={{ flexGrow: p.onTime, background: SERIES.due.colour }} />}
                </span>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[var(--ink)]">{money(p.total)}</span>
              </span>
            </button>
          );
        })}
        {t.view}
      </div>
    </div>
  );
}

function PayerTable({ payers }: { payers: PayerOwed[] }) {
  return <FigureTable head={['Who pays', 'Late', 'Not late yet', 'Owed']} rows={payers.map((p) => [p.payer, p.late ? money(p.late) : '·', p.onTime ? money(p.onTime) : '·', money(p.total)])} />;
}

// ── Who gets what ───────────────────────────────────────────────────

function partColour(p: SplitPart, partnerIndex: number): { fill: string; ink: string } {
  if (p.kind === 'keel') return { fill: 'var(--viz-cat-1)', ink: 'var(--viz-on)' };
  if (p.kind === 'unknown') return { fill: 'var(--viz-none)', ink: 'var(--viz-on-none)' };
  if (p.kind === 'others') return { fill: 'var(--viz-cat-5)', ink: 'var(--viz-on)' };
  return { fill: `var(--viz-cat-${Math.min(4, partnerIndex + 2)})`, ink: 'var(--viz-on)' };
}

const shareOf = (amount: number, total: number) => (total ? Math.round((amount / total) * 100) : 0);

function SplitBar({ split }: { split: SplitChart }) {
  const t = useTip();
  let partner = -1;
  const parts = split.parts.map((p) => {
    if (p.kind === 'partner') partner += 1;
    return { ...p, ...partColour(p, partner), share: shareOf(p.amount, split.total) };
  });
  const keel = parts.find((p) => p.kind === 'keel');
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[13px] text-[var(--ink)]">
        {money(split.total)} signed up{keel ? <>; Keel keeps <strong className="font-semibold">{money(keel.amount)}</strong> ({keel.share}%){split.parts.some((x) => x.kind === 'unknown') ? ' so far, until every split is recorded' : ''}</> : null}
      </p>
      <div ref={t.box} className="relative">
        <div className="flex h-[28px] w-full gap-[2px]" role="img" aria-label={parts.map((p) => `${p.name} ${money(p.amount)} (${p.share}%)`).join(', ')}>
          {parts.map((p) => {
            const show = (e?: { currentTarget: Element }) => t.show(e?.currentTarget ?? null, p.name, [{ colour: p.fill, label: `${p.share}% of it`, value: money(p.amount) }]);
            return (
              <button key={p.key} type="button" aria-label={`${p.name}: ${money(p.amount)}, ${p.share}%`}
                onPointerEnter={show} onFocus={show} onClick={show} onPointerLeave={t.hide} onBlur={t.hide}
                className="flex min-w-[3px] items-center overflow-hidden rounded-[4px] px-1.5 outline-offset-2 transition-[filter] hover:brightness-110"
                style={{ flexGrow: p.amount, flexBasis: 0, background: p.fill }}>
                {/* the share only where it fits; the legend and the Figures view always have it */}
                {p.share >= 9 && <span className="text-[12px] font-semibold tabular-nums" style={{ color: p.ink }}>{p.share}%</span>}
              </button>
            );
          })}
        </div>
        {t.view}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[12px] text-[var(--ink-muted)]">
        {parts.map((p) => (
          <li key={p.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.fill }} />
            <span className="text-[var(--ink)]">{p.name}</span> {money(p.amount)}{p.share < 9 ? ` (${p.share}%)` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SplitTable({ split }: { split: SplitChart }) {
  return <FigureTable head={['Who', 'Amount', 'Share']} rows={split.parts.map((p) => [p.name, money(p.amount), `${shareOf(p.amount, split.total)}%`])} />;
}

// ── The Figures view ────────────────────────────────────────────────

function FigureTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <table className="w-full table-fixed border-collapse text-[13px]">
      <thead>
        <tr>{head.map((h, i) => <th key={h} scope="col" className={`border-b border-[var(--line)] pb-1.5 font-medium text-[var(--ink-muted)] ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, j) => (
          <tr key={j} className="border-b border-[var(--line)] last:border-b-0">
            {r.map((c, i) => i
              ? <td key={i} className="py-1.5 text-right tabular-nums text-[var(--ink)]">{c}</td>
              : <th key={i} scope="row" className="truncate py-1.5 pr-2 text-left font-normal text-[var(--ink)]">{c}</th>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
