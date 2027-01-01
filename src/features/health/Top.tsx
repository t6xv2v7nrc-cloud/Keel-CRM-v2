// The top of Data health: the score, the five bars, and what is missing most. Every bar is a button, and every number is
// also in the Figures view. Colours are the --chart-* tokens, as on Finances.

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Card, Icon } from '../../components/ui';
import { HEALTH_LEVELS, HOW_SCORED, missingMost } from '../../lib/dataHealth';
import type { HealthCheck, HealthGroup, HealthScore } from '../../lib/dataHealth';
import { grouped } from '../../lib/format';

const things = (n: number) => (n ? `${grouped(n)} to fix` : 'Nothing to fix');
const levelWords = (k: HealthCheck) => HEALTH_LEVELS.find((l) => l.key === k.level)!.label;

/** A bar with its words over it: the whole row is the button, so a thumb cannot miss. */
function BarButton({ label, value, share, end, on, onClick, title }: { label: string; value: string; share: number; end?: string; on?: boolean; onClick: () => void; title: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title}
      className={`group flex min-h-[48px] w-full flex-col justify-center gap-1.5 rounded px-2 py-1.5 text-left hover:bg-[var(--soft)] ${on ? 'bg-[var(--picked)]' : ''}`}>
      <span className="flex w-full items-baseline gap-2 text-[14px] text-[var(--text)]">
        <span className={`min-w-0 flex-1 truncate ${on ? 'font-semibold' : ''}`}>{label}</span>
        {end && <span className="text-[13px] text-[var(--quiet)]">{end}</span>}
        <span className="min-w-[28px] text-right font-semibold tabular-nums">{value}</span>
      </span>
      <span aria-hidden className="block h-2 w-full overflow-hidden rounded bg-[var(--chart-grid)]">
        <span className="block h-full rounded bg-[var(--chart-in)] transition-[width] duration-300" style={{ width: `${Math.max(share > 0 ? 1.5 : 0, Math.min(100, share * 100))}%` }} />
      </span>
    </button>
  );
}

const th = 'py-2 pr-3 text-left font-medium last:pr-0', td = 'py-2 pr-3 last:pr-0', num = 'text-right tabular-nums';
function Figures({ head, rows }: { head: string[]; rows: Array<Array<ReactNode>> }) {
  return (
    <table className="w-full border-collapse text-[14px] text-[var(--text)]">
      <thead><tr className="border-b border-[var(--line)] text-[13px] text-[var(--quiet)]">{head.map((h, i) => <th key={h} className={`${th} ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-[var(--line)] last:border-0">{r.map((c, j) => <td key={j} className={`${td} ${j ? num : ''}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

const wide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 64rem)').matches;

export function Top({ score, checks, group, onGroup, onCheck }: { score: HealthScore; checks: HealthCheck[]; group: HealthGroup | null; onGroup: (g: HealthGroup | null) => void; onCheck: (key: string) => void }) {
  const [figures, setFigures] = useState(false);
  // on a phone the second chart waits behind its heading, so the list is not pushed off the screen
  const [most, setMost] = useState(wide);
  const missing = missingMost(checks);
  const biggest = missing[0]?.items.length ?? 1;
  return (
    <Card className="p-4 sm:p-5">
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
        <section aria-label="Score" className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <p className="m-0 flex items-baseline gap-2 text-[var(--text)]">
              <strong className="text-[44px] font-bold leading-none tabular-nums" style={{ fontFamily: 'var(--font-display)' }}>{score.score}</strong>
              <span className="text-[15px]">out of 100</span>
              <span className="pl-2 text-[15px] text-[var(--quiet)]">{things(score.toFix)}</span>
            </p>
            <div role="group" aria-label="Show as" className="flex rounded-md border border-[var(--edge)] p-0.5">
              {([[false, 'Charts'], [true, 'Figures']] as const).map(([v, label]) => (
                <button key={label} type="button" aria-pressed={figures === v} onClick={() => setFigures(v)}
                  className={`rounded px-3 py-1 text-[13px] font-medium pointer-coarse:min-h-[44px] ${figures === v ? 'bg-[var(--picked)] text-[var(--text)] shadow-[inset_0_-2px_0_var(--text)]' : 'text-[var(--quiet)] hover:text-[var(--text)]'}`}>{label}</button>
              ))}
            </div>
          </div>
          {figures
            ? <Figures head={['', 'Out of 100', 'To fix']} rows={score.groups.map((g) => [g.group, g.score, grouped(g.toFix)])} />
            : <div className="-mx-2 flex flex-col">{score.groups.map((g) => (
              <BarButton key={g.group} label={g.group} value={String(g.score)} share={g.score / 100} end={things(g.toFix)} on={group === g.group}
                title={group === g.group ? 'Show everything' : `Show only ${g.group}`} onClick={() => onGroup(group === g.group ? null : g.group)} />
            ))}</div>}
          <p className="m-0 text-[13px] text-[var(--quiet)]">{HOW_SCORED}</p>
        </section>
        {missing.length > 0 && (
          <section className="flex min-w-0 flex-col gap-3">
            <h2 className="m-0 text-[15px] font-semibold text-[var(--text)]">
              <button type="button" aria-expanded={most} onClick={() => setMost((v) => !v)} className="flex min-h-[44px] w-full items-center gap-2 text-left lg:min-h-0">
                <span className="flex-1">What's missing most</span>
                <Icon name="chevronDown" size={18} className={`text-[var(--quiet)] transition-transform ${most ? 'rotate-180' : ''}`} />
              </button>
            </h2>
            {most && (figures
              ? <Figures head={['', 'How many', 'It is']} rows={missing.map((k) => [<button key={k.key} type="button" onClick={() => onCheck(k.key)} className="text-left text-[var(--action)] underline-offset-2 hover:underline">{k.label}</button>, grouped(k.items.length), levelWords(k)])} />
              : <div className="-mx-2 flex flex-col">{missing.map((k) => (
                <BarButton key={k.key} label={k.label} value={grouped(k.items.length)} share={k.items.length / biggest} title={`Open: ${k.label}`} onClick={() => onCheck(k.key)} />
              ))}</div>)}
          </section>
        )}
      </div>
    </Card>
  );
}
